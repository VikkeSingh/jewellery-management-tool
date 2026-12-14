import { access, constants, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { SETTINGS_ID } from '../db/seed.js'

export async function keepDocumentCopy(db, kind, doc) {
  try {
    const settings = await db.collection('settings').findOne({ _id: SETTINGS_ID })
    await deliverDocumentCopy(kind, doc, settings || {})
  } catch (err) {
    console.error('Document copy failed:', err.message)
  }
}

async function deliverDocumentCopy(kind, doc, settings) {
  const text = documentText(kind, doc, settings)
  const saved = await saveCopy(kind, doc, text)
  const emailed = await emailCopy(kind, doc, settings, text)
  if (!emailed) console.error(`Document copy kept at ${saved}, email was not sent`)
}

export function documentText(kind, doc, settings = {}) {
  const title = kind === 'order' ? 'Order' : doc.document_type === 'estimate' ? 'Estimate' : 'GST invoice'
  const number = doc.invoice_number || doc.order_number || ''
  const lines = [
    settings.shop_name || 'Lucky Jewellers',
    settings.address || '',
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.gstin ? `GSTIN: ${settings.gstin}` : '',
    '',
    `${title} ${number}`,
    `Date: ${shopWhen(doc.invoice_date || doc.created_at)}`,
    `Customer: ${doc.customer_name || ''}`,
    doc.customer_phone ? `Phone: ${doc.customer_phone}` : '',
    doc.customer_address ? `Address: ${doc.customer_address}` : '',
    doc.customer_state ? `State: ${doc.customer_state}` : '',
    doc.customer_gstin ? `Customer GSTIN: ${doc.customer_gstin}` : '',
    '',
  ]
  if (kind === 'order') {
    lines.push(
      doc.article_name ? `Design: ${doc.article_name}` : '',
      doc.description ? `Item: ${doc.description}` : '',
      doc.purity ? `Purity: ${doc.purity}` : '',
      doc.estimated_weight != null ? `Estimated weight: ${doc.estimated_weight} g` : '',
      `Estimated amount: ${money(doc.estimated_amount)}`,
      `Advance: ${money(doc.advance_amount)} (${doc.advance_payment_mode || 'Cash'})`,
    )
  } else {
    for (const item of doc.items || []) {
      lines.push(`${item.description || 'Item'}  ${item.net_weight ?? ''} g  ${item.purity || ''}  ${money(item.line_total)}`.replace(/\s+/g, ' ').trim())
    }
    lines.push(
      '',
      `Taxable: ${money(doc.taxable_value)}`,
      `CGST: ${money(doc.cgst_amount)}`,
      `SGST: ${money(doc.sgst_amount)}`,
      `IGST: ${money(doc.igst_amount)}`,
      `Grand total: ${money(doc.grand_total)}`,
      `Paid: ${money(doc.amount_paid)}`,
      doc.order_number ? `Against order: ${doc.order_number}` : '',
    )
  }
  return lines.filter((line) => line !== '').join('\n')
}

async function saveCopy(kind, doc, text) {
  const dir = process.env.DOCUMENT_COPY_DIR || '/opt/jewellery/copies'
  await mkdir(dir, { recursive: true })
  const number = doc.invoice_number || doc.order_number || 'document'
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const base = path.join(dir, `${stamp}-${kind}-${number}`)
  await writeFile(`${base}.txt`, text)
  await writeFile(`${base}.json`, JSON.stringify(doc, null, 2))
  return `${base}.json`
}

async function emailCopy(kind, doc, settings, text) {
  const to = process.env.DOCUMENT_COPY_EMAIL || settings?.email || ''
  if (!to) return false
  const nodemailer = await import('nodemailer')
  const transport = process.env.SMTP_HOST ? smtpTransport(nodemailer) : await sendmailTransport(nodemailer)
  if (!transport) return false
  const number = doc.invoice_number || doc.order_number || ''
  const title = kind === 'order' ? 'Order' : doc.document_type === 'estimate' ? 'Estimate' : 'GST invoice'
  await Promise.race([
    transport.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER || to,
      to,
      subject: `${settings?.shop_name || 'Lucky Jewellers'} ${title} ${number}`,
      text,
      attachments: [{ filename: `${number || kind}.json`, content: JSON.stringify(doc, null, 2) }],
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('email timed out')), 8000)),
  ])
  return true
}

function smtpTransport(nodemailer) {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === '465',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
  })
}

async function sendmailTransport(nodemailer) {
  try {
    await access('/usr/sbin/sendmail', constants.X_OK)
  } catch {
    return null
  }
  return nodemailer.createTransport({ sendmail: true, newline: 'unix', path: '/usr/sbin/sendmail' })
}

function money(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`
}

function shopWhen(iso) {
  const date = new Date(iso || Date.now())
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
