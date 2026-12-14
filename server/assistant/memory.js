import { ObjectId } from '../db/mongo.js'

const MESSAGES = 'assistant_messages'
const NOTEBOOK = 'assistant_notebook'
const NOTEBOOK_ID = 'shop'
const STOP = new Set([
  'the', 'and', 'that', 'this', 'what', 'with', 'from', 'about', 'earlier', 'yesterday', 'remember', 'last', 'time',
  'आप', 'यह', 'वो', 'वह', 'कल', 'की', 'के', 'में', 'का', 'को', 'से', 'है', 'हैं', 'एक', 'और', 'बता', 'बताओ', 'याद', 'करो', 'कर', 'दो', 'मुझे', 'उस', 'इस', 'पहले', 'पिछले', 'बात', 'क्या', 'कहा', 'कही', 'वाला', 'वाली', 'what', 'said',
])

let indexed = false

export function refersToPast(text) {
  return /कल|पिछल|याद|पहले|उस दिन|बात की|earlier|yesterday|last time|remember|that customer|वो कस्टमर|वह कस्टमर/i.test(String(text || ''))
}

export function searchTerms(text) {
  return tokens(text).slice(0, 6)
}

const GENERIC = new Set([
  ...STOP,
  'सेल', 'बिक्री', 'बिक्र', 'टोटल', 'total', 'सोना', 'gold', 'चाँदी', 'चांदी', 'silver', 'बिल', 'invoice', 'महीने', 'महीना', 'month', 'कस्टमर', 'customer', 'दिखाओ', 'दिखा', 'लिस्ट', 'list', 'सारे', 'स्टॉक', 'stock', 'डिजाइन', 'design', 'अक्टूबर', 'अक्तूबर', 'october', 'सितंबर', 'september',
])

export function recallQuery(text, today) {
  const words = tokens(text).filter((word) => !GENERIC.has(word))
  if (/कल|yesterday/i.test(String(text || '')) && !words.length) return { day: previousDay(today) }
  if (words.length) return { terms: words }
  if (refersToPast(text)) return { recent: true }
  return null
}

export function mergeNotes(existing, incoming) {
  const notes = (existing || []).map((note) => ({ ...note }))
  for (const item of incoming || []) {
    const text = String(item?.text || '').replace(/\s+/g, ' ').trim().slice(0, 180)
    if (!text) continue
    const kind = ['person', 'preference', 'task', 'correction'].includes(item.kind) ? item.kind : 'preference'
    const index = notes.findIndex((note) => overlaps(note.text, text))
    const next = {
      id: notes[index]?.id || new ObjectId().toString(),
      text,
      kind: kind === 'correction' ? 'preference' : kind,
      updated_at: new Date().toISOString(),
    }
    if (index >= 0) notes[index] = next
    else notes.push(next)
  }
  return notes.slice(-40)
}

export function applyLearning(existing, modelText) {
  const parsed = parseNotes(modelText)
  return mergeNotes(existing, parsed)
}

export async function recentMessages(db, limit = 40) {
  await ensureIndex(db)
  const rows = await db.collection(MESSAGES).find({}).sort({ created_at: -1 }).limit(limit + 1).toArray()
  return page(rows, limit)
}

export async function olderMessages(db, before, limit = 40) {
  await ensureIndex(db)
  if (!before) return recentMessages(db, limit)
  const rows = await db.collection(MESSAGES).find({ created_at: { $lt: before } }).sort({ created_at: -1 }).limit(limit + 1).toArray()
  return page(rows, limit)
}

export async function appendMessage(db, message) {
  await ensureIndex(db)
  const doc = {
    role: message.role === 'assistant' ? 'assistant' : 'user',
    content: String(message.content || '').slice(0, 4000),
    cards: slimCards(message.cards),
    language: message.language === 'en' ? 'en' : 'hi',
    created_at: new Date().toISOString(),
  }
  const result = await db.collection(MESSAGES).insertOne(doc)
  return publicMessage({ ...doc, _id: result.insertedId })
}

export async function importMessages(db, messages) {
  await ensureIndex(db)
  const count = await db.collection(MESSAGES).countDocuments()
  if (count > 0) return { imported: 0 }
  const source = (messages || []).filter((item) => item && typeof item.content === 'string' && (item.role === 'user' || item.role === 'assistant')).slice(-80)
  if (!source.length) return { imported: 0 }
  const now = Date.now()
  const docs = source.map((item, index) => ({
    role: item.role,
    content: item.content.slice(0, 4000),
    cards: slimCards(item.cards),
    language: 'hi',
    created_at: new Date(now - (source.length - index) * 1000).toISOString(),
  }))
  await db.collection(MESSAGES).insertMany(docs)
  return { imported: docs.length }
}

export async function clearMessages(db) {
  await db.collection(MESSAGES).deleteMany({})
}

