import assert from 'node:assert/strict'
import test from 'node:test'
import { documentText } from './documentCopy.js'

test('a gst invoice copy includes the bill number, item, and total', () => {
  const text = documentText('invoice', {
    invoice_number: 'INV-1404',
    document_type: 'tax_invoice',
    invoice_date: '2026-10-28T12:09:53.138Z',
    customer_name: 'Ashok',
    items: [{ description: 'Payal', net_weight: 28.6, purity: '22K', line_total: 9200 }],
    taxable_value: 8000,
    cgst_amount: 120,
    sgst_amount: 120,
    igst_amount: 0,
    grand_total: 9200,
    amount_paid: 9200,
  }, { shop_name: 'Lucky Jewellers', gstin: '07EXAMPLE' })
  assert.match(text, /GST invoice INV-1404/)
  assert.match(text, /Payal/)
  assert.match(text, /Grand total: ₹9,200/)
  assert.match(text, /GSTIN: 07EXAMPLE/)
})

test('an order copy includes the advance', () => {
  const text = documentText('order', {
    order_number: 'ORD-0014',
    created_at: '2026-10-28T12:09:53.138Z',
    customer_name: 'Vikki',
    description: 'Custom ring',
    estimated_amount: 5000,
    advance_amount: 1000,
    advance_payment_mode: 'UPI',
  }, { shop_name: 'Lucky Jewellers' })
  assert.match(text, /Order ORD-0014/)
  assert.match(text, /Custom ring/)
  assert.match(text, /Advance: ₹1,000 \(UPI\)/)
})
