const AGREEMENTS = new Set([
  'yes',
  'yeah',
  'yep',
  'ok',
  'okay',
  'ok do it',
  'yes please',
  'confirm',
  'confirmed',
  'do it',
  'go ahead',
  'proceed',
  'sure',
  'haan',
  'han',
  'ha',
  'haan kar do',
  'han kar do',
  'kar do',
  'karo',
  'theek hai',
  'thik hai',
  'theek hai kar do',
  'thik hai kar do',
  'bilkul',
  'ha ji',
  'hanji',
  'sahi hai',
  'हाँ',
  'हां',
  'जी',
  'जी हाँ',
  'जी हां',
  'ठीक है',
  'ठीक',
  'कर दो',
  'करो',
  'सही है',
  'हाँ कर दो',
  'हां कर दो',
])

const YES_START = /^(yes|yeah|yep|ok|okay|sure|haan|han|ha+|theek hai|thik hai|bilkul|sahi hai)(\s|$)|^(हाँ|हां|हा|जी|ठीक है|ठीक|सही है|सही|कर दो|करो)(\s|$)/
const EXTRA_CHANGE = /\b(and also|also change|और भी|बदल|change the|नया रेट)\b/

export function isAgreement(text) {
  const trimmed = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[।.!,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!trimmed || trimmed.length > 48) return false
  if (AGREEMENTS.has(trimmed)) return true
  if (EXTRA_CHANGE.test(trimmed)) return false
  if (YES_START.test(trimmed)) return true
  if (/(एड कर दो|ऐड कर दो|कर दो|add कर दो|सेव कर दो)/.test(trimmed) && !/^(एक |add a )/.test(trimmed)) return true
  return false
}
