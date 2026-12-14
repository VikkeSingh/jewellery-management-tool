import { Router } from 'express';
import { getDb, getClient, toObjectId, isValidObjectId } from '../db/mongo.js';
import { withId, withIds } from '../db/serialize.js';
import { SETTINGS_ID } from '../db/seed.js';
import { computeInvoiceLines, buildInvoiceDoc, invoiceCounterField, ensureCustomer, round2 } from '../services/invoiceCalc.js';
import { keepDocumentCopy } from '../services/documentCopy.js';

const router = Router();

router.get('/', async (req, res) => {
  const db = await getDb();
  const invoices = await db.collection('invoices').find({}).sort({ created_at: -1 }).toArray();
  res.json(withIds(invoices));
});

router.get('/:id', async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Invoice not found' });
  const db = await getDb();
  const invoice = await db.collection('invoices').findOne({ _id: toObjectId(req.params.id) });
  if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
  const settings = await db.collection('settings').findOne({ _id: SETTINGS_ID });
  res.json({ ...withId(invoice), settings });
});

/**
 * Create an invoice directly from in-stock pieces (a regular walk-in sale).
 * body: {
 *   document_type, customer: { id?, name, phone, address, state, gstin },
 *   payment_mode, discount, old_gold_exchange_value, old_silver_exchange_value,
 *   items: [{ piece_id, metal_rate_per_gram, making_charge, stone_charge, gst_rate_override }]
 * }
 */
router.post('/', async (req, res) => {
  const b = req.body || {};
  if (!Array.isArray(b.items) || b.items.length === 0) {
    return res.status(400).json({ error: 'At least one item is required' });
  }

  const db = await getDb();
  const client = await getClient();
  const session = client.startSession();

  try {
    let responseInvoice;
    await session.withTransaction(async () => {
      const settings = await db.collection('settings').findOne({ _id: SETTINGS_ID }, { session });
      const customer = b.customer || {};

      const calc = await computeInvoiceLines(db, session, settings, {
        document_type: b.document_type,
        customer,
        items: b.items,
        allowReservedForOrderId: null,
      });

      const customerId = await ensureCustomer(db, session, customer);

      const invoiceDoc = buildInvoiceDoc(settings, calc, {
        customer,
        customerId,
        payment_mode: b.payment_mode,
        discount: b.discount,
        old_gold_exchange_value: b.old_gold_exchange_value,
        old_silver_exchange_value: b.old_silver_exchange_value,
        amount_paid: b.amount_paid,
      });

      const invoiceResult = await db.collection('invoices').insertOne(invoiceDoc, { session });

      await db.collection('pieces').updateMany(
        { _id: { $in: calc.pieceIds } },
        { $set: { status: 'sold', sold_at: new Date().toISOString() } },
        { session }
      );

      await db.collection('settings').updateOne(
        { _id: SETTINGS_ID },
        { $inc: { [invoiceCounterField(calc.documentType)]: 1 } },
        { session }
      );

      responseInvoice = withId({ _id: invoiceResult.insertedId, ...invoiceDoc });
    });

    await keepDocumentCopy(db, 'invoice', responseInvoice);
    res.status(201).json(responseInvoice);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Failed to create invoice' });
  } finally {
    await session.endSession();
  }
});

