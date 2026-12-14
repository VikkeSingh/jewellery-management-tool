import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const MEMORY = 'jewel-assistant-chat';
const LANG = 'jewel-assistant-lang';

const text = {
  hi: {
    you: 'आप',
    she: 'वह',
    speak: 'बोलें',
    stop: 'रुकें',
    send: 'भेजें',
    clear: 'साफ करें',
    placeholder: 'या यहाँ लिखें',
    thinking: 'सोच रही है…',
    hint: 'माइक दबाकर बोलिए। लिस्ट यहीं दिखेगी। पुरानी बातें दुकान पर रहेंगी, और वह उन्हें याद रखेगी।',
    older: 'पुरानी बातें',
    missed: 'मैं समझ नहीं पाई।',
    failed: 'अभी जवाब नहीं आया। फिर कोशिश कीजिए।',
    quiet: 'आवाज़ नहीं पहुँची। एक बार फिर बोलिए, या लिख दीजिए।',
    fallback: 'इस ब्राउज़र का हिन्दी माइक नहीं चला। हिन्दी में ही बोलिए, वह हिन्दी में जवाब देगी।',
    total: 'कुल',
  },
  en: {
    you: 'You',
    she: 'She',
    speak: 'Speak',
    stop: 'Stop',
    send: 'Send',
    clear: 'Clear',
    placeholder: 'Or type here',
    thinking: 'Thinking…',
    hint: 'Tap the mic and speak. Lists appear here. Older messages stay at the shop, and she remembers them.',
    older: 'Older',
    missed: 'I did not catch that.',
    failed: 'No answer came back. Please try again.',
    quiet: 'I could not hear that. Speak again, or type it.',
    fallback: 'Hindi listening is not available in this browser.',
    total: 'Total',
  },
};

const titles = {
  customers: { hi: 'कस्टमर', en: 'Customers' },
  invoices: { hi: 'सेल्स', en: 'Sales' },
  articles: { hi: 'डिज़ाइन', en: 'Designs' },
  pieces: { hi: 'स्टॉक', en: 'Stock' },
  orders: { hi: 'ऑर्डर', en: 'Orders' },
};

const columns = {
  customers: [
    ['name', 'नाम', 'Name'],
    ['phone', 'फ़ोन', 'Phone'],
    ['address', 'पता', 'Address'],
  ],
  invoices: [
    ['invoice_number', 'नंबर', 'Number'],
    ['customer_name', 'कस्टमर', 'Customer'],
    ['grand_total', 'रकम', 'Amount'],
    ['invoice_date', 'तारीख', 'Date'],
    ['document_type', 'प्रकार', 'Type'],
  ],
  articles: [
    ['name', 'नाम', 'Name'],
    ['metal', 'धातु', 'Metal'],
    ['purity', 'प्योरिटी', 'Purity'],
    ['quantity', 'संख्या', 'Qty'],
  ],
  pieces: [
    ['article_name', 'डिज़ाइन', 'Design'],
    ['tag_number', 'टैग', 'Tag'],
    ['net_weight', 'वज़न', 'Weight'],
    ['status', 'स्थिति', 'Status'],
  ],
  orders: [
    ['order_number', 'नंबर', 'Number'],
    ['customer_name', 'कस्टमर', 'Customer'],
    ['status', 'स्थिति', 'Status'],
    ['estimated_amount', 'रकम', 'Amount'],
  ],
};

function loadMessages() {
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORY) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((item) => item && typeof item.content === 'string' && (item.role === 'user' || item.role === 'assistant'))
      .slice(-40);
  } catch {
    return [];
  }
}