export async function recallMessages(db, text, today) {
  const query = recallQuery(text, today)
  if (!query) return []
  if (query.day) {
    const rows = await db.collection(MESSAGES).find({}).sort({ created_at: -1 }).limit(400).toArray()
    return rows.filter((row) => shopDay(row.created_at) === query.day).reverse().slice(-12).map(publicMessage)
  }
  if (query.recent) {
    const rows = await db.collection(MESSAGES).find({}).sort({ created_at: -1 }).limit(12).toArray()
    return rows.reverse().map(publicMessage)
  }
  const pattern = query.terms.map(escapeRegExp).join('|')
  const rows = await db.collection(MESSAGES).find({ content: { $regex: pattern, $options: 'i' } }).sort({ created_at: -1 }).limit(8).toArray()
  return rows.reverse().map(publicMessage)
}

export async function readNotes(db) {
  const doc = await db.collection(NOTEBOOK).findOne({ _id: NOTEBOOK_ID })
  return Array.isArray(doc?.notes) ? doc.notes : []
}

export async function writeNotes(db, notes) {
  await db.collection(NOTEBOOK).updateOne(
    { _id: NOTEBOOK_ID },
    { $set: { notes, updated_at: new Date().toISOString() } },
    { upsert: true },
  )
}

export async function learnFromTurn(apiKey, model, userText, reply, notes) {
  if (!apiKey || !worthLearning(userText, reply)) return notes
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        model: model || 'claude-haiku-4-5',
        max_tokens: 300,
        system: 'You keep a short notebook for a jewellery shop assistant. Return JSON only, with the shape {"notes":[{"text":"...","kind":"person|preference|task|correction"}]}. Add a note only for a lasting fact: a person with name, phone, or address; how the owner likes answers; an unfinished job; or a correction of something she got wrong. Do not store sales totals, weights, invoice counts, rates, or stock counts. If a new note replaces an old one, write the replacement. If nothing is worth keeping, return {"notes":[]}. Each text stays under 160 characters.',
        messages: [{
          role: 'user',
          content: `Existing notes:\n${(notes || []).map((note) => note.text).join('\n') || '(none)'}\n\nUser: ${String(userText).slice(0, 1000)}\nAssistant: ${String(reply).slice(0, 1000)}`,
        }],
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return notes
    const text = (data.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('\n')
    return applyLearning(notes, text)
  } catch {
    return notes
  }
}

export function memoryPrompt(memory = {}) {
  const notes = (memory.notes || []).map((note) => `- ${note.text}`).filter((line) => line !== '- ').join('\n')
  const recalled = (memory.recalled || [])
    .map((item) => `${item.role === 'assistant' ? 'She' : 'Owner'}: ${String(item.content || '').slice(0, 500)}`)
    .join('\n')
  const parts = []
  if (notes) parts.push(`Notebook of what you have learned at this shop. Use it for people, habits, and unfinished work. Do not use it as a sales total, a weight, or a rate:\n${notes}`)
  if (recalled) parts.push(`Older conversation that matches this question. Numbers in it are old words. Read sales, stock, and rates from the shop again:\n${recalled}`)
  return parts.join('\n\n')
}

function worthLearning(userText, reply) {
  if (/पूरी लिस्ट स्क्रीन पर है|The full list is on the screen/.test(String(reply || ''))) return false
  return String(userText || '').trim().length >= 8
}

function parseNotes(modelText) {
  const raw = String(modelText || '').trim()
  const match = raw.match(/\{[\s\S]*\}/)
  if (!match) return []
  try {
    const parsed = JSON.parse(match[0])
    return Array.isArray(parsed.notes) ? parsed.notes : []
  } catch {
    return []
  }
}

function tokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !STOP.has(word))
}

function overlaps(left, right) {
  const words = new Set(tokens(right))
  return tokens(left).some((word) => words.has(word))
}

function previousDay(today) {
  const date = new Date(`${today}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return ''
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

function shopDay(iso) {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(parsed)
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function page(rows, limit) {
  const hasOlder = rows.length > limit
  const messages = rows.slice(0, limit).reverse().map(publicMessage)
  return { messages, has_older: hasOlder }
}

function publicMessage(doc) {
  return {
    id: String(doc._id),
    role: doc.role,
    content: doc.content,
    cards: doc.cards || [],
    created_at: doc.created_at,
  }
}

function slimCards(cards) {
  if (!Array.isArray(cards)) return []
  return cards.slice(0, 4).map((card) => ({
    kind: card.kind,
    count: card.count,
    total: card.total,
    gold_grams: card.gold_grams,
    silver_grams: card.silver_grams,
    bills: card.bills,
    estimates: card.estimates,
    rows: Array.isArray(card.rows) ? card.rows.slice(0, 300) : [],
  }))
}

async function ensureIndex(db) {
  if (indexed) return
  await db.collection(MESSAGES).createIndex({ created_at: -1 })
  indexed = true
}