// Record an additional payment against an Estimate's outstanding balance.
// body: { amount }
router.post('/:id/payment', async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Invoice not found' });
  const amount = round2(Number((req.body || {}).amount));
  if (!(amount > 0)) return res.status(400).json({ error: 'Payment amount must be greater than 0' });

  const db = await getDb();
  const invoice = await db.collection('invoices').findOne({ _id: toObjectId(req.params.id) });
  if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
  if (invoice.document_type !== 'estimate') return res.status(400).json({ error: 'Partial payment tracking only applies to Estimates' });
  if (invoice.status === 'cancelled') return res.status(400).json({ error: 'Cannot record a payment on a cancelled estimate' });

  const currentPaid = invoice.amount_paid ?? invoice.grand_total;
  const pending = round2(invoice.grand_total - currentPaid);
  if (amount > pending) return res.status(400).json({ error: `Payment exceeds the pending balance of ₹${pending.toFixed(2)}` });

  const newAmountPaid = round2(currentPaid + amount);
  await db.collection('invoices').updateOne({ _id: toObjectId(req.params.id) }, { $set: { amount_paid: newAmountPaid } });
  const updated = await db.collection('invoices').findOne({ _id: toObjectId(req.params.id) });
  res.json(withId(updated));
});

// Cancel an invoice: restores pieces to in_stock, marks invoice cancelled (kept for GST audit trail)
router.post('/:id/cancel', async (req, res) => {
  if (!isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Invoice not found' });
  const db = await getDb();
  const invoice = await db.collection('invoices').findOne({ _id: toObjectId(req.params.id) });
  if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
  if (invoice.status === 'cancelled') return res.status(400).json({ error: 'Invoice already cancelled' });

  const client = await getClient();
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const pieceIds = (invoice.items || []).filter((it) => it.piece_id && isValidObjectId(it.piece_id)).map((it) => toObjectId(it.piece_id));
      if (pieceIds.length > 0) {
        await db.collection('pieces').updateMany(
          { _id: { $in: pieceIds } },
          { $set: { status: 'in_stock', sold_at: null } },
          { session }
        );
      }
      await db.collection('invoices').updateOne({ _id: toObjectId(req.params.id) }, { $set: { status: 'cancelled' } }, { session });
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    await session.endSession();
  }
});

/**
 * Delete several invoices at once. body: { ids: [...] }.
 * Pieces on an invoice that was not already cancelled go back to stock (as Cancel does). An order whose final
 * invoice is deleted loses its link to it. Each deleted invoice is first copied to `deleted_invoices` (with
 * deleted_at), so a mistake can be undone from the database; the invoice counter is not rolled back.
 */
router.post('/delete', async (req, res) => {
  const ids = Array.isArray((req.body || {}).ids) ? [...new Set(req.body.ids)] : [];
  if (ids.length === 0) return res.status(400).json({ error: 'Choose at least one invoice to delete' });
  if (ids.length > 500) return res.status(400).json({ error: 'Delete at most 500 invoices at a time' });
  if (!ids.every(isValidObjectId)) return res.status(400).json({ error: 'Invalid invoice id' });

  const db = await getDb();
  const objectIds = ids.map(toObjectId);
  const invoices = await db.collection('invoices').find({ _id: { $in: objectIds } }).toArray();
  if (invoices.length === 0) return res.status(404).json({ error: 'Invoices not found' });

  const client = await getClient();
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const deletedAt = new Date().toISOString();
      await db.collection('deleted_invoices').insertMany(
        invoices.map((inv) => ({ ...inv, deleted_at: deletedAt })),
        { session }
      );
      const pieceIds = invoices
        .filter((inv) => inv.status !== 'cancelled')
        .flatMap((inv) => inv.items || [])
        .filter((it) => it.piece_id && isValidObjectId(it.piece_id))
        .map((it) => toObjectId(it.piece_id));
      if (pieceIds.length > 0) {
        await db.collection('pieces').updateMany(
          { _id: { $in: pieceIds } },
          { $set: { status: 'in_stock', sold_at: null } },
          { session }
        );
      }
      await db.collection('orders').updateMany(
        { final_invoice_id: { $in: invoices.map((inv) => String(inv._id)) } },
        { $set: { final_invoice_id: null, final_invoice_number: null } },
        { session }
      );
      await db.collection('invoices').deleteMany({ _id: { $in: invoices.map((inv) => inv._id) } }, { session });
    });
    res.json({ ok: true, deleted: invoices.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    await session.endSession();
  }
});

export default router;