export default function Assistant() {
  const [language, setLanguage] = useState(() => (localStorage.getItem(LANG) === 'en' ? 'en' : 'hi'));
  const [messages, setMessages] = useState(loadMessages);
  const [draft, setDraft] = useState('');
  const [hearing, setHearing] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [hasOlder, setHasOlder] = useState(false);
  const recognition = useRef(null);
  const log = useRef(null);
  const follow = useRef(true);
  const pendingScroll = useRef(null);
  const voices = useRef(window.speechSynthesis?.getVoices() || []);

  useEffect(() => {
    const loadVoices = () => {
      voices.current = window.speechSynthesis?.getVoices() || [];
    };
    loadVoices();
    window.speechSynthesis?.addEventListener('voiceschanged', loadVoices);
    return () => {
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
      window.speechSynthesis?.removeEventListener('voiceschanged', loadVoices);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(LANG, language);
  }, [language]);

  useEffect(() => {
    localStorage.setItem(MEMORY, JSON.stringify(messages.slice(-40)));
  }, [messages]);

  useEffect(() => {
    let gone = false;
    const local = loadMessages();
    (async () => {
      if (local.length) {
        try { await api.assistant.importMessages(local); } catch { /* the server copy is enough next time */ }
      }
      try {
        const page = await api.assistant.history();
        if (gone || !page.messages?.length) return;
        setMessages(page.messages);
        setHasOlder(Boolean(page.has_older));
      } catch { /* keep the messages already on this browser */ }
    })();
    return () => { gone = true; };
  }, []);

  useEffect(() => {
    const box = log.current;
    if (!box) return;
    if (pendingScroll.current !== null) {
      box.scrollTop = box.scrollHeight - pendingScroll.current;
      pendingScroll.current = null;
      return;
    }
    if (follow.current) box.scrollTo(0, box.scrollHeight);
  }, [messages, hearing]);

  const words = text[language];

  async function clearChat() {
    setMessages([]);
    setHasOlder(false);
    setNotice('');
    localStorage.removeItem(MEMORY);
    try { await api.assistant.clear(); } catch { /* the screen is already clear */ }
  }

  async function loadOlder() {
    const oldest = messages[0]?.created_at;
    if (!oldest || !hasOlder) return;
    follow.current = false;
    pendingScroll.current = log.current ? log.current.scrollHeight : 0;
    try {
      const page = await api.assistant.history(oldest);
      const older = page.messages || [];
      setHasOlder(Boolean(page.has_older));
      if (!older.length) {
        pendingScroll.current = null;
        return;
      }
      setMessages((current) => {
        const ids = new Set(current.map((item) => item.id));
        return [...older.filter((item) => !ids.has(item.id)), ...current];
      });
    } catch {
      pendingScroll.current = null;
    }
  }

  async function ask(saidText) {
    const said = saidText.trim();
    if (!said || busy) return;
    follow.current = true;
    const next = [...messages, { role: 'user', content: said }];
    setMessages(next);
    setDraft('');
    setHearing('');
    setBusy(true);
    try {
      const result = await api.assistant.talk(said, language);
      const reply = result.reply || words.missed;
      setMessages([
        ...next.slice(0, -1),
        { role: 'user', content: said, id: result.user_id, created_at: result.user_created_at },
        { role: 'assistant', content: reply, cards: Array.isArray(result.cards) ? result.cards : [], id: result.assistant_id, created_at: result.assistant_created_at },
      ]);
      speak(reply);
    } catch (err) {
      setMessages([...next, { role: 'assistant', content: err.message || words.failed }]);
    } finally {
      setBusy(false);
    }
  }

  function listen(fallback = false) {
    if (!SpeechRecognition || busy) return;
    const rec = new SpeechRecognition();
    recognition.current = rec;
    rec.lang = language === 'en' ? 'en-IN' : (fallback ? 'en-IN' : 'hi-IN');
    rec.interimResults = true;
    let sent = false;
    let heard = '';
    let recovered = false;
    let silence = 0;
    const submit = (text) => {
      const said = text.trim();
      if (!said || sent) return;
      sent = true;
      ask(said);
    };
    rec.onresult = (event) => {
      let finalText = '';
      let interim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalText += piece;
        else interim += piece;
      }
      heard = `${finalText} ${interim}`.trim();
      setHearing(interim || finalText);
      window.clearTimeout(silence);
      silence = window.setTimeout(() => rec.stop(), 900);
      if (finalText.trim()) submit(finalText);
    };
    rec.onerror = (event) => {
      const unsupported = event.error === 'language-not-supported' || event.error === 'language-unavailable';
      if (!fallback && language === 'hi' && unsupported) {
        recovered = true;
        setNotice(words.fallback);
        listen(true);
        return;
      }
      if (event.error !== 'aborted' && event.error !== 'no-speech') {
        setNotice(words.quiet);
      }
      setListening(false);
    };
    rec.onend = () => {
      window.clearTimeout(silence);
      if (recovered) return;
      setListening(false);
      submit(heard);
    };
    if (!fallback) setNotice('');
    setListening(true);
    rec.start();
  }

  function stop() {
    recognition.current?.stop();
    setListening(false);
  }

  function speak(text) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const run = () => {
      const hindi = language === 'hi' || /[\u0900-\u097F]/.test(text);
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = hindi ? 'hi-IN' : 'en-IN';
      const prefix = hindi ? 'hi' : 'en';
      const voice = voices.current.find((item) => item.lang.toLowerCase().startsWith(prefix) && /lekha|heera|swara|neerja|veena|female|woman|zira|samantha/i.test(item.name))
        || voices.current.find((item) => item.lang.toLowerCase().startsWith(prefix));
      if (voice) utterance.voice = voice;
      synth.cancel();
      window.setTimeout(() => {
        synth.speak(utterance);
        if (synth.paused) synth.resume();
      }, 60);
    };
    voices.current = synth.getVoices();
    if (voices.current.length) {
      run();
      return;
    }
    const load = () => {
      voices.current = synth.getVoices();
      if (!voices.current.length) return;
      synth.removeEventListener('voiceschanged', load);
      run();
    };
    synth.addEventListener('voiceschanged', load);
    synth.getVoices();
  }

  return (
    <div className="assistant">
      <div className="page-header">
        <h2>सहायक · Assistant</h2>
        <div className="lang-switch">
          <button type="button" className="secondary" onClick={clearChat}>{words.clear}</button>
          <button type="button" className={language === 'hi' ? '' : 'secondary'} onClick={() => setLanguage('hi')}>हिन्दी</button>
          <button type="button" className={language === 'en' ? '' : 'secondary'} onClick={() => setLanguage('en')}>English</button>
        </div>
      </div>
      <div className="card assistant-log" ref={log}>
        {messages.length === 0 && <p className="hint">{words.hint}</p>}
        {hasOlder && <button type="button" className="secondary" onClick={loadOlder}>{words.older}</button>}
        {messages.map((message, index) => (
          <div key={message.id || index} className={`assistant-bubble ${message.role === 'user' ? 'user' : 'she'}`}>
            <span>{message.role === 'user' ? words.you : words.she}</span>
            <p>{message.content}</p>
            {(message.cards || []).map((card, cardIndex) => (
              <RecordList key={cardIndex} card={card} language={language} totalLabel={words.total} />
            ))}
          </div>
        ))}
        {hearing && <p className="hint">{hearing}</p>}
        {busy && <p className="hint">{words.thinking}</p>}
        {notice && <p className="error-text">{notice}</p>}
      </div>
      <form className="assistant-bar" onSubmit={(event) => { event.preventDefault(); ask(draft); }}>
        <button
          type="button"
          className={listening ? 'danger' : ''}
          onClick={listening ? stop : () => listen()}
          disabled={!SpeechRecognition || busy}
        >
          {listening ? words.stop : words.speak}
        </button>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={words.placeholder}
          disabled={busy}
        />
        <button type="submit" disabled={busy || !draft.trim()}>{words.send}</button>
      </form>
      {!SpeechRecognition && (
        <p className="hint">This browser has no microphone speech. Type instead, or open the page in Chrome.</p>
      )}
    </div>
  );
}

