import { Router } from 'express';
import { getDb } from '../db/mongo.js';
import { talk } from '../assistant/talk.js';
import {
  appendMessage,
  clearMessages,
  importMessages,
  learnFromTurn,
  olderMessages,
  readNotes,
  recallMessages,
  recentMessages,
  writeNotes,
} from '../assistant/memory.js';

const router = Router();

router.get('/history', async (req, res) => {
  const db = await getDb();
  const before = typeof req.query.before === 'string' ? req.query.before : '';
  const page = before ? await olderMessages(db, before) : await recentMessages(db);
  res.json(page);
});

router.delete('/history', async (req, res) => {
  const db = await getDb();
  await clearMessages(db);
  res.json({ cleared: true });
});

router.post('/import', async (req, res) => {
  const db = await getDb();
  const result = await importMessages(db, req.body?.messages);
  res.json(result);
});

router.post('/', async (req, res) => {
  const body = req.body || {};
  const said = utterance(body);
  const hindi = body.language === 'hi' || /[\u0900-\u097F]/.test(said);
  if (!said) {
    return res.json({ reply: hindi ? 'बताइए, क्या करना है?' : 'Tell me what you would like to do.' });
  }
  try {
    const db = await getDb();
    const language = body.language === 'en' ? 'en' : 'hi';
    const savedUser = await appendMessage(db, { role: 'user', content: said, language });
    const [page, notes] = await Promise.all([recentMessages(db, 20), readNotes(db)]);
    const oldestRecent = page.messages[0]?.created_at;
    const recalled = (await recallMessages(db, said, shopToday())).filter((item) => item.id !== savedUser.id && (!oldestRecent || item.created_at < oldestRecent));
    const result = await talk(page.messages, req.get('cookie') || '', body.language, { notes, recalled });
    const savedReply = await appendMessage(db, { role: 'assistant', content: result.reply, cards: result.cards, language });
    res.json({
      ...result,
      user_id: savedUser.id,
      user_created_at: savedUser.created_at,
      assistant_id: savedReply.id,
      assistant_created_at: savedReply.created_at,
    });
    const key = process.env.ANTHROPIC_API_KEY;
    learnFromTurn(key, process.env.ANTHROPIC_MODEL, said, result.reply, notes)
      .then((next) => writeNotes(db, next))
      .catch((err) => console.error('Assistant memory failed:', err.message));
  } catch (err) {
    console.error('Assistant failed:', err.message);
    res.json({
      reply: hindi
        ? 'अभी जवाब नहीं बन पाया। एक बार फिर कहिए।'
        : 'I could not answer just now. Please say that again.',
    });
  }
});

function utterance(body) {
  if (typeof body.message === 'string' && body.message.trim()) return body.message.trim();
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const last = messages.at(-1);
  if (last?.role === 'user' && typeof last.content === 'string') return last.content.trim();
  return '';
}

function shopToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

export default router;
