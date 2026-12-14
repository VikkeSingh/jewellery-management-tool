import assert from 'node:assert/strict'
import test from 'node:test'
import { isAgreement } from './agree.js'
import { handleMcp } from './handle.js'
import { periodFromWords, salesPeriod, salesTool } from './tools.js'

test('agreements in Hindi and English', () => {
  assert.equal(isAgreement('haan'), true)
  assert.equal(isAgreement('हाँ'), true)
  assert.equal(isAgreement('theek hai'), true)
  assert.equal(isAgreement('Yes.'), true)
  assert.equal(isAgreement('हा सही है'), true)
  assert.equal(isAgreement('हा ठीक है एड कर दो'), true)
  assert.equal(isAgreement('हा ठीक है कर दो'), true)
  assert.equal(isAgreement('अमन को एड कर दो कस्टमर में'), true)
  assert.equal(isAgreement('add a customer named Ramesh'), false)
  assert.equal(isAgreement('एक कस्टमर एड कर दो'), false)
  assert.equal(isAgreement('haan, and also change the rate'), false)
})

test('a write waits until the user has agreed', async () => {
  const calls = []
  const shop = async (...args) => {
    calls.push(args)
    return { id: '1', name: 'Ramesh' }
  }
  const message = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'add_customer', arguments: { name: 'Ramesh', confirmed: true } },
  }
  const refused = await handleMcp(message, { cookie: 'shop_session=abc', agreed: false, shop })
  assert.equal(calls.length, 0)
  assert.match(refused.result.content[0].text, /Not saved/)

  const saved = await handleMcp(message, { cookie: 'shop_session=abc', agreed: true, shop })
  assert.equal(calls.length, 1)
  assert.equal(calls[0][1], 'POST')
  assert.match(saved.result.content[0].text, /"saved":true/)
})

test('a month is not the first day of that month', () => {
  assert.deepEqual(periodFromWords('इस महीने में टोटल कितनी सेल हुई', '2026-10-28'), { month: '2026-10', date: undefined })
  assert.deepEqual(periodFromWords('अक्टूबर में कुल कितना सोना काटा', '2026-10-28'), { month: '2026-10', date: undefined })
  assert.deepEqual(periodFromWords('26 अक्टूबर की सेल', '2026-10-28'), {})
  assert.deepEqual(periodFromWords('today sales', '2026-10-28'), {})
  assert.deepEqual(salesTool('search_pieces', { status: 'sold' }, 'अक्टूबर में कितना सोना काटा', '2026-10-28'), {
    name: 'list_invoices',
    input: { month: '2026-10' },
  })
  const history = [
    { role: 'user', content: 'अक्टूबर में टोटल कितनी हैं हुई है' },
    { role: 'assistant', content: 'अक्टूबर में कुल 11 हजार रुपये की बिक्री हुई है। दो बिल बने हैं।' },
  ]
  assert.deepEqual(salesPeriod('अक्टूबर में टोटल कितनी हैं हुई है', history, '2026-10-28'), { month: '2026-10' })
  assert.deepEqual(salesPeriod('में कितनी सेल हुई है', history, '2026-10-28'), { month: '2026-10' })
  assert.deepEqual(salesPeriod('पोतो में की', history, '2026-10-28'), { month: '2026-10' })
  assert.equal(salesPeriod('सारे कस्टमर्स की लिस्ट दो', history, '2026-10-28'), null)
  assert.deepEqual(salesPeriod('26 अक्टूबर की सेल', [], '2026-10-28'), { date: '2026-10-26' })
  assert.deepEqual(salesTool('list_invoices', { date: '2026-10-01' }, 'पोतो में की', '2026-10-28', { month: '2026-10' }), {
    name: 'list_invoices',
    input: { date: undefined, month: '2026-10' },
  })
})

test('invoice month totals include every day and the metal weight', async () => {
  const articles = [
    { id: 'gold', metal: 'Gold' },
    { id: 'silver', metal: 'Silver' },
  ]
  const invoices = [
    { id: '1', invoice_number: 'EST-0014', document_type: 'estimate', status: 'active', invoice_date: '2026-10-01T08:00:00.000Z', customer_name: 'Vikki', grand_total: 1800, items: [{ article_id: 'silver', net_weight: 10 }] },
    { id: '2', invoice_number: 'INV-1403', document_type: 'tax_invoice', status: 'active', invoice_date: '2026-10-26T08:00:00.000Z', customer_name: 'Ashok', grand_total: 9200, items: [{ article_id: 'gold', net_weight: 5.5 }] },
    { id: '3', invoice_number: 'INV-9', document_type: 'tax_invoice', status: 'cancelled', invoice_date: '2026-10-26T08:00:00.000Z', customer_name: 'Old', grand_total: 100, items: [{ article_id: 'gold', net_weight: 9 }] },
    { id: '4', invoice_number: 'INV-8', document_type: 'tax_invoice', status: 'active', invoice_date: '2026-09-20T08:00:00.000Z', customer_name: 'Earlier', grand_total: 500, items: [{ article_id: 'gold', net_weight: 1 }] },
  ]
  const shop = async (_cookie, _method, path) => (path.startsWith('/api/articles') ? articles : invoices)
  const message = {
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'list_invoices', arguments: { month: '2026-10' } },
  }
  const result = await handleMcp(message, { cookie: 'shop_session=abc', agreed: false, shop })
  const body = JSON.parse(result.result.content[0].text)
  assert.equal(body.count, 2)
  assert.equal(body.tax_invoice_count, 1)
  assert.equal(body.estimate_count, 1)
  assert.equal(body.total_sales, 11000)
  assert.equal(body.gold_grams, 5.5)
  assert.equal(body.silver_grams, 10)

  const oneDay = await handleMcp({
    ...message,
    params: { name: 'list_invoices', arguments: { date: '2026-10-01' } },
  }, { cookie: 'shop_session=abc', agreed: false, shop })
  const day = JSON.parse(oneDay.result.content[0].text)
  assert.equal(day.count, 1)
  assert.equal(day.total_sales, 1800)
})

test('tools list does not need the shop', async () => {
  const listed = await handleMcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, {})
  const names = listed.result.tools.map((item) => item.name)
  assert.ok(names.includes('add_article'))
  assert.ok(names.includes('search_customers'))
  assert.ok(names.includes('create_sale'))
})