function RecordList({ card, language, totalLabel }) {
  const fields = columns[card.kind] || [];
  const title = titles[card.kind]?.[language] || card.kind;
  return (
    <div className="assistant-list">
      <div className="assistant-list-title">
        {title} · {card.count ?? card.rows.length}
        {card.total !== undefined && card.total !== null ? ` · ${totalLabel} ₹${Number(card.total).toLocaleString('en-IN')}` : ''}
        {metalLine(card, language)}
      </div>
      <div className="assistant-table-wrap">
        <table>
          <thead>
            <tr>
              {fields.map((field) => <th key={field[0]}>{language === 'hi' ? field[1] : field[2]}</th>)}
            </tr>
          </thead>
          <tbody>
            {card.rows.map((row, index) => (
              <tr key={row.id || index}>
                {fields.map((field) => <td key={field[0]}>{showCell(row[field[0]], field[0], language)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function metalLine(card, language) {
  if (card.gold_grams === undefined && card.silver_grams === undefined) return '';
  const gold = language === 'hi' ? 'सोना' : 'Gold';
  const silver = language === 'hi' ? 'चाँदी' : 'Silver';
  return ` · ${gold} ${card.gold_grams ?? 0} g · ${silver} ${card.silver_grams ?? 0} g`;
}

function showCell(value, key, language) {
  if (value === undefined || value === null || value === '') return '—';
  if (key === 'grand_total' || key === 'estimated_amount') return `₹${Number(value).toLocaleString('en-IN')}`;
  if (key === 'invoice_date') {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }).format(date);
  }
  if (key === 'document_type') {
    if (value === 'estimate') return language === 'hi' ? 'एस्टिमेट' : 'Estimate';
    if (value === 'tax_invoice') return language === 'hi' ? 'बिल' : 'Invoice';
  }
  if (key === 'status') {
    const labels = {
      in_stock: language === 'hi' ? 'स्टॉक में' : 'In stock',
      sold: language === 'hi' ? 'बिक गया' : 'Sold',
      reserved: language === 'hi' ? 'रुका हुआ' : 'Reserved',
      pending: language === 'hi' ? 'बाकी' : 'Pending',
      completed: language === 'hi' ? 'पूरा' : 'Completed',
      cancelled: language === 'hi' ? 'रद्द' : 'Cancelled',
    };
    return labels[value] || String(value);
  }
  return String(value);
}
