import assert from 'node:assert/strict'
import test from 'node:test'
import { applyLearning, mergeNotes, recallQuery, refersToPast } from './memory.js'

test('a correction replaces the note about the same person', () => {
  const notes = mergeNotes(
    [{ id: '1', text: 'Aman lives behind the drain.', kind: 'person', updated_at: '2026-10-01T00:00:00.000Z' }],
    [{ text: 'Aman lives near the main market.', kind: 'correction' }],
  )
  assert.equal(notes.length, 1)
  assert.equal(notes[0].id, '1')
  assert.match(notes[0].text, /main market/)
  assert.equal(notes[0].kind, 'preference')
})

test('sales totals are not required for the notebook parser', () => {
  const notes = applyLearning([], '{"notes":[]}')
  assert.deepEqual(notes, [])
  const learned = applyLearning([], '```json\n{"notes":[{"text":"The owner likes spoken Hindi.","kind":"preference"}]}\n```')
  assert.equal(learned.length, 1)
  assert.equal(learned[0].text, 'The owner likes spoken Hindi.')
})

test('the notebook stays short', () => {
  const existing = Array.from({ length: 40 }, (_, index) => ({ id: String(index), text: `note ${index} unique`, kind: 'task' }))
  const notes = mergeNotes(existing, [{ text: 'A fresh unfinished job for Ramesh.', kind: 'task' }])
  assert.equal(notes.length, 40)
  assert.match(notes.at(-1).text, /Ramesh/)
  assert.equal(notes[0].text, 'note 1 unique')
})

test('older chat is searched only when the question points at the past', () => {
  assert.equal(refersToPast('अक्टूबर में टोटल कितनी सेल हुई'), false)
  assert.equal(refersToPast('कल जिस कस्टमर की बात की थी'), true)
  assert.deepEqual(recallQuery('कल क्या कहा था', '2026-10-28'), { day: '2026-10-27' })
  assert.ok(recallQuery('वो अमन वाला कस्टमर याद है', '2026-10-28').terms.includes('अमन'))
  assert.ok(recallQuery('अमन का फोन क्या है', '2026-10-28').terms.includes('अमन'))
  assert.equal(recallQuery('सारे कस्टमर दिखाओ', '2026-10-28'), null)
})
