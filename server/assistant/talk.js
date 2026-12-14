import { isAgreement } from '../../mcp/agree.js'
import { salesPeriod, salesTool } from '../../mcp/tools.js'
import { memoryPrompt } from './memory.js'

const MISSING_KEY = {
  hi: 'असिस्टेंट अभी तैयार नहीं है। सर्वर पर Anthropic की चाबी लगनी बाकी है। बाकी दुकान का काम पहले जैसा चलता रहेगा।',
  en: 'The assistant is not ready yet. The Anthropic key still needs to be added on the server. The rest of the shop works as before.',
}

const MCP_DOWN = {
  hi: 'मैं दुकान के रिकॉर्ड तक अभी नहीं पहुँच पा रही। थोड़ी देर बाद फिर कहिए।',
  en: 'I cannot reach the shop records right now. Please try again in a moment.',
}

export async function talk(messages, cookie, languageHint, memory = {}) {
  const history = sanitize(messages)
  const latest = history.at(-1)?.content || ''
  const language = /[\u0900-\u097F]/.test(latest) || languageHint === 'hi' ? 'hi' : 'en'
  if (!history.length || history.at(-1).role !== 'user') {
    return { reply: language === 'hi' ? 'बताइए, क्या करना है?' : 'Tell me what you would like to do.' }
  }
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return { reply: MISSING_KEY[language] }

  let catalog
  try {
    catalog = await mcp('tools/list', undefined, false, cookie)
  } catch {
    return { reply: MCP_DOWN[language] }
  }

  const agreed = isAgreement(latest)
  const cards = []
  const period = salesPeriod(latest, history, shopToday())
  let facts = ''
  if (period && !isAgreement(latest)) {
    try {
      const result = await mcp('tools/call', { name: 'list_invoices', arguments: period }, false, cookie)
      facts = showList('list_invoices', result.content?.[0]?.text || '{}', cards)
      console.log(JSON.stringify({ assistant: 'list_invoices', forced: period, at: new Date().toISOString() }))
    } catch (err) {
      console.log(JSON.stringify({ assistant: 'list_invoices', forced: false, error: err.message }))
    }
  }
  if (facts && !asksToChangeShop(latest)) {
    return { reply: spokenSales(JSON.parse(facts), period, language), cards }
  }
  const conversation = dropStaleSales(history, Boolean(facts)).map((message) => ({ role: message.role, content: message.content }))
  for (let round = 0; round < 4; round += 1) {
    const response = await anthropic(key, conversation, catalog.tools || [], language, facts, memory)
    const blocks = response.content || []
    const toolUses = blocks.filter((block) => block.type === 'tool_use')
    if (!toolUses.length) {
      const reply = blocks.filter((block) => block.type === 'text').map((block) => block.text).join(' ').trim()
      return { reply: reply || (language === 'hi' ? 'मैं समझ नहीं पाई। एक बार फिर कहिए।' : 'I did not catch that. Please say it again.'), cards }
    }
    conversation.push({ role: 'assistant', content: blocks })
    const results = []
    for (const call of toolUses) {
      const asked = salesTool(call.name, call.input, latest, shopToday(), period)
      console.log(JSON.stringify({ assistant: asked.name, at: new Date().toISOString() }))
      const result = await mcp('tools/call', { name: asked.name, arguments: asked.input }, agreed, cookie)
      const shown = showList(asked.name, result.content?.[0]?.text || '{}', cards)
      results.push({
        type: 'tool_result',
        tool_use_id: call.id,
        content: shown,
        is_error: Boolean(result.isError),
      })
    }
    conversation.push({ role: 'user', content: results })
  }
  return { reply: language === 'hi' ? 'यह काम एक बार में पूरा नहीं हुआ। उसे छोटे हिस्से में कहिए।' : 'That was too many steps at once. Please ask for it in a smaller step.', cards }
}

const LIST_KIND = {
  search_customers: 'customers',
  list_invoices: 'invoices',
  search_articles: 'articles',
  search_pieces: 'pieces',
  list_orders: 'orders',
}

function showList(name, raw, cards) {
  const kind = LIST_KIND[name]
  if (!kind) return raw
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return raw
  }
  if (!parsed || !Array.isArray(parsed.items)) return raw
  if (kind === 'invoices' && cards.some((card) => card.kind === 'invoices')) {
    return JSON.stringify({
      ...parsed,
      items: parsed.items.slice(0, 6),
      screen: 'These figures are already on the screen. Say them. Ignore earlier totals in the chat.',
    })
  }
  cards.push({
    kind,
    count: parsed.count ?? parsed.items.length,
    total: parsed.total_sales,
    gold_grams: parsed.gold_grams,
    silver_grams: parsed.silver_grams,
    bills: parsed.tax_invoice_count,
    estimates: parsed.estimate_count,
    rows: parsed.items,
  })
  return JSON.stringify({
    ...parsed,
    items: parsed.items.slice(0, 6),
    screen: 'The full list for this whole period is on the screen. Say count, tax_invoice_count, estimate_count, total_sales, gold_grams, and silver_grams from this result. Do not invent a weight, and do not use stock for a month of sales.',
  })
}

function shopToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
}

function sanitize(messages) {
  if (!Array.isArray(messages)) return []
  return messages
    .filter((message) => message && (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string')
    .slice(-20)
    .map((message) => ({ role: message.role, content: message.content.slice(0, 2000) }))
}

function spokenSales(data, period, language) {
  const total = Number(data.total_sales || 0).toLocaleString('en-IN')
  const when = periodLabel(period, language)
  if (language === 'hi') {
    return `${when} में कुल ${data.count} बिक्री हुई है। ${data.tax_invoice_count} बिल और ${data.estimate_count} एस्टिमेट। कुल रुपये ${total}। सोना ${data.gold_grams} ग्राम, चाँदी ${data.silver_grams} ग्राम। पूरी लिस्ट स्क्रीन पर है।`
  }
  return `In ${when} there are ${data.count} sales: ${data.tax_invoice_count} bills and ${data.estimate_count} estimates. Total rupees ${total}. Gold ${data.gold_grams} grams, silver ${data.silver_grams} grams. The full list is on the screen.`
}

function periodLabel(period, language) {
  if (period.date) return period.date
  const parts = String(period.month || '').split('-')
  const names = language === 'hi'
    ? ['', 'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
    : ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  return `${names[Number(parts[1])] || period.month} ${parts[0] || ''}`.trim()
}

function asksToChangeShop(text) {
  return /एड|ऐड|जोड़|add|बनाओ|हटा|delete|बदल|change|update|सेव|save/i.test(text)
}

function dropStaleSales(messages, active) {
  if (!active) return messages
  return messages.map((message, index) => {
    if (index === messages.length - 1 || message.role !== 'assistant') return message
    if (!/हजार|₹|रुप|बिल|बिक्री|सेल|invoice|sale/i.test(message.content)) return message
    return { role: 'assistant', content: 'Earlier sales figure removed.' }
  })
}

async function anthropic(key, messages, tools, language, facts, memory) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
      max_tokens: 400,
      system: systemPrompt(language, facts, memory),
      tools: tools.map((item) => ({
        name: item.name,
        description: item.description,
        input_schema: item.inputSchema,
      })),
      messages,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error?.message || `Anthropic returned ${res.status}`)
  return data
}

async function mcp(method, params, agreed = false, cookie = '') {
  const res = await fetch(process.env.MCP_URL || 'http://127.0.0.1:8790/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-shop-cookie': cookie,
      'x-user-agreed': agreed ? '1' : '0',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.error) throw new Error(data.error?.message || `MCP returned ${res.status}`)
  return data.result
}

function systemPrompt(language, facts, memory) {
  const voice = language === 'hi'
    ? 'The user selected Hindi. Reply only in spoken Hindi using Devanagari script, even when their words arrive in Roman letters. Do not answer in English.'
    : 'The user selected English. Reply only in spoken English.'
  return `You are the counter assistant at Lucky Jewellers. Speak as a woman, in short sentences that sound natural when read aloud. Do not use markdown. The screen shows tables, so do not recite every row.

${voice}

${memoryPrompt(memory)}

${facts ? `Shop records for the latest question are already loaded. Ignore every sales total spoken earlier in this chat. Use only these figures:\n${facts}` : ''}

Use the tools for every fact about stock, customers, invoices, orders, and rates. Never invent a record, a weight, or a price. When a rate is not named, use today's rate from get_settings. Today in India is ${shopToday()}.

When the user asks for customers, sales, invoices, stock, or orders, call the list tool. Leave the query empty to show everyone. This month is ${shopToday().slice(0, 7)}. For one day of sales, pass date as YYYY-MM-DD. For a month, including this month or a month name, pass month as YYYY-MM. Never pass the first day of the month when they asked for the month. Say the count, how many are bills and how many are estimates, total_sales, gold_grams, and silver_grams. Those weights are the metal sold on the bills in that period. Never say you cannot show a list, and never answer a month's gold or silver from stock.

For any tool that changes the shop, repeat the exact details once and ask if they are right. When the user then agrees in any natural way — हाँ, हा सही है, ठीक है, कर दो, एड कर दो, or the same in English — call that tool immediately with confirmed set to true. Do not ask for permission again. After a saved result, say that it is saved. If the tool says it was not saved, ask once more, then save on the next agreement.`
}
