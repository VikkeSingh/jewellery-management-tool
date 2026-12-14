const WRITES = new Set([
  'add_article',
  'update_article',
  'remove_article',
  'add_customer',
  'update_customer',
  'add_piece',
  'update_piece',
  'remove_piece',
  'create_sale',
  'record_invoice_payment',
  'cancel_invoice',
  'create_order',
  'record_order_payment',
  'complete_order',
  'cancel_order',
  'update_settings',
])

const REFUSAL = 'Not saved. Tell the user exactly what will change, in one short spoken sentence, and ask them to confirm. After they agree, call this tool again with confirmed set to true.'

export const tools = [
  tool('search_articles', 'List jewellery designs. Leave query empty to return every design. The screen shows the full list.', {
    query: { type: 'string', description: 'Optional words to match. Empty lists all designs.' },
  }),
  tool('get_article', 'Get one design and its stock pieces.', {
    id: { type: 'string', description: 'Article id from search_articles.' },
  }, ['id']),
  tool('add_article', 'Create a jewellery design. Does not add a physical piece.', {
    name: { type: 'string' },
    metal: { type: 'string', description: 'Gold, Silver, or Diamond.' },
    purity: { type: 'string', description: 'For example 22K or 92.5.' },
    category: { type: 'string' },
    sku: { type: 'string' },
    making_charge_type: { type: 'string', description: 'per_gram, percentage, or flat.' },
    making_charge_value: { type: 'number' },
    gst_rate: { type: 'number' },
    notes: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['name']),
  tool('update_article', 'Change a design. Send only the fields that change.', {
    id: { type: 'string' },
    name: { type: 'string' },
    metal: { type: 'string' },
    purity: { type: 'string' },
    category: { type: 'string' },
    sku: { type: 'string' },
    making_charge_type: { type: 'string' },
    making_charge_value: { type: 'number' },
    gst_rate: { type: 'number' },
    notes: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('remove_article', 'Hide a design that has no stock or reserved pieces.', {
    id: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('search_customers', 'List customers. Leave query empty to return every customer. The screen shows the full list.', {
    query: { type: 'string', description: 'Optional name or phone. Empty lists every customer.' },
  }),
  tool('add_customer', 'Save a new customer.', {
    name: { type: 'string' },
    phone: { type: 'string' },
    address: { type: 'string' },
    state: { type: 'string' },
    gstin: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['name']),
  tool('update_customer', 'Change a customer. Send only the fields that change.', {
    id: { type: 'string' },
    name: { type: 'string' },
    phone: { type: 'string' },
    address: { type: 'string' },
    state: { type: 'string' },
    gstin: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('search_pieces', 'List physical pieces in stock. This is not a sales report and cannot say what was sold in a month. Leave query empty to list the chosen status. The screen shows the full list.', {
    query: { type: 'string', description: 'Tag, HUID, or article name.' },
    article_id: { type: 'string' },
    status: { type: 'string', description: 'in_stock, reserved, or sold. Defaults to in_stock.' },
  }),
  tool('add_piece', 'Add one physical piece of stock to a design.', {
    article_id: { type: 'string' },
    article_name: { type: 'string', description: 'Used when the id is not known. Must match one design.' },
    tag_number: { type: 'string' },
    huid: { type: 'string' },
    gross_weight: { type: 'number' },
    stone_weight: { type: 'number' },
    net_weight: { type: 'number' },
    stone_charge: { type: 'number' },
    cost_price: { type: 'number' },
    confirmed: { type: 'boolean' },
  }),
  tool('update_piece', 'Change an in-stock piece. Sold or reserved pieces cannot be edited.', {
    id: { type: 'string' },
    tag_number: { type: 'string' },
    huid: { type: 'string' },
    gross_weight: { type: 'number' },
    stone_weight: { type: 'number' },
    net_weight: { type: 'number' },
    stone_charge: { type: 'number' },
    cost_price: { type: 'number' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('remove_piece', 'Delete an in-stock piece. Sold pieces stay for the invoice record.', {
    id: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('list_invoices', 'List invoices and estimates for a day or a whole month, with count, total_sales, gold_grams, and silver_grams. The screen shows the full list. For a month, including this month, pass month as YYYY-MM. Pass date as YYYY-MM-DD only for one day. Never pass the first day of a month when the user asked for the month.', {
    query: { type: 'string', description: 'Invoice number or customer name. Empty lists all.' },
    date: { type: 'string', description: 'One day, YYYY-MM-DD in India. Not a month.' },
    month: { type: 'string', description: 'A whole month, YYYY-MM in India. Use this for this month or a named month.' },
  }),
  tool('get_invoice', 'One invoice with its lines.', {
    id: { type: 'string' },
  }, ['id']),
  tool('create_sale', 'Create a tax invoice or estimate from in-stock pieces and mark those pieces sold.', {
    document_type: { type: 'string', description: 'tax_invoice or estimate. Defaults to tax_invoice.' },
    customer_name: { type: 'string' },
    customer_phone: { type: 'string' },
    customer_address: { type: 'string' },
    customer_state: { type: 'string' },
    customer_gstin: { type: 'string' },
    payment_mode: { type: 'string' },
    discount: { type: 'number' },
    old_gold_exchange_value: { type: 'number' },
    old_silver_exchange_value: { type: 'number' },
    amount_paid: { type: 'number', description: 'For an estimate, how much is paid now.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          piece_id: { type: 'string' },
          metal_rate_per_gram: { type: 'number', description: 'Omit to use today\'s rate from settings.' },
          making_charge: { type: 'number' },
          stone_charge: { type: 'number' },
        },
        required: ['piece_id'],
      },
    },
    confirmed: { type: 'boolean' },
  }, ['customer_name', 'items']),
  tool('record_invoice_payment', 'Record a further payment on an estimate.', {
    id: { type: 'string' },
    amount: { type: 'number' },
    confirmed: { type: 'boolean' },
  }, ['id', 'amount']),
  tool('cancel_invoice', 'Cancel an invoice and return its pieces to stock.', {
    id: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('list_orders', 'List orders, newest first. Leave query empty to list them all. The screen shows the full list.', {
    status: { type: 'string', description: 'pending, completed, cancelled, or all.' },
    query: { type: 'string' },
  }),
  tool('create_order', 'Take an order with an advance. Reserve a piece or describe a made-to-order item.', {
    customer_name: { type: 'string' },
    customer_phone: { type: 'string' },
    customer_address: { type: 'string' },
    customer_state: { type: 'string' },
    piece_id: { type: 'string' },
    description: { type: 'string' },
    purity: { type: 'string' },
    estimated_weight: { type: 'number' },
    estimated_amount: { type: 'number' },
    advance_amount: { type: 'number' },
    advance_payment_mode: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['customer_name', 'estimated_amount']),
  tool('record_order_payment', 'Add another advance payment to a pending order.', {
    id: { type: 'string' },
    amount: { type: 'number' },
    payment_mode: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id', 'amount']),
  tool('complete_order', 'Finish a pending order by billing its pieces. The advance is deducted.', {
    id: { type: 'string' },
    document_type: { type: 'string' },
    payment_mode: { type: 'string' },
    discount: { type: 'number' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          piece_id: { type: 'string' },
          metal_rate_per_gram: { type: 'number' },
          making_charge: { type: 'number' },
          stone_charge: { type: 'number' },
        },
        required: ['piece_id'],
      },
    },
    confirmed: { type: 'boolean' },
  }, ['id', 'items']),
  tool('cancel_order', 'Cancel a pending order and release a reserved piece.', {
    id: { type: 'string' },
    confirmed: { type: 'boolean' },
  }, ['id']),
  tool('get_settings', 'Shop name and today\'s gold, silver, and diamond rates.', {}),
  tool('update_settings', 'Change shop details or today\'s rates. Send only the fields that change.', {
    shop_name: { type: 'string' },
    address: { type: 'string' },
    state: { type: 'string' },
    phone: { type: 'string' },
    email: { type: 'string' },
    gstin: { type: 'string' },
    gold_rate_per_gram: { type: 'number' },
    silver_rate_per_gram: { type: 'number' },
    diamond_rate_per_carat: { type: 'number' },
    confirmed: { type: 'boolean' },
  }),
]

export async function callTool(name, args, { cookie, agreed, shop }) {
  const spec = tools.find((item) => item.name === name)
  if (!spec) return text({ error: `Unknown tool ${name}` }, true)
  if (WRITES.has(name) && !agreed) return text({ error: REFUSAL })
  try {
    const result = await handlers[name](args || {}, { cookie, shop })
    return text(result)
  } catch (err) {
    return text({ error: err.message || 'The shop could not do that' }, true)
  }
}

const handlers = {
  async search_articles(args, { cookie, shop }) {
    const rows = await shop(cookie, 'GET', '/api/articles')
    return listed(match(rows, args.query, ['name', 'metal', 'purity', 'category', 'sku']).map(slimArticle))
  },
  async get_article(args, { cookie, shop }) {
    const article = await shop(cookie, 'GET', `/api/articles/${encodeURIComponent(args.id)}`)
    return {
      ...slimArticle(article),
      making_charge_type: article.making_charge_type,
      making_charge_value: article.making_charge_value,
      gst_rate: article.gst_rate,
      pieces: (article.pieces || []).slice(0, 30).map(slimPiece),
    }
  },
  async add_article(args, { cookie, shop }) {
    const created = await shop(cookie, 'POST', '/api/articles', pick(args, ['name', 'metal', 'purity', 'category', 'sku', 'making_charge_type', 'making_charge_value', 'gst_rate', 'notes']))
    return { saved: true, article: slimArticle(created) }
  },
  async update_article(args, { cookie, shop }) {
    const updated = await shop(cookie, 'PUT', `/api/articles/${encodeURIComponent(args.id)}`, pick(args, ['name', 'metal', 'purity', 'category', 'sku', 'making_charge_type', 'making_charge_value', 'gst_rate', 'notes']))
    return { saved: true, article: slimArticle(updated) }
  },
  async remove_article(args, { cookie, shop }) {
    await shop(cookie, 'DELETE', `/api/articles/${encodeURIComponent(args.id)}`)
    return { saved: true, removed: args.id }
  },
  async search_customers(args, { cookie, shop }) {
    const q = args.query ? `?q=${encodeURIComponent(args.query)}` : ''
    const rows = await shop(cookie, 'GET', `/api/customers${q}`)
    return listed(rows.map(slimCustomer))
  },
  async add_customer(args, { cookie, shop }) {
    const created = await shop(cookie, 'POST', '/api/customers', pick(args, ['name', 'phone', 'address', 'state', 'gstin']))
    return { saved: true, customer: slimCustomer(created) }
  },
  async update_customer(args, { cookie, shop }) {
    const updated = await shop(cookie, 'PUT', `/api/customers/${encodeURIComponent(args.id)}`, pick(args, ['name', 'phone', 'address', 'state', 'gstin']))
    return { saved: true, customer: slimCustomer(updated) }
  },
  async search_pieces(args, { cookie, shop }) {
    const params = new URLSearchParams()
    if (args.article_id) params.set('article_id', args.article_id)
    params.set('status', args.status || 'in_stock')
    const rows = await shop(cookie, 'GET', `/api/pieces?${params}`)
    return listed(match(rows, args.query, ['tag_number', 'huid', 'article_name']).map(slimPiece))
  },
  async add_piece(args, ctx) {
    const articleId = await resolveArticle(args, ctx)
    if (articleId.choices) return articleId
    const created = await ctx.shop(ctx.cookie, 'POST', '/api/pieces', {
      ...pick(args, ['tag_number', 'huid', 'gross_weight', 'stone_weight', 'net_weight', 'stone_charge', 'cost_price']),
      article_id: articleId,
    })
    return { saved: true, piece: slimPiece(created) }
  },
  async update_piece(args, { cookie, shop }) {
    const updated = await shop(cookie, 'PUT', `/api/pieces/${encodeURIComponent(args.id)}`, pick(args, ['tag_number', 'huid', 'gross_weight', 'stone_weight', 'net_weight', 'stone_charge', 'cost_price']))
    return { saved: true, piece: slimPiece(updated) }
  },
  async remove_piece(args, { cookie, shop }) {
    await shop(cookie, 'DELETE', `/api/pieces/${encodeURIComponent(args.id)}`)
    return { saved: true, removed: args.id }
  },
  async list_invoices(args, { cookie, shop }) {
    const [rows, articles] = await Promise.all([
      shop(cookie, 'GET', '/api/invoices'),
      shop(cookie, 'GET', '/api/articles'),
    ])
    const metalOf = new Map((articles || []).map((article) => [article.id, article.metal]))
    const matched = match(rows, args.query, ['invoice_number', 'customer_name'])
      .filter((invoice) => inSalesPeriod(invoice.invoice_date, args))
      .filter((invoice) => invoice.status !== 'cancelled')
    const items = matched.map(slimInvoice)
    const total = items.reduce((sum, invoice) => sum + Number(invoice.grand_total || 0), 0)
    return {
      count: items.length,
      tax_invoice_count: matched.filter((invoice) => invoice.document_type === 'tax_invoice').length,
      estimate_count: matched.filter((invoice) => invoice.document_type === 'estimate').length,
      total_sales: Math.round(total),
      ...saleWeights(matched, metalOf),
      items: items.slice(0, 300),
    }
  },
  async get_invoice(args, { cookie, shop }) {
    const invoice = await shop(cookie, 'GET', `/api/invoices/${encodeURIComponent(args.id)}`)
    return {
      ...slimInvoice(invoice),
      items: (invoice.items || []).map((item) => ({
        description: item.description,
        net_weight: item.net_weight,
        line_total: item.line_total,
        piece_id: item.piece_id,
      })),
    }
  },
  async create_sale(args, { cookie, shop }) {
    const invoice = await shop(cookie, 'POST', '/api/invoices', {
      document_type: args.document_type,
      customer: customer(args),
      payment_mode: args.payment_mode,
      discount: args.discount,
      old_gold_exchange_value: args.old_gold_exchange_value,
      old_silver_exchange_value: args.old_silver_exchange_value,
      amount_paid: args.amount_paid,
      items: args.items,
    })
    return { saved: true, invoice: slimInvoice(invoice) }
  },
  async record_invoice_payment(args, { cookie, shop }) {
    const invoice = await shop(cookie, 'POST', `/api/invoices/${encodeURIComponent(args.id)}/payment`, { amount: args.amount })
    return { saved: true, invoice: slimInvoice(invoice) }
  },
  async cancel_invoice(args, { cookie, shop }) {
    await shop(cookie, 'POST', `/api/invoices/${encodeURIComponent(args.id)}/cancel`)
    return { saved: true, cancelled: args.id }
  },
  async list_orders(args, { cookie, shop }) {
    const status = args.status && args.status !== 'all' ? `?status=${encodeURIComponent(args.status)}` : ''
    const rows = await shop(cookie, 'GET', `/api/orders${status}`)
    return listed(match(rows, args.query, ['order_number', 'customer_name', 'description']).map(slimOrder))
  },
  async create_order(args, { cookie, shop }) {
    const order = await shop(cookie, 'POST', '/api/orders', {
      customer: customer(args),
      piece_id: args.piece_id,
      description: args.description,
      purity: args.purity,
      estimated_weight: args.estimated_weight,
      estimated_amount: args.estimated_amount,
      advance_amount: args.advance_amount,
      advance_payment_mode: args.advance_payment_mode,
    })
    return { saved: true, order: slimOrder(order) }
  },
  async record_order_payment(args, { cookie, shop }) {
    const order = await shop(cookie, 'POST', `/api/orders/${encodeURIComponent(args.id)}/payment`, { amount: args.amount, payment_mode: args.payment_mode })
    return { saved: true, order: slimOrder(order) }
  },
  async complete_order(args, { cookie, shop }) {
    const invoice = await shop(cookie, 'POST', `/api/orders/${encodeURIComponent(args.id)}/complete`, {
      document_type: args.document_type,
      payment_mode: args.payment_mode,
      discount: args.discount,
      items: args.items,
    })
    return { saved: true, invoice: slimInvoice(invoice) }
  },
  async cancel_order(args, { cookie, shop }) {
    await shop(cookie, 'POST', `/api/orders/${encodeURIComponent(args.id)}/cancel`)
    return { saved: true, cancelled: args.id }
  },
  async get_settings(args, { cookie, shop }) {
    const settings = await shop(cookie, 'GET', '/api/settings')
    return slimSettings(settings)
  },
  async update_settings(args, { cookie, shop }) {
    const settings = await shop(cookie, 'PUT', '/api/settings', pick(args, [
      'shop_name', 'address', 'state', 'phone', 'email', 'gstin',
      'gold_rate_per_gram', 'silver_rate_per_gram', 'diamond_rate_per_carat',
    ]))
    return { saved: true, settings: slimSettings(settings) }
  },
}

function tool(name, description, properties, required = []) {
  return {
    name,
    description,
    inputSchema: {
      type: 'object',
      properties,
      required,
      additionalProperties: false,
    },
  }
}

function text(value, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(value) }],
    isError,
  }
}

function pick(source, keys) {
  const out = {}
  for (const key of keys) {
    if (source[key] !== undefined) out[key] = source[key]
  }
  return out
}

function match(rows, query, fields) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return rows
  return rows.filter((row) => {
    const haystack = fields.map((field) => String(row[field] || '')).join(' ').toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

function limit(rows, count = 15) {
  return { count: rows.length, items: rows.slice(0, count) }
}

function listed(rows) {
  return { count: rows.length, items: rows.slice(0, 300) }
}

const MONTH_NAMES = [
  ['01', /जनवरी|january/i],
  ['02', /फरवरी|फ़रवरी|february/i],
  ['03', /मार्च|march/i],
  ['04', /अप्रैल|april/i],
  ['05', /मई|(?:^|[^a-z])may(?:[^a-z]|$)/i],
  ['06', /जून|june/i],
  ['07', /जुलाई|july/i],
  ['08', /अगस्त|august/i],
  ['09', /सितंबर|सितम्बर|september/i],
  ['10', /अक्टूबर|अक्तूबर|october/i],
  ['11', /नवंबर|नवम्बर|november/i],
  ['12', /दिसंबर|दिसम्बर|december/i],
]

export function periodFromWords(text, today) {
  const month = monthAsked(text, today)
  if (!month) return {}
  return { month, date: undefined }
}

export function salesPeriod(text, history, today) {
  const latest = String(text || '')
  const direct = periodFromWords(latest, today)
  if (direct.month) return { month: direct.month }
  const oneDay = namedDay(latest, today)
  if (oneDay) return { date: oneDay }
  if (/आज|today/i.test(latest) && !/महीन|month/i.test(latest)) return { date: String(today) }
  if (!/सेल|बिक्री|बिक्र|इनवॉइस|invoice|sale|सोन|चाँद|चांद|gold|silver|बिल|पूरे|पोतो|महीन|month/i.test(latest)) return null
  const wholeMonth = /पूरे|पोतो|महीन|month/i.test(latest)
  const users = (history || []).filter((item) => item && item.role === 'user')
  for (let i = users.length - 1; i >= 0; i -= 1) {
    const found = periodFromWords(users[i].content, today)
    if (found.month) return { month: found.month }
    if (wholeMonth) continue
    const day = namedDay(users[i].content, today)
    if (day) return { date: day }
  }
  return { month: String(today).slice(0, 7) }
}

export function salesTool(name, input, text, today, forced) {
  const period = forced?.month || forced?.date ? forced : periodFromWords(text, today)
  const aboutSales = /सोन|चाँद|चांद|gold|silver|वज़|वजन|काट|सेल|sale|बिल|invoice/i.test(String(text || ''))
  if (name === 'search_pieces' && period.month && aboutSales) return { name: 'list_invoices', input: { month: period.month } }
  if (name === 'list_invoices' && period.month) return { name, input: { ...(input || {}), month: period.month, date: undefined } }
  if (name === 'list_invoices' && period.date) return { name, input: { ...(input || {}), date: period.date, month: undefined } }
  return { name, input: input || {} }
}

function namedDay(text, today) {
  const words = String(text || '')
  const named = MONTH_NAMES.find((item) => item[1].test(words))
  if (!named) return ''
  const match = words.match(new RegExp(`(?:^|\\D)(\\d{1,2})\\s*(?:${named[1].source})`, 'i'))
  if (!match) return ''
  const dayNum = Number(match[1])
  if (dayNum < 1 || dayNum > 31) return ''
  const year = words.match(/20\d{2}/)?.[0] || String(today).slice(0, 4)
  return `${year}-${named[0]}-${String(dayNum).padStart(2, '0')}`
}

function monthAsked(text, today) {
  const words = String(text || '')
  const day = String(today || '')
  const named = MONTH_NAMES.find((item) => item[1].test(words))
  const wantsMonth = named || /महीन|this month/i.test(words)
  if (!wantsMonth) return ''
  if (/(?:^|\s)\d{1,2}\s*तारीख/i.test(words)) return ''
  if (named && dayBeforeMonth(words)) return ''
  const year = words.match(/20\d{2}/)?.[0] || day.slice(0, 4)
  const month = named ? named[0] : day.slice(5, 7)
  if (!/^20\d{2}$/.test(year) || !/^\d{2}$/.test(month)) return ''
  return `${year}-${month}`
}

function dayBeforeMonth(text) {
  const names = MONTH_NAMES.map((item) => item[1].source).join('|')
  return new RegExp(`(?:^|\\s)\\d{1,2}\\s*(?:${names})`, 'i').test(text)
}

function shopDay(iso) {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(parsed)
}

function cleanMonth(value) {
  const text = String(value || '').trim()
  return /^\d{4}-\d{2}$/.test(text) ? text : ''
}

function inSalesPeriod(iso, args) {
  const day = shopDay(iso)
  const month = cleanMonth(args.month) || cleanMonth(args.date)
  if (!day) return !month && !args.date
  if (month) return day.startsWith(month)
  const date = String(args.date || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return day === date
  if (args.month || args.date) return false
  return true
}

function saleWeights(invoices, metalOf) {
  const sums = { gold: 0, silver: 0, other: 0 }
  for (const invoice of invoices) {
    for (const item of invoice.items || []) {
      const metal = String(metalOf.get(item.article_id) || '').toLowerCase()
      const weight = Number(item.net_weight || 0)
      if (metal.includes('silver')) sums.silver += weight
      else if (metal.includes('gold')) sums.gold += weight
      else sums.other += weight
    }
  }
  return {
    gold_grams: roundGrams(sums.gold),
    silver_grams: roundGrams(sums.silver),
    other_grams: roundGrams(sums.other),
  }
}

function roundGrams(value) {
  return Math.round(value * 100) / 100
}

function slimArticle(article) {
  return {
    id: article.id,
    name: article.name,
    metal: article.metal,
    purity: article.purity,
    category: article.category,
    sku: article.sku,
    quantity: article.quantity,
  }
}

function slimPiece(piece) {
  return {
    id: piece.id,
    article_id: piece.article_id,
    article_name: piece.article_name,
    tag_number: piece.tag_number,
    huid: piece.huid,
    net_weight: piece.net_weight,
    gross_weight: piece.gross_weight,
    status: piece.status,
  }
}

function slimCustomer(customer) {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    address: customer.address,
    state: customer.state,
  }
}

function slimInvoice(invoice) {
  return {
    id: invoice.id,
    invoice_number: invoice.invoice_number,
    document_type: invoice.document_type,
    status: invoice.status,
    invoice_date: invoice.invoice_date,
    customer_name: invoice.customer_name,
    grand_total: invoice.grand_total,
    amount_paid: invoice.amount_paid,
  }
}

function slimOrder(order) {
  return {
    id: order.id,
    order_number: order.order_number,
    status: order.status,
    customer_name: order.customer_name,
    description: order.description,
    article_name: order.article_name,
    estimated_amount: order.estimated_amount,
    advance_amount: order.advance_amount,
  }
}

function slimSettings(settings) {
  return {
    shop_name: settings.shop_name,
    state: settings.state,
    gold_rate_per_gram: settings.gold_rate_per_gram,
    silver_rate_per_gram: settings.silver_rate_per_gram,
    diamond_rate_per_carat: settings.diamond_rate_per_carat,
  }
}

function customer(args) {
  return {
    name: args.customer_name,
    phone: args.customer_phone,
    address: args.customer_address,
    state: args.customer_state,
    gstin: args.customer_gstin,
  }
}

async function resolveArticle(args, { cookie, shop }) {
  if (args.article_id) return args.article_id
  const rows = await shop(cookie, 'GET', '/api/articles')
  const matches = match(rows, args.article_name, ['name', 'sku'])
  if (matches.length === 1) return matches[0].id
  return {
    error: 'Name the design more exactly. These are the closest matches.',
    choices: limit(matches.map(slimArticle)).items,
  }
}
