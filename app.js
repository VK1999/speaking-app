/* Speak Daily — stage 1
   A 15-minute daily speaking quest: read a story, retell it to an audience, get feedback, take a mission.
   Everything is stored in this browser (localStorage). AI calls go straight from the browser to the Gemini API
   with the key you paste in on first launch. */
'use strict';

// ---------- storage ----------
const KEY = 'speakdaily.v1';
const BETA_KEY = 'speakdaily.beta.v1';
const MODELS = {
  main: ['gemini-3.5-flash', 'gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'],
  lite: ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-3.5-flash']
};
// models that recently hit a free-tier limit are skipped until this time (ms)
const cooldown = {};
const DEFAULT_MODELS = MODELS.main;
const LEVELS = {
  1: { name: 'Everyday', read: 'B1: clear everyday English, short sentences, 170-210 words', words: 'useful everyday words and phrases a B1-B2 speaker may not use yet', keys: 5 },
  2: { name: 'Confident', read: 'B2: natural, varied sentences, 200-240 words', words: 'B2-C1 words and phrases for conversation and discussion', keys: 5 },
  3: { name: 'Advanced', read: 'C1: rich, natural, slightly literary English with varied sentence structure and one or two idioms, 230-280 words, an idea with some nuance', words: 'natural expressions that fluent native speakers use in real conversation and smart discussion, but learners rarely produce: noun forms of phrasal verbs (e.g. "wind-down", "pushback", "follow-through", "trade-off"), vivid collocations and compound terms (e.g. "cue-reward loop", "low-hanging fruit", "diminishing returns", "a slow burn"), idioms (e.g. "by and large", "cut corners") and precise discussion words (e.g. "concede", "nuance", "candid"). Prefer expressions over single textbook words. Never basic words like articulate, important, interesting. Every item must UPGRADE a plain phrase the learner would normally say', keys: 4 },
  4: { name: 'Expert', read: 'C1-C2: sophisticated, essay-like but still spoken-friendly English, 260-320 words, an idea with a twist or a counter-argument', words: 'advanced natural expressions for persuasive discussion and witty conversation: idioms, phrasal nouns, sharp collocations and precise words (e.g. "moot point", "tacit", "a double-edged sword", "move the goalposts", "path dependence"). Prefer expressions over single textbook words, e.g. "a sticking point" (instead of "the main problem"), "a slow burn" (instead of "something that takes time"), "diminishing returns" (instead of "it stops helping after a while"). Never basic words. Every item must UPGRADE a plain phrase the learner would normally say; if you cannot name that plain phrase, pick a different item', keys: 3 }
};
const S = load();
if (!S.betaInit) { S.level = Math.max(S.level || 3, 4); S.betaInit = true; }
S.saved = S.saved || []; S.notes = S.notes || []; S.spare = S.spare || [];
Object.keys(S.days).forEach((k) => { const d = S.days[k]; if (k > dkey() && d.content && !d.storyIdx && !d.runs) { if ((d.content.stories || []).filter(Boolean).length === 4) S.spare.push(d.content); delete S.days[k]; } });
mergeBeta();
// One-time move of everything saved while testing the beta (saved stories, notes, words, practice history) into this app.
function mergeBeta() {
  if (S.mergedBeta) return;
  let B = null;
  try { B = JSON.parse(localStorage.getItem(BETA_KEY)); } catch (e) { B = null; }
  S.mergedBeta = true;
  if (!B || !B.days) { save(); return; }
  const uniq = (arr, key) => { const seen = new Set(); return arr.filter((x) => { const k = key(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  // days: the beta's version wins (saved stories and notes point into it); keep finished quests from either side
  Object.keys(B.days).forEach((k) => {
    const mine = S.days[k] || {}, theirs = B.days[k];
    const done = mine.complete || theirs.complete;
    S.days[k] = Object.assign({}, mine, theirs, { complete: !!done, runs: Object.assign({}, mine.runs || {}, theirs.runs || {}) });
    if (mine.missionAccepted) S.days[k].missionAccepted = true;
    if (mine.checkin && !theirs.checkin) S.days[k].checkin = mine.checkin;
  });
  S.saved = uniq((B.saved || []).concat(S.saved), (x) => x.id);
  S.notes = uniq((S.notes || []).concat(B.notes || []), (x) => x.text + '|' + x.id);
  S.words = uniq((S.words || []).concat(B.words || []), (x) => String(x.word).toLowerCase());
  S.known = Array.from(new Set((S.known || []).concat(B.known || [])));
  S.usedWords = Array.from(new Set((S.usedWords || []).concat(B.usedWords || [])));
  S.sessions = uniq((S.sessions || []).concat(B.sessions || []), (x) => [x.date, x.secs, x.words, x.format].join('|')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  S.level = Math.max(S.level || 3, B.level || 3);
  S.levelCount = Math.max(S.levelCount || 0, B.levelCount || 0);
  S.topicLog = Object.assign({}, S.topicLog || {}, B.topicLog || {});
  if (!S.apiKey && B.apiKey) S.apiKey = B.apiKey;
  if (!S.interests.length && (B.interests || []).length) S.interests = B.interests;
  save();
}
Object.values(S.days).forEach((d) => { ['retell', 'reaction', 'answer', 'feedback', 'redo', 'metrics', 'retryUsed'].forEach((f) => { delete d[f]; }); });
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.assign(blank(), s);
  } catch (e) {
    return blank();
  }
}
function blank() { return { apiKey: '', model: '', lang: 'en-IN', interests: [], days: {}, words: [], sessions: [], usedWords: [], known: [], level: 4, levelCount: 0, saved: [], notes: [] }; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save on this device.'); } }

// ---------- dates ----------
function dkey(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function today() { return dkey(); }
function day(k = today()) { return (S.days[k] = S.days[k] || {}); }
function streak() {
  let n = 0, d = new Date();
  if (!(S.days[dkey(d)] || {}).complete) d = addDays(d, -1);
  while ((S.days[dkey(d)] || {}).complete) { n++; d = addDays(d, -1); }
  return n;
}

// ---------- helpers ----------
const $app = document.getElementById('app');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function say(text) {
  if (!('speechSynthesis' in window)) return toast('This browser cannot read words aloud.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = S.lang || 'en-IN'; u.rate = 0.9;
  speechSynthesis.speak(u);
}
const FILLERS = /\b(u+m+|u+h+|erm+|hmm+|you know|i mean)\b/gi;
function metrics(rec) {
  const words = (rec.text.match(/\S+/g) || []).length;
  const mins = Math.max(rec.secs, 1) / 60;
  return { words, secs: Math.round(rec.secs), wpm: rec.secs >= 10 ? Math.round(words / mins) : 0, fillers: (rec.text.match(FILLERS) || []).length, pauses: rec.pauses };
}
const clockStr = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

// ---------- icons ----------
const I = {
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  arrow: (c = '#1A1305') => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
  mic: (c = 'currentColor', s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`,
  cam: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  flame: (c = '#FFB84D', s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.6 1 2.5 2 3 0-3 0-5.5 1-8.5z"/></svg>`,
  speaker: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F4F1EA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>',
  target: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFB84D" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  gear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  chev: (open) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A09C94" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:rotate(${open ? 180 : 0}deg);transition:transform .2s;flex-shrink:0"><path d="M6 9l6 6 6-6"/></svg>`,
  refresh: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  bookmark: (on) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="${on ? '#FFB84D' : 'none'}" stroke="${on ? '#FFB84D' : 'currentColor'}" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v16l-5-4-5 4z"/></svg>`,
  note: (c = 'currentColor') => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h9l3 3v13H6z"/><path d="M9 11h6M9 15h4"/></svg>`,
  trash: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFB84D" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C6F36B" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  today: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  grid: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></svg>',
  book: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h10a4 4 0 0 1 4 4v10H9a4 4 0 0 1-4-4z"/><path d="M9 10h6M9 14h4"/></svg>',
  bars: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 19h16M7 16v-5M12 16V7M17 16v-8"/></svg>'
};

// ---------- Gemini ----------
const workingModel = {};
function thinkingFor(model, level) {
  if (/^gemini-2\.5/.test(model)) return /flash/.test(model) ? { thinkingBudget: level === 'medium' ? 1024 : 0 } : null;
  if (/^gemini-3/.test(model)) return { thinkingLevel: level };
  return null;
}
async function findModels() {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': S.apiKey } });
    if (!res.ok) return false;
    const list = ((await res.json()).models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => /^gemini-[\d.]+-flash(-lite)?(-latest)?$/.test(n) || /^gemini-flash(-lite)?-latest$/.test(n))
      .filter((n) => !(S.dead || {})[n]);
    const ver = (n) => parseFloat((n.match(/gemini-([\d.]+)/) || [0, 99])[1]);
    list.sort((a, b) => ver(b) - ver(a));
    const lite = list.filter((n) => /lite/.test(n)), full = list.filter((n) => !/lite/.test(n));
    S.found = { at: today(), main: full.concat(lite), lite: lite.concat(full) }; save();
    return list.length > 0;
  } catch (e) { return false; }
}
async function gemini(prompt, opts = {}) {
  try { return await geminiOnce(prompt, opts); }
  catch (e) {
    if (!e.limit || opts.bg) throw e;
    // every model was at its per-minute limit: wait a little and try once more
    if (e.limit === 'minute') { await new Promise((r) => setTimeout(r, 20000)); return geminiOnce(prompt, opts); }
    throw e;
  }
}
async function geminiOnce(prompt, { temperature = 0.9, tier = 'main', thinking = 'low' } = {}) {
  if (!S.apiKey) throw new Error('Add your Gemini API key in Settings first.');
  const found = (S.found && S.found[tier]) || [];
  const base = (MODELS[tier] || MODELS.main).concat(found.filter((m) => !(MODELS[tier] || []).includes(m)));
  let models = S.model && tier === 'main' ? [S.model, ...base.filter((m) => m !== S.model)] : base.slice();
  S.dead = S.dead || {};
  models = models.filter((m) => !S.dead[m]);
  if (workingModel[tier]) models = [workingModel[tier], ...models.filter((m) => m !== workingModel[tier])];
  let lastErr;
  let limited = null;
  for (const model of models) {
    if ((cooldown[model] || 0) > Date.now()) { limited = limited || 'minute'; continue; }
    let tc = thinkingFor(model, thinking);
    for (let attempt = 0; attempt < 2; attempt++) {
      const generationConfig = { responseMimeType: 'application/json', temperature };
      if (tc) generationConfig.thinkingConfig = tc;
      let res;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': S.apiKey },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig })
        });
      } catch (e) { throw new Error('No internet connection, or the request was blocked.'); }
      if (res.status === 400 || res.status === 404) {
        const body = await res.text();
        if (/API key not valid|API_KEY_INVALID/i.test(body)) throw new Error('That API key was not accepted. Check it in Settings.');
        if (tc && /thinking/i.test(body)) { tc = null; continue; } // model doesn't take that thinking setting: retry without it
        if (res.status === 404 || /not found|is not supported|unknown model|invalid model|deprecat|no longer available|retired/i.test(body)) {
          S.dead[model] = today(); save(); // this model is gone for this key: never try it again
          lastErr = new Error('Model ' + model + ' is not available.'); break;
        }
        throw new Error('The AI request failed (' + res.status + ').');
      }
      if (res.status === 429) {
        const body = await res.text();
        const daily = /per ?day|PerDay|daily/i.test(body);
        cooldown[model] = Date.now() + (daily ? 6 * 3600e3 : 60e3);
        if (!daily || limited !== 'minute') limited = daily ? (limited || 'day') : 'minute';
        break; // try the next model
      }
      if (res.status === 401 || res.status === 403) throw new Error('That API key was not accepted. Check it in Settings.');
      if (res.status >= 500) { lastErr = new Error('Google\'s AI is overloaded right now. Try again in a minute.'); cooldown[model] = Date.now() + 30e3; break; }
      if (!res.ok) throw new Error('The AI request failed (' + res.status + ').');
      const data = await res.json();
      const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
      const text = parts.filter((p) => !p.thought).map((p) => p.text || '').join('');
      workingModel[tier] = model;
      return parseJSON(text);
    }
  }
  // every model we know failed or is gone: ask Google which models this key can use, once a day, and retry
  if (!limited && !geminiOnce.searched && (!S.found || S.found.at !== today())) {
    geminiOnce.searched = true;
    if (await findModels()) return geminiOnce(prompt, { temperature, tier, thinking });
  }
  if (limited) {
    const e = new Error(limited === 'day'
      ? "Today's free AI limit is used up on every model. It resets overnight (around 1:30 pm India time). Your recording is saved, so you can come back for feedback later."
      : 'The free AI limit is busy right now. Your recording is saved. Tap Try again in a minute.');
    e.limit = limited; throw e;
  }
  throw lastErr || new Error('No Gemini model was available for this key.');
}
function parseJSON(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The AI sent back something unreadable. Try again.');
  return JSON.parse(t.slice(a, b + 1));
}

const FORMATS = ['listener', 'room', 'situation'];
const AUDIENCE_SPEC = {
  listener: 'one person the learner knows who needs this idea right now. name = their first name; desc = who they are to the learner WITHOUT their name (e.g. "your friend from college"); where/who/mood = 1-3 words each (who = relation, e.g. "Close friend"); opener = the exact worried or curious line they say to the learner that makes this story useful to them; mission = what to achieve with the story for this person, under a minute; highlight = the key 3-6 word part of the mission, copied exactly from it',
  room: 'a small live audience. name = "The host"; desc = the venue in a few words (e.g. "open mic at a café"); where = 2-3 words venue; who = audience size, e.g. "~30 people"; mood = one word; opener = the exact line the host says to introduce the learner to the room; mission = what to do with this crowd, starting with grabbing them in the first 10 seconds; highlight = the key 3-6 word part of the mission, copied exactly from it',
  situation: 'a real-life moment with someone the learner barely knows. name = their first name; desc = who they are WITHOUT their name (e.g. "a friend of a friend"); where/who/mood = 1-3 words each; opener = the exact casual line they say that naturally invites this story; mission = how to share the story in THIS specific setting (fit the place, never mention a different place), keep it short, then ask them a question back; highlight = the key 3-6 word part of the mission, copied exactly from it'
};
function recentTitles() {
  return Object.keys(S.days).sort().slice(-7).flatMap((k) => ((S.days[k].content || {}).stories || []).filter(Boolean).map((x) => x.title)).slice(-15);
}
function avoidList() {
  const all = S.usedWords.concat(S.known, S.words.map((w) => w.word)).map((w) => String(w).toLowerCase());
  return Array.from(new Set(all)).slice(-120);
}
function storyPrompt(i, format, interest, labelOverride) {
  const L = LEVELS[S.level] || LEVELS[3];
  const label = labelOverride || ['Story of the day', 'From your interests', 'From your interests', 'From your interests'][i];
  const avoid = avoidList();
  return `You write content for a daily speaking-practice app for an adult who wants to speak clearly and confidently in conversation and in discussions.
Write ONE story. Label: "${label}". Topic: ${interest ? 'within "' + interest + '" (pick a fresh angle inside it)' : 'the single most surprising, widely relevant idea you can think of today, from any field'}.${recentTitles().length ? ' Do not repeat or closely resemble these recent stories: ' + recentTitles().join(' | ') + '.' : ''}
Reading level: ${L.read}. Warm, spoken-friendly prose with one surprising idea that is easy to retell out loud. Exactly 5 paragraphs, no lists. Avoid specific statistics, dates, quotes or named studies unless you are certain they are true; explain ideas instead.
"words": 6 items: the HARDEST, least common words in the paragraphs, the ones an Indian learner with good everyday English is least likely to know or to use themselves (e.g. "contemporary", "concealed", "unadvertised", "pristine", "paradox"). Pick roughly one or two per paragraph, copied EXACTLY as written. Include a multi-word expression ONLY if its meaning cannot be guessed from its parts (e.g. "a sticking point", "cue-reward loop"). NEVER pick transparent phrases or easy words whose meaning is obvious, such as "work overtime", "on full display", "airtight", "important", "interesting". In "instead", give the plain everyday word or phrase it can replace.${avoid.length ? ' Never use any of these as "words" (the learner already has them): ' + avoid.join(', ') + '.' : ''}
"keywords": ${L.keys} short cue phrases (2-4 words) that follow the story in order.
"audience": ${AUDIENCE_SPEC[format]}.
"mission": a small real-world task: share this idea with one real person today in under 30 seconds, with 2 short practical tips and an easier version.
${i === 0 ? '"wordOfDay": one more word or phrase at this level that is NOT among the story words and not in the never-use list.' : ''}
Return ONLY JSON: {"story":{"label":"${label}","topic":"1-2 words","title":"hooky headline, max 10 words","teaser":"two short sentences that make someone want to read it","minutes":3,"paragraphs":["",""],"keywords":[""],"words":[{"word":"","say":"pronunciation respelling like kun-SEED","pos":"part of speech","meaning":"plain meaning, max 14 words","example":"one natural example sentence","instead":"the plain everyday word or phrase this can replace"}],"audience":{"format":"${format}","name":"","desc":"","where":"","who":"","mood":"","opener":"","mission":"","highlight":""},"mission":{"text":"","tips":["",""],"easier":""}}${i === 0 ? ',"wordOfDay":{"word":"","say":"","pos":"","meaning":"","example":"","instead":""}' : ''}}`;
}
const building = {};
let bgPausedUntil = 0;
// runs the background story jobs one after another, so they never crowd out what you're doing
function bgQueue(tasks) {
  return tasks.reduce((p, t) => p.then(async (acc) => {
    if (bgPausedUntil > Date.now()) { acc.push({ status: 'rejected', reason: new Error('paused') }); return acc; }
    try { acc.push({ status: 'fulfilled', value: await t() }); }
    catch (e) { if (e.limit) bgPausedUntil = Date.now() + 30 * 60e3; acc.push({ status: 'rejected', reason: e }); }
    return acc;
  }), Promise.resolve([]));
}
let extraBusy = false;
async function makeExtra() {
  const d = day(); d.extra = d.extra || [];
  const pool = shuffle(S.interests.length ? S.interests : ['psychology', 'technology', 'everyday life']);
  const jobs = [0, 1, 2].map((n) => gemini(storyPrompt(1, FORMATS[n], pool[n % pool.length], 'Extra reading'), { thinking: 'low' }).then((out) => {
    const st = out.story || out; st.label = 'Extra reading';
    st.audience = Object.assign({ format: FORMATS[n] }, st.audience || {});
    d.extra.push(st); (st.words || []).forEach((w) => w.word && S.usedWords.push(w.word.toLowerCase()));
    save(); if (ui.screen === 'stories') render();
  }));
  const rs = await Promise.allSettled(jobs);
  const bad = rs.find((r) => r.status === 'rejected');
  if (bad && rs.every((r) => r.status === 'rejected')) throw bad.reason;
}
// Writes the 4 stories (and word of the day) into holder.content. tag is a day key, or 'spare'.
function fillSet(holder, tag, prevFormat, bg = false) {
  let formats = shuffle(FORMATS);
  if (prevFormat && formats[0] === prevFormat) formats = [formats[1], formats[0], formats[2]];
  formats.push(FORMATS[Math.floor(Math.random() * 3)]);
  const pool = S.interests.length ? S.interests : ['psychology', 'technology', 'everyday life'];
  S.topicLog = S.topicLog || {};
  const ints = shuffle(pool).sort((x, y) => (S.topicLog[x] || '') < (S.topicLog[y] || '') ? -1 : (S.topicLog[x] || '') > (S.topicLog[y] || '') ? 1 : 0);
  ints.slice(0, 3).forEach((x) => { S.topicLog[x] = tag + ':' + Date.now(); });
  holder.content = holder.content || { stories: [null, null, null, null] };
  if (!holder.content.stories) holder.content.stories = [null, null, null, null];
  while (holder.content.stories.length < 4) holder.content.stories.push(null);
  const c = holder.content;
  const job = (i) => {
    if (c.stories[i]) return Promise.resolve();
    return gemini(storyPrompt(i, formats[i], i > 0 ? ints[(i - 1) % ints.length] : ''), { thinking: 'low', bg, tier: bg ? 'lite' : 'main' }).then((out) => {
      const st = out.story || out;
      st.audience = Object.assign({ format: formats[i] }, st.audience || {});
      if (!FORMATS.includes(st.audience.format)) st.audience.format = formats[i];
      c.stories[i] = st;
      if (out.wordOfDay && out.wordOfDay.word) { c.wordOfDay = out.wordOfDay; S.usedWords.push(out.wordOfDay.word.toLowerCase()); }
      (st.words || []).forEach((w) => w.word && S.usedWords.push(w.word.toLowerCase()));
      save();
      if (tag === today() && ui.screen === 'home') render();
    });
  };
  const run = bg ? bgQueue([0, 1, 2, 3].map((i) => () => job(i))) : Promise.allSettled([0, 1, 2, 3].map(job));
  return run.then((rs) => {
    const failed = rs.find((r) => r.status === 'rejected');
    if (!c.stories.some(Boolean)) throw failed ? failed.reason : new Error('No stories came back. Try again.');
    return c;
  });
}
function makeDay(k = today()) {
  if (building[k]) return building[k];
  const d = (S.days[k] = S.days[k] || {});
  // a spare set written on an earlier visit makes today open instantly, even after skipped days
  if (!d.content && (S.spare || []).length) { d.content = S.spare.shift(); save(); }
  if (d.content && d.content.stories && d.content.stories.filter(Boolean).length === 4) { refillSpare(); return Promise.resolve(d.content); }
  const prevK = dkey(addDays(new Date(k + 'T12:00:00'), -1));
  const prev = S.days[prevK] || {};
  const prevFormat = prev.format || (prev.content && prev.content.stories && prev.content.stories[0] && prev.content.stories[0].audience.format);
  building[k] = fillSet(d, k, prevFormat).then((c) => { delete building[k]; refillSpare(); return c; }, (e) => {
    delete building[k];
    if (d.content && !d.content.stories.some(Boolean)) { delete d.content; save(); }
    throw e;
  });
  return building[k];
}
// keeps one full set of stories ready for the next time the app opens
let spareBusy = false;
function refillSpare() {
  S.spare = S.spare || [];
  if (spareBusy || S.spare.length >= 1 || !S.apiKey || bgPausedUntil > Date.now()) return;
  spareBusy = true;
  const holder = {};
  const tdy = (S.days[today()] || {}).content;
  const prevFormat = tdy && tdy.stories && tdy.stories[0] && tdy.stories[0].audience.format;
  // wait until the screen is idle, so it never competes with today's stories or feedback
  setTimeout(() => fillSet(holder, 'spare', prevFormat, true).then((c) => {
    if (c.stories.filter(Boolean).length === 4 && c.wordOfDay) { S.spare.push(c); save(); }
  }).catch(() => {}).finally(() => { spareBusy = false; }), 15000);
}

// ---------- speech recognition ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function makeRecorder(onFatal) {
  let rec = null, active = false, finals = [], interim = '', startAt = 0, stopAt = 0, lastAt = 0, pauses = 0;
  function begin() {
    rec = new SR();
    rec.lang = S.lang || 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      const now = Date.now();
      if (lastAt && now - lastAt > 3000 && (finals.length || interim)) pauses++;
      lastAt = now;
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finals.push(r[0].transcript.trim()); else tmp += r[0].transcript;
      }
      interim = tmp.trim();
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') { active = false; onFatal && onFatal(e.error); }
    };
    rec.onend = () => {
      if (interim) { finals.push(interim); interim = ''; }
      if (active) { try { begin(); } catch (err) { /* ignore */ } }
    };
    rec.start();
  }
  return {
    start() { finals = []; interim = ''; pauses = 0; active = true; startAt = Date.now(); lastAt = 0; begin(); },
    stop() {
      active = false; stopAt = Date.now();
      return new Promise((resolve) => {
        let done = false;
        const finish = () => { if (done) return; done = true; if (interim) { finals.push(interim); interim = ''; } resolve({ text: finals.join(' ').replace(/\s+/g, ' ').trim(), secs: (stopAt - startAt) / 1000, pauses }); };
        if (rec) { rec.onend = finish; try { rec.stop(); } catch (e) { finish(); } }
        setTimeout(finish, 1500);
      });
    },
    elapsed() { return (Date.now() - startAt) / 1000; },
    active() { return active; },
    abort() { active = false; try { rec && rec.abort(); } catch (e) { /* ignore */ } }
  };
}

// ---------- UI state ----------
let ui = { screen: 'home', slide: 0 };
let dailyLoading = false;
let recorder = null, tick = null;
function go(screen, extra = {}) {
  stopTick();
  if (typeof hideSelTool === 'function') hideSelTool();
  if (recorder && recorder.active()) recorder.abort();
  ui = Object.assign({ screen }, extra);
  render();
  window.scrollTo(0, 0);
}
function stopTick() { if (tick) { clearInterval(tick); tick = null; } }
function startTick() {
  stopTick();
  tick = setInterval(() => { const el = document.getElementById('clock'); if (el && recorder) el.textContent = clockStr(recorder.elapsed()); }, 250);
}
function story() { const c = day().content; return c ? c.stories[day().storyIdx ?? 0] : null; }
// progress is kept per story, so practising one story never mixes with another
function runKey(st) { return st ? String(st.title || '') : ''; }
function run(st = story(), d = day()) { d.runs = d.runs || {}; const k = runKey(st); return (d.runs[k] = d.runs[k] || {}); }

// ---------- render ----------
function render() {
  if (!S.apiKey || !S.interests.length) { if (!ui.screen.startsWith('onb')) ui = { screen: 'onb1', picks: S.interests.slice() }; }
  const fn = SCREENS[ui.screen] || SCREENS.home;
  $app.innerHTML = fn();
  after[ui.screen] && after[ui.screen]();
}
const after = {};
function questLine(st) {
  const d = day(), r = ((d.runs || {})[runKey(st)]) || {};
  if (r.feedback) return { t: 'You practised this one ✓', sub: 'Read it again any time' };
  if (d.complete) return { t: "Today's quest is done ✓", sub: 'Bonus practice: read → retell → feedback' };
  return { t: "Today's quest starts here", sub: 'Read → Retell → Feedback · 15 min' };
}

function topbar(title, step, backTo, right = '') {
  const steps = [0, 1, 2].map((i) => `<span class="${i < step ? 'done' : i === step ? 'now' : ''}"></span>`).join('');
  return `<header class="topbar"><div class="row between">
    <button class="iconbtn" data-a="nav" data-to="${backTo}" aria-label="Back">${I.back}</button>
    <span style="font-size:13px;font-weight:600;color:#C9C5BC">${esc(title)}</span>
    <span style="width:44px;text-align:right;font-size:13px" class="muted">${right}</span></div>
    ${step >= 0 ? `<div class="steps" aria-hidden="true">${steps}</div>` : ''}</header>`;
}
function navbar(on) {
  const b = (id, icon, label) => `<button class="${on === id ? 'on' : ''}" data-a="nav" data-to="${id}">${icon}<span>${label}</span></button>`;
  return `<nav class="nav" aria-label="Main"><div class="nav-inner">${b('home', I.today, 'Today')}${b('stories', I.grid, 'Stories')}${b('words', I.book, 'Notebook')}${b('progress', I.bars, 'Progress')}</div></nav>`;
}
function avatar(a, size) {
  const letter = (a.name || '?').trim()[0] || '?';
  return `<span class="avatar" style="width:${size}px;height:${size}px;background:var(--av);color:var(--avink);font-size:${Math.round(size * 0.42)}px" aria-hidden="true">${esc(letter.toUpperCase())}</span>`;
}
function instead(w) {
  if (!w || !w.instead) return '';
  return `<div class="upgrade"><span class="label" style="color:var(--accent)">Instead of</span><span class="was">${esc(w.instead)}</span><span>→ say “${esc(w.word)}”</span></div>`;
}
function errBox(msg, retry) { return `<div class="err">${esc(msg)}</div>${retry ? `<button class="btn ghost small" data-a="${retry}">Try again</button>` : ''}`; }
function loading(text) { return `<div class="stack gap12"><p class="muted">${esc(text)}</p><div class="skeleton" style="height:28px"></div><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:70px"></div></div>`; }

const INTEREST_OPTIONS = ['Technology', 'Science', 'Psychology', 'History', 'Space', 'Business', 'Sports', 'Movies & shows', 'Games', 'Music', 'Design', 'Philosophy', 'Food', 'Travel', 'Health & fitness', 'Money'];

const SCREENS = {
  // ----- onboarding -----
  onb1() {
    const picks = ui.picks || [];
    const all = Array.from(new Set(INTEREST_OPTIONS.concat(picks)));
    return `<section class="screen"><div class="content gap22" style="padding-top:40px">
      <div class="stack gap8"><span class="label" style="color:var(--accent)">Welcome</span>
        <h1 class="display" style="font-size:30px;line-height:1.15">What do you actually enjoy?</h1>
        <p class="muted" style="font-size:15px;line-height:1.5">Your daily stories will come from these. Pick 3 or more. You can change them later.</p></div>
      <div class="row wrap gap8">${all.map((x) => `<button class="choice ${picks.includes(x) ? 'on' : ''}" data-a="pick" data-v="${esc(x)}" aria-pressed="${picks.includes(x)}">${esc(x)}</button>`).join('')}</div>
      <form class="row gap8" data-form="addInterest"><input type="text" name="v" placeholder="Add your own, e.g. Formula 1" aria-label="Add an interest"><button class="btn ghost small" style="width:auto">Add</button></form>
    </div><div class="foot"><div class="foot-inner"><button class="btn primary" data-a="onbNext" ${picks.length < 1 ? 'disabled' : ''}>Continue</button></div></div></section>`;
  },
  onb2() {
    return `<section class="screen"><div class="content gap20" style="padding-top:40px">
      <button class="iconbtn" data-a="nav" data-to="onb1" aria-label="Back">${I.back}</button>
      <div class="stack gap8"><span class="label" style="color:var(--accent)">One-time setup</span>
        <h1 class="display" style="font-size:28px;line-height:1.15">Connect the AI</h1>
        <p class="muted" style="font-size:15px;line-height:1.55">The app uses Google's Gemini to write stories and give feedback. It's free for personal use. You need your own key:</p></div>
      <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;font-size:15px;line-height:1.5;color:var(--text2)">
        <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:var(--accent)">aistudio.google.com/apikey</a> and sign in with Google.</li>
        <li>Tap <b>Create API key</b> and copy it.</li><li>Paste it below.</li></ol>
      <label class="field">Gemini API key<input type="password" id="key" autocomplete="off" value="${esc(S.apiKey)}" placeholder="Paste your key"></label>
      <p class="note">The key is saved only in this browser and is sent only to Google. On Google's free tier, your requests may be used to improve their products, so avoid saying very private things in practice.</p>
      ${ui.err ? errBox(ui.err) : ''}
    </div><div class="foot"><div class="foot-inner"><button class="btn primary" data-a="saveKey" ${ui.busy ? 'disabled' : ''}>${ui.busy ? 'Checking the key…' : 'Start'}</button></div></div></section>`;
  },

  // ----- home -----
  home() {
    const d = day(), c = d.content;
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
    const monday = addDays(now, -((now.getDay() + 6) % 7));
    const week = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => {
      const k = dkey(addDays(monday, i));
      const cls = [(S.days[k] || {}).complete ? 'done' : '', k === today() ? 'today' : ''].join(' ');
      return `<div><span>${l}</span><i class="${cls}"></i></div>`;
    }).join('');
    const hr = now.getHours();
    const hello = hr < 12 ? 'Good morning.' : hr < 17 ? 'Good afternoon.' : 'Good evening.';
    const y = S.days[dkey(addDays(now, -1))] || {};
    const needCheckin = y.missionAccepted && !y.checkin;

    let storyBlock;
    const shown = c && c.stories ? c.stories.map((s, j) => ({ s, j })).filter((x) => x.s) : [];
    if (ui.err && !shown.length) storyBlock = errBox(ui.err, 'loadDaily');
    else if (!shown.length) storyBlock = loading("Writing today's stories…");
    else {
      const i = Math.min(ui.slide || 0, shown.length - 1);
      storyBlock = `<div class="storycard">
        <div class="dots" aria-hidden="true">${shown.map((_, n) => `<i class="${n === i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="slides" id="slides" aria-label="Today's stories, swipe for more">${shown.map(({ s, j }) => `
          <div class="slide" role="button" tabindex="0" data-a="openStory" data-i="${j}" aria-label="Read: ${esc(s.title)}">
            <div class="row gap10" style="padding-right:56px"><span class="pill">${esc(s.label)}</span><span style="font-size:12px;color:#D9C3A6">${esc(s.topic)} · ${esc(s.minutes || 3)} min</span></div>
            <h1>${esc(s.title)}</h1><p>${esc(s.teaser)}</p></div>`).join('')}</div>
        <button class="questrow" data-a="openStory" data-i="current" data-map="${shown.map((x) => x.j).join(',')}">
          <span class="stack gap4"><span style="font-size:13px;font-weight:600" id="qtitle">${questLine(shown[i].s).t}</span>
          <span style="font-size:12px;color:#D9C3A6" id="qsub">${questLine(shown[i].s).sub}</span></span>
          <span class="arrowdot">${I.arrow()}</span></button></div>`;
    }
    const w = c && c.wordOfDay;
    const wordBlock = w ? `<section class="card stack gap16" aria-label="Word of the day">
      <div class="row between"><span class="label">Word of the day</span>
        <button class="toggle row gap6" data-a="newWord" ${ui.wordBusy ? 'disabled' : ''} aria-label="Get a different word">${I.refresh}${ui.wordBusy ? 'Finding one…' : 'New word'}</button></div>
      <div class="stack gap4"><div class="row gap10" style="align-items:flex-start"><span class="display" style="font-size:32px;font-weight:700;line-height:1.1;flex:1;min-width:0">${esc(w.word)}</span>
        <span class="row gap8" style="padding-top:2px"><button class="speak" style="width:40px;height:40px" data-a="say" data-v="${esc(w.word)}" aria-label="Hear pronunciation">${I.speaker}</button>
        <button class="speak" style="width:40px;height:40px" data-a="saveWotd" aria-pressed="${S.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase())}" aria-label="${S.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase()) ? 'Saved to Notebook' : 'Save word'}">${I.bookmark(S.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase()))}</button></span></div>
        <span class="muted" style="font-size:13px">${esc(w.say)} · ${esc(w.pos)}</span></div>
      <div class="stack gap10"><p style="font-size:17px;line-height:1.45">${esc(w.meaning)}</p><p class="example">“${esc(w.example)}”</p></div>
      ${instead(w)}
      <div class="row between gap8" style="padding-top:14px;border-top:1px solid var(--line)"><span class="row gap8">${I.target}<span style="font-size:13px;color:var(--accent)">Use it once when you retell today's story</span></span>
        <button class="toggle" data-a="knowWord" data-v="${esc(w.word)}">${S.known.includes(w.word.toLowerCase()) ? 'Noted' : 'I know this'}</button></div></section>` : '';
    const past = Object.keys(S.days).filter((k) => k < today() && S.days[k].content && (S.days[k].content.stories || [])[S.days[k].doneIdx ?? S.days[k].storyIdx ?? 0]).sort().reverse().slice(0, 4);
    const pastBlock = past.length ? `<section class="stack gap12"><div class="row between"><h2 class="display" style="font-size:19px;font-weight:600">Earlier stories</h2><button class="btn link" style="width:auto;min-height:32px" data-a="nav" data-to="stories">See all</button></div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">${past.map((k, n) => {
        const s = S.days[k].content.stories[S.days[k].doneIdx ?? S.days[k].storyIdx ?? 0];
        const bg = ['#F2C9A8', '#C9D8F2', '#D9EBC2', '#E7D3F0'][n % 4];
        return `<button data-a="openPast" data-k="${k}" style="border:none;border-radius:20px;padding:16px;min-height:150px;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;background:${bg};text-align:left;color:#121212">
          <span style="font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;opacity:.75">${esc(s.topic)}</span>
          <span class="display" style="font-size:16px;font-weight:600;line-height:1.25">${esc(s.title)}</span></button>`;
      }).join('')}</div></section>` : '';

    return `<section class="screen"><div class="content has-dock gap22">
      <header class="row between"><div class="stack gap4"><p class="greet-date">${esc(dateStr)}</p><p class="display" style="font-size:20px;font-weight:600">${hello}</p></div>
        <div class="row gap8"><div class="streak">${I.flame()}<span>${streak() ? streak() + ' day' + (streak() === 1 ? '' : 's') : 'Start a streak'}</span></div><button class="iconbtn" style="margin:0" data-a="nav" data-to="settings" aria-label="Settings">${I.gear}</button></div></header>
      <div class="week" aria-label="This week">${week}</div>
      ${needCheckin ? `<button class="list-item" data-a="nav" data-to="checkin" style="background:#13201C;border-color:#24433A"><span class="stack gap4"><span class="label" style="color:#8FC7B5">Yesterday's mission</span><span style="font-size:15px;font-weight:600">How did it go?</span></span>${I.arrow('#8FC7B5')}</button>` : ''}
      ${storyBlock}${wordBlock}${pastBlock}
    </div>
    <div class="dock"><div class="dock-inner"><button data-a="soon">${I.mic()}Talk to partner</button><button data-a="soon">${I.cam}Describe a photo</button></div></div>
    ${navbar('home')}</section>`;
  },

  // ----- read -----
  read() {
    const s = currentReadStory();
    if (!s) return SCREENS.home();
    const para = (p) => {
      // find the story's key words (first match each), then make every other word tappable too
      const marks = [];
      (s.words || []).forEach((w, n) => {
        const k = String(w.word || '').trim(); if (!k) return;
        const re = new RegExp('(^|[^A-Za-z])(' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z])', 'i');
        const m = re.exec(p);
        if (m) { const at = m.index + m[1].length; if (!marks.some((x) => at < x.end && at + m[2].length > x.at)) marks.push({ at, end: at + m[2].length, n }); }
      });
      marks.sort((a, b) => a.at - b.at);
      const plain = (t) => t.split(/([A-Za-z][A-Za-z'’-]*)/).map((part, j) => j % 2 ? `<span class="w" data-a="word" data-v="${esc(part)}">${esc(part)}</span>` : esc(part)).join('');
      let html = '', pos = 0;
      marks.forEach((m) => { html += plain(p.slice(pos, m.at)) + `<button class="w key" data-a="keyword" data-n="${m.n}" style="all:unset;cursor:pointer;color:#F4F1EA;border-bottom:2px dotted #FFB84D">${esc(p.slice(m.at, m.end))}</button>`; pos = m.end; });
      html += plain(p.slice(pos));
      return `<p>${html}</p>`;
    };
    const sheet = ui.sheet ? `<button class="sheet-back" data-a="closeSheet" aria-label="Close meaning"></button>
      <section class="sheet" role="dialog" aria-label="Word meaning"><div class="sheet-inner"><div class="grip"></div>
      ${ui.sheet.loading ? `<p class="muted">Looking up “${esc(ui.sheet.word)}”…</p><div class="skeleton" style="height:60px"></div>` : ui.sheet.err ? errBox(ui.sheet.err) : `
        <div class="stack gap4"><div class="row gap10"><span class="display" style="font-size:30px;font-weight:700;line-height:1.1">${esc(ui.sheet.word)}</span><button class="speak" data-a="say" data-v="${esc(ui.sheet.word)}" aria-label="Hear pronunciation">${I.speaker}</button></div>
        <span class="muted" style="font-size:13px">${esc(ui.sheet.say)} · ${esc(ui.sheet.pos)}</span></div>
        <div class="stack gap10"><p style="font-size:17px;line-height:1.45">${esc(ui.sheet.meaning)}</p><p class="example">“${esc(ui.sheet.example)}”</p></div>
        ${instead(ui.sheet)}
        <button class="toggle" style="align-self:flex-start" data-a="knowWord" data-v="${esc(ui.sheet.word)}">${S.known.includes(String(ui.sheet.word).toLowerCase()) ? 'Noted: you know this one' : 'I already know this word'}</button>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn ghost small" data-a="saveWord">${S.words.some((w) => w.word.toLowerCase() === ui.sheet.word.toLowerCase()) ? 'Saved' : 'Save word'}</button><button class="btn primary small" data-a="closeSheet">Got it</button></div>`}
      </div></section>` : '';
    const isPast = !!ui.past;
    const ref = currentRef();
    const mark = `<button class="iconbtn" style="margin:0 -10px 0 0" data-a="toggleSave" aria-pressed="${isSaved(ref)}" aria-label="${isSaved(ref) ? 'Remove from saved' : 'Save this story'}">${I.bookmark(isSaved(ref))}</button>`;
    return `<section class="screen">${topbar(isPast ? (ui.extra ? 'Extra reading' : 'Earlier story') : 'Step 1 of 3 · Read', isPast ? -1 : 0, isPast ? (ui.from || 'home') : 'home', mark)}
      <div class="content has-foot gap22" style="padding:24px 24px 140px">
        <div class="stack gap12"><div class="row gap10"><span class="pill" style="background:var(--story-bg)">${esc(s.label)}</span><span class="muted" style="font-size:12px">${esc(s.topic)}</span></div>
          <h1 class="display" style="font-size:30px;font-weight:700;line-height:1.15">${esc(s.title)}</h1>
          <p class="muted" style="font-size:13px">Tap a word for its meaning. Select any text to save it to your notes.</p></div>
        <div class="reading">${(s.paragraphs || []).map(para).join('')}</div>
      </div>
      ${isPast ? '' : `<div class="foot"><div class="foot-inner"><button class="btn primary" data-a="nav" data-to="retell">Done reading. Retell it ${I.arrow()}</button><span class="muted" style="font-size:12px">Next: tell this story in your own words · 7 min</span></div></div>`}
      ${sheet}</section>`;
  },

  // ----- retell -----
  retell() {
    const s = story(), a = s.audience, d = day();
    const phase = ui.phase || 'ready';
    const w = d.content.wordOfDay;
    const keys = (s.keywords || []).map((k) => `<span class="chip">${esc(k)}</span>`).join('');
    const quietKeys = (s.keywords || []).map((k) => `<span class="qchip">${esc(k)}</span>`).join('');
    if (phase === 'ready') {
      const showKeys = ui.hideKeys !== true;
      return `<section class="screen">${topbar('Step 2 of 3 · Retell', 1, 'read', '7 min')}
        <div class="content has-foot gap20">
          ${audienceCard(a)}
          <section class="stack gap12"><div class="row between"><span class="label" style="color:#8E8A83">If you get stuck</span><button class="toggle" data-a="toggleKeys">${showKeys ? 'Hide' : 'Show'}</button></div>
            ${showKeys ? `<div class="row wrap gap6">${quietKeys}</div>` : '<p class="note">Hard mode: no keywords. Just the idea.</p>'}
            ${w ? `<span style="font-size:13px;color:var(--muted)">Bonus: use <b style="color:var(--accent)">${esc(w.word)}</b> once</span>` : ''}</section>
          ${!SR ? errBox('This browser cannot listen. Open the app in Chrome on Android or a computer.') : ''}
          ${ui.err ? errBox(ui.err) : ''}
        </div>
        <div class="foot"><div class="foot-inner"><button class="btn primary" data-a="startRec" ${SR ? '' : 'disabled'}>${I.mic('#1A1305')} ${startLabel(a)}</button><span class="muted" style="font-size:12px">Pauses are fine. Don't restart.</span></div></div></section>`;
    }
    if (phase === 'rec') {
      return `<section class="screen">${topbar('Step 2 of 3 · Retell', 1, 'retell', '')}
        <div class="content gap20" style="align-items:center;padding-bottom:120px">
          ${ui.hideKeys ? '' : `<div class="row wrap gap8" style="justify-content:center;opacity:.75">${keys}</div>`}
          <div class="stack gap20 grow" style="align-items:center;justify-content:center;padding:20px 0">
            <div style="position:relative;width:150px;height:150px;display:flex;align-items:center;justify-content:center;padding:0;background:none;border:none" class="aud ${a.format}">
              <div class="ring" style="border-color:var(--av)"></div>
              ${a.format === 'room' ? `<span class="avatar" style="width:120px;height:120px;background:#2A1D10;border:2px solid var(--accent)">${I.mic('#FFB84D', 40)}</span>` : avatar(a, 120)}</div>
            <div class="stack gap6" style="align-items:center"><span style="font-size:15px;font-weight:600;color:#C9C5BC">${a.format === 'room' ? 'The room is listening' : esc(a.name) + ' is listening'}</span>
              <span class="clock" id="clock">0:00</span><span style="font-size:15px;color:#C9C5BC">Keep going. Pauses are fine.</span></div></div>
        </div>
        <div class="foot"><div class="foot-inner"><button class="btn ghost" data-a="stopRec"><span style="width:14px;height:14px;border-radius:3px;background:var(--bad)"></span>I'm done</button></div></div></section>`;
    }
    // done
    const r = run().retell;
    const empty = !r || !r.text;
    return `<section class="screen">${topbar('Step 2 of 3 · Retell', 1, 'retell', '')}
      <div class="content has-foot gap20">
        ${empty ? `<h1 class="display" style="font-size:26px;font-weight:700">I didn't catch anything</h1><p class="muted" style="font-size:15px;line-height:1.5">Check that the microphone is allowed for this site, then try again. This doesn't use up your retry.</p>`
        : `<div class="stack gap8"><span class="label" style="color:var(--accent)">You spoke for ${clockStr(r.secs)}</span><h1 class="display" style="font-size:28px;font-weight:700;line-height:1.15">You told the whole story.</h1><p style="font-size:15px;color:#C9C5BC">That's the hard part.</p></div>
        <section class="stack gap10"><span class="label">What the app heard</span><p class="card" style="font-size:15px;line-height:1.6;color:var(--text2)">${esc(r.text)}</p>
        <span class="muted" style="font-size:12px">If it heard a word wrong, that's useful too. It can mean that word needs to be clearer.</span></section>`}
      </div>
      <div class="foot"><div class="foot-inner">
        ${empty ? `<button class="btn primary" data-a="retryRec" data-free="1">Try again</button>`
        : `<button class="btn primary" data-a="nav" data-to="reply">${a.format === 'room' ? 'See how the room took it' : 'See how ' + esc(a.name) + ' reacts'} ${I.arrow()}</button>
           ${run().retryUsed ? '<span class="muted" style="font-size:12px">Retry used for today</span>' : '<button class="btn link" data-a="retryRec">Try once more (1 retry today)</button>'}`}
      </div></div></section>`;
  },

  // ----- audience reply -----
  reply() {
    const s = story(), a = s.audience, d = day();
    const phase = ui.phase || 'load';
    let body;
    if (phase === 'load') body = loading(a.format === 'room' ? 'The room is reacting…' : a.name + ' is thinking…');
    else if (phase === 'err') body = errBox(ui.err, 'loadReply');
    else if (phase === 'rec') {
      return `<section class="screen">${topbar('Step 2 of 3 · Retell', 1, 'reply', '')}
        <div class="content gap20" style="align-items:center;justify-content:center;padding-bottom:140px">
          <p class="center" style="font-size:16px;line-height:1.5;color:#C9C5BC;max-width:320px">“${esc(ui.q)}”</p>
          <span class="clock" id="clock">0:00</span><span class="muted">About 20 seconds. No preparing.</span></div>
        <div class="foot"><div class="foot-inner"><button class="btn ghost" data-a="stopAnswer"><span style="width:14px;height:14px;border-radius:3px;background:var(--bad)"></span>I'm done</button></div></div></section>`;
    } else {
      const rx = run().reaction;
      const qs = rx.questions || [];
      const answered = run().answer && run().answer.text;
      body = `<div class="aud ${a.format}" style="padding:0;background:none;border:none">
        ${a.format === 'room' ? `<div class="stack gap8"><span class="label">How the room took it</span><p style="font-size:17px;line-height:1.5">${esc(rx.reaction)}</p></div>`
        : `<div class="row gap10" style="align-items:flex-start">${avatar(a, 40)}<div class="stack gap6"><span style="font-size:13px;font-weight:600;color:var(--sub)">${esc(a.name)}</span>
           <p class="bubble" style="background:var(--deep);border:1px solid var(--av)">${esc(rx.reaction)}</p></div></div>`}</div>
        ${answered ? `<div class="stack gap8"><span class="label">Your answer</span><p class="bubble me">${esc(run().answer.text)}</p></div>`
        : `<section class="stack gap10"><span class="label">${a.format === 'room' ? qs.length + ' hands up · pick one to answer' : 'Quick reply · about 20 seconds'}</span>
          ${qs.map((q, i) => `<button class="option" data-a="answerQ" data-i="${i}" style="flex-direction:row;align-items:center;gap:12px">
            <span style="flex-grow:1;font-size:15px;line-height:1.45">${esc(q.text || q)}</span>${I.mic('#FFB84D', 20)}</button>`).join('')}
          <p class="note">No preparing. Say the first useful thing that comes to mind.</p></section>`}`;
    }
    return `<section class="screen">${topbar('Step 2 of 3 · Retell', 1, 'retell', '')}
      <div class="content has-foot gap20">${body}</div>
      <div class="foot"><div class="foot-inner"><button class="btn ${run().answer && run().answer.text ? 'primary' : 'link'}" data-a="nav" data-to="feedback">${run().answer && run().answer.text ? 'Get feedback ' + I.arrow() : 'Skip to feedback'}</button></div></div></section>`;
  },

  // ----- feedback -----
  feedback() {
    const d = day();
    const phase = ui.phase || (run().feedback ? 'show' : 'load');
    let body;
    if (phase === 'load') body = loading('Listening back to what you said…');
    else if (phase === 'err') body = errBox(ui.err, 'loadFeedback');
    else if (phase === 'redo') {
      return `<section class="screen">${topbar('Step 3 of 3 · Feedback', 2, 'feedback', '')}
        <div class="content gap20" style="align-items:center;justify-content:center;padding-bottom:140px">
          <span class="label" style="color:var(--accent)">Just the opening</span>
          <p class="center" style="font-size:17px;line-height:1.5;max-width:320px">Try something like: “${esc(run().feedback.fix.try)}”</p>
          <span class="clock" id="clock">0:00</span><span class="muted">About 15 seconds</span></div>
        <div class="foot"><div class="foot-inner"><button class="btn ghost" data-a="stopRedo"><span style="width:14px;height:14px;border-radius:3px;background:var(--bad)"></span>Done</button></div></div></section>`;
    } else {
      const f = run().feedback, m = run().metrics || {};
      const open = ui.open === undefined ? 'grammar' : ui.open;
      const grammar = (f.grammar || []).slice(0, 2);
      body = `<h1 class="display" style="font-size:28px;font-weight:700">How it went</h1>
        <section class="wd"><div class="good"><span class="label" style="color:var(--good)">What worked</span><p>${esc(f.worked)}</p></div>
          <div class="bad"><span class="label" style="color:var(--bad)">What didn't</span><p>${esc(f.didnt)}</p></div></section>
        <section class="fix"><span class="label" style="color:var(--accent)">Fix one thing</span>
          <div class="stack gap6"><span class="display" style="font-size:20px;font-weight:700;line-height:1.25">${esc(f.fix.title)}</span><p style="font-size:14px;line-height:1.5;color:#C9C5BC">${esc(f.fix.why)}</p></div>
          ${f.fix.said ? `<div class="said"><span class="label">You said</span><span>“${esc(f.fix.said)}”</span></div>` : ''}
          <div class="try"><span class="label" style="color:var(--accent)">Try</span><span>“${esc(f.fix.try)}”</span></div>
          ${run().redo ? `<div class="said" style="background:#141C0C"><span class="label" style="color:var(--good)">Your second go</span><span style="color:var(--text)">“${esc(run().redo.text)}”</span><span style="font-size:13px;color:#C9C5BC;margin-top:4px">${esc(run().redo.comment || '')}</span></div>`
          : `<button class="btn primary small" data-a="startRedo" ${SR ? '' : 'disabled'}>${I.mic('#1A1305', 18)} Say just that part again · 15 sec</button>`}
        </section>
        <section class="acc"><button data-a="acc" data-v="grammar" aria-expanded="${open === 'grammar'}"><span class="stack gap4"><span style="font-size:15px;font-weight:600">Grammar fixes</span><span class="muted" style="font-size:12px">${grammar.length ? grammar.length + ' small ' + (grammar.length > 1 ? 'ones' : 'one') + '. Read now, don\'t think about them while speaking' : 'Nothing worth fixing today'}</span></span>${I.chev(open === 'grammar')}</button>
          ${open === 'grammar' && grammar.length ? `<div style="padding-bottom:6px">${grammar.map((g) => `<div class="item"><span style="font-size:14px;color:var(--muted);text-decoration:line-through;text-decoration-color:var(--bad)">“${esc(g.said)}”</span><span style="font-size:15px">“${esc(g.better)}”</span><span class="muted" style="font-size:12px;line-height:1.4">${esc(g.why)}</span></div>`).join('')}</div>` : ''}</section>
        <section class="acc"><button data-a="acc" data-v="insights" aria-expanded="${open === 'insights'}"><span class="stack gap4"><span style="font-size:15px;font-weight:600">Insights</span><span class="muted" style="font-size:12px">How you spoke, not what you said</span></span>${I.chev(open === 'insights')}</button>
          ${open === 'insights' ? `<div class="stack" style="padding-bottom:14px"><div class="stats"><div><b>${m.wpm || 0}</b><span>words / min</span></div><div><b>${m.fillers || 0}</b><span>fillers heard</span></div><div><b>${m.pauses || 0}</b><span>long pauses</span></div></div>
            ${(f.insights || []).map((x) => `<div class="item"><span style="font-size:15px;font-weight:600">${esc(x.title)}</span><span style="font-size:13px;line-height:1.45;color:#C9C5BC">${esc(x.text)}</span></div>`).join('')}
            <div class="item"><span class="muted" style="font-size:12px;line-height:1.45">Speech recognition often drops “um” and “uh”, so the filler count is a minimum. Trends start after 3 sessions in Progress.</span></div></div>` : ''}</section>`;
    }
    return `<section class="screen">${topbar('Step 3 of 3 · Feedback', 2, 'reply', '2 min')}
      <div class="content has-foot gap20">${body}</div>
      ${phase === 'show' ? `<div class="foot"><div class="foot-inner"><button class="btn light" data-a="nav" data-to="mission">Next: today's mission ${I.arrow('#121212')}</button></div></div>` : ''}</section>`;
  },

  // ----- mission -----
  mission() {
    const s = story(), m = s.mission || {}, d = day();
    return `<section class="screen">${topbar('Quest complete', 3, 'feedback', '')}
      <div class="content has-foot gap20">
        <div class="row gap14"><span class="avatar" style="width:52px;height:52px;background:var(--story-bg);border:2px solid var(--accent)">${I.flame('#FFB84D', 24)}</span>
          <div class="stack gap4"><span class="display" style="font-size:22px;font-weight:700">Day ${Math.max(streak(), 1)} done</span><span style="font-size:14px;color:#C9C5BC">One last thing, and it happens outside the app.</span></div></div>
        <section class="aud situation"><span class="label">Today's mission</span>
          <p class="display" style="font-size:23px;font-weight:700;line-height:1.25">${esc(m.text || "Tell one real person today's idea, in under 30 seconds.")}</p>
          <ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:8px">${(m.tips || []).concat(['Hindi counts too. The skill is the same.']).map((t) => `<li class="row gap10" style="align-items:flex-start;font-size:14px;line-height:1.45;color:var(--text2)"><span style="width:6px;height:6px;border-radius:9px;background:var(--ink);margin-top:8px;flex-shrink:0"></span><span>${esc(t)}</span></li>`).join('')}</ul></section>
        <div class="card stack gap4" style="padding:14px 16px"><span style="font-size:14px;font-weight:600">Too much today?</span><span class="muted" style="font-size:13px">${esc(m.easier || 'Send it as a voice note instead.')} Still counts.</span></div>
      </div>
      <div class="foot"><div class="foot-inner"><button class="btn primary" data-a="acceptMission">${d.missionAccepted ? 'Back to home' : "I'm in"}</button><span class="muted" style="font-size:12px">Tomorrow the app will ask how it went</span></div></div></section>`;
  },

  // ----- next-day check-in -----
  checkin() {
    const yk = dkey(addDays(new Date(), -1)), y = S.days[yk] || {};
    const ys = y.content ? y.content.stories[y.doneIdx ?? y.storyIdx ?? 0] : null;
    const c = ui.c || {};
    const opt = (v, t, sub) => `<button class="option ${c.did === v ? 'on' : ''}" data-a="ci" data-k="did" data-v="${v}"><span style="font-size:15px;font-weight:600">${t}</span><span class="muted" style="font-size:13px">${sub}</span></button>`;
    const feel = (v) => `<button class="choice ${c.feel === v ? 'on' : ''}" data-a="ci" data-k="feel" data-v="${esc(v)}">${esc(v)}</button>`;
    return `<section class="screen"><header class="topbar"><div class="row between"><button class="iconbtn" data-a="nav" data-to="home" aria-label="Close">${I.close}</button><span style="font-size:13px;font-weight:600;color:#C9C5BC">Before today's story</span><span style="width:44px"></span></div></header>
      <div class="content has-foot gap22">
        <div class="stack gap8"><span class="label" style="color:#8FC7B5">Yesterday's mission</span><h1 class="display" style="font-size:26px;font-weight:700;line-height:1.2">${esc(ys && ys.mission ? ys.mission.text : 'Did you share yesterday\'s idea with someone?')}</h1></div>
        <section class="stack gap8">${opt('yes', 'I did it', 'Out loud, to a real person')}${opt('note', 'I sent a voice note', 'The easier version')}${opt('no', "Didn't get a chance", 'No streak lost. Today brings a new one')}</section>
        <section class="stack gap10"><span class="label">How did it feel?</span><div class="row wrap gap8">${['Easier than I thought', 'Awkward but fine', 'I froze a bit', 'They were interested'].map(feel).join('')}</div></section>
      </div>
      <div class="foot"><div class="foot-inner"><button class="btn primary" data-a="saveCheckin" ${c.did ? '' : 'disabled'}>Save and see today's story</button></div></div></section>`;
  },

  // ----- tabs -----
  stories() {
    const tab = ui.tab === 'saved' ? 'saved' : 'foryou';
    const d = day(), c = d.content || {};
    const seg = (id, t) => `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}" data-a="tab" data-v="${id}">${t}</button>`;
    const row = (st, attrs, right) => `<button class="list-item" ${attrs}><span class="stack gap4" style="min-width:0"><span class="muted" style="font-size:12px">${esc(st.label === 'Extra reading' ? st.topic : st.label === 'Story of the day' ? 'Story of the day' : st.topic)} · ${esc(st.minutes || 3)} min</span><span style="font-size:15px;font-weight:600;line-height:1.35">${esc(st.title)}</span></span>${right}</button>`;
    const mark = (ref, st) => (((S.days[ref.k] || {}).runs || {})[runKey(st)] || {}).feedback && !ref.x ? I.check : isSaved(ref) ? I.bookmark(true) : '';
    let body;
    if (tab === 'saved') {
      body = S.saved.length ? S.saved.slice().reverse().map((x) => `<button class="list-item" data-a="openRef" data-id="${esc(x.id)}" data-from="stories"><span class="stack gap4" style="min-width:0"><span class="muted" style="font-size:12px">${esc(x.topic || '')} · saved ${esc(x.at)}</span><span style="font-size:15px;font-weight:600;line-height:1.35">${esc(x.title)}</span></span>${I.bookmark(true)}</button>`).join('')
        : '<p class="muted" style="line-height:1.5">Tap the bookmark at the top of any story to keep it here.</p>';
    } else {
      const todays = (c.stories || []).map((st, i) => st ? row(st, `data-a="openPast" data-k="${today()}" data-i="${i}" data-from="stories"`, mark({ k: today(), i, x: false }, st)) : '').join('');
      const extra = (d.extra || []).map((st, i) => row(st, `data-a="openPast" data-k="${today()}" data-i="${i}" data-x="1" data-from="stories"`, mark({ k: today(), i, x: true }, st))).join('');
      body = `<section class="stack gap10"><span class="label">Today</span>${todays || '<p class="muted">Today\'s stories are on their way.</p>'}</section>
        <section class="stack gap10"><span class="label">Extra reading</span>${extra}
          <button class="dashed" data-a="moreStories" ${extraBusy ? 'disabled' : ''}>${extraBusy ? 'Writing 3 stories…' : I.plus + 'Write 3 more stories'}</button>
          <span class="muted center" style="font-size:12px">Extra stories are for reading. Today's quest stays the same.</span></section>`;
    }
    return `<section class="screen"><div class="content has-dock gap20"><h1 class="display" style="font-size:28px;font-weight:700">Stories</h1>
      <div class="seg" role="tablist" style="grid-template-columns:1fr 1fr">${seg('foryou', 'For you')}${seg('saved', 'Saved')}</div>${body}
    </div>${navbar('stories')}</section>`;
  },
  words() {
    const tab = ui.tab === 'notes' ? 'notes' : 'words';
    const seg = (id, t) => `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}" data-a="tab" data-v="${id}">${t}</button>`;
    const words = S.words.length ? S.words.slice().reverse().map((w) => `<div class="card stack gap6"><div class="row gap10"><span class="display" style="font-size:22px;font-weight:700">${esc(w.word)}</span><button class="speak" data-a="say" data-v="${esc(w.word)}" aria-label="Hear ${esc(w.word)}">${I.speaker}</button></div>
        <span class="muted" style="font-size:12px">${esc(w.say || '')}${w.pos ? ' · ' + esc(w.pos) : ''}</span><p style="font-size:15px;line-height:1.45">${esc(w.meaning)}</p>${w.example ? `<p class="example">“${esc(w.example)}”</p>` : ''}${instead(w)}</div>`).join('')
      : '<p class="muted" style="line-height:1.5">Tap any word while reading and choose “Save word”. Saved words come back here.</p>';
    const notes = S.notes.length ? `<span class="muted" style="font-size:13px">${S.notes.length} note${S.notes.length === 1 ? '' : 's'}. Lines you highlighted while reading.</span>` + S.notes.map((n, i) => ({ n, i })).reverse().map(({ n, i }) => `<article class="card stack gap12" style="padding:16px">
        <p class="display" style="font-size:17px;font-weight:500;line-height:1.45">“${esc(n.text)}”</p>
        <div class="row between gap10"><button class="btn link" style="width:auto;min-height:36px;padding:0;justify-content:flex-start;font-size:12px;color:var(--muted);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0" data-a="openRef" data-id="${esc(n.id)}" data-from="words">${esc(n.title)} · ${esc(n.at)}</button>
          <span class="row gap6"><button class="speak" style="width:36px;height:36px;border-radius:10px;background:transparent;border:1px solid #2A2A30" data-a="say" data-v="${esc(n.text)}" aria-label="Read this note aloud">${I.speaker}</button><button class="speak" style="width:36px;height:36px;border-radius:10px;background:transparent;border:1px solid #2A2A30;color:#C9C5BC" data-a="delNote" data-i="${i}" aria-label="Delete note">${I.trash}</button></span></div></article>`).join('')
      : '<p class="muted" style="line-height:1.5">Select any text while reading and tap “Save to notes”. Your notes collect here.</p>';
    return `<section class="screen"><div class="content has-dock gap20"><h1 class="display" style="font-size:28px;font-weight:700">Notebook</h1>
      <div class="seg" role="tablist" style="grid-template-columns:1fr 1fr">${seg('words', 'Words')}${seg('notes', 'Notes')}</div>${tab === 'words' ? words : notes}
    </div>${navbar('words')}</section>`;
  },
  progress() {
    const list = S.sessions.slice().reverse();
    const avg = (k, arr) => arr.length ? Math.round(arr.reduce((a, s) => a + (s[k] || 0), 0) / arr.length) : 0;
    const first = S.sessions.slice(0, 3), last = S.sessions.slice(-3);
    const trend = S.sessions.length >= 6 ? `<section class="card stack gap10"><span class="label">First 3 vs last 3 sessions</span><div class="stats" style="padding:0">
      <div><b>${avg('wpm', first)} → ${avg('wpm', last)}</b><span>words / min</span></div><div><b>${avg('fillers', first)} → ${avg('fillers', last)}</b><span>fillers</span></div><div><b>${avg('pauses', first)} → ${avg('pauses', last)}</b><span>long pauses</span></div></div></section>` : '';
    return `<section class="screen"><div class="content has-dock gap16"><h1 class="display" style="font-size:28px;font-weight:700">Progress</h1>
      <div class="row gap12"><div class="streak">${I.flame()}<span>${streak()} day streak</span></div><span class="muted" style="font-size:13px">${S.sessions.length} session${S.sessions.length === 1 ? '' : 's'}</span></div>
      ${trend || (S.sessions.length ? '<p class="note">After 6 sessions you\'ll see how your first days compare with your latest ones.</p>' : '')}
      ${list.length ? list.map((s) => `<div class="list-item"><span class="stack gap4"><span class="muted" style="font-size:12px">${esc(s.date)} · ${esc(s.format)}</span><span style="font-size:14px">${s.wpm} wpm · ${s.fillers} fillers · ${s.pauses} long pauses</span></span></div>`).join('') : '<p class="muted">Finish your first quest to see your numbers.</p>'}
    </div>${navbar('progress')}</section>`;
  },
  settings() {
    return `<section class="screen"><header class="topbar"><div class="row between"><button class="iconbtn" data-a="nav" data-to="home" aria-label="Back">${I.back}</button><span style="font-size:13px;font-weight:600;color:#C9C5BC">Settings</span><span style="width:44px"></span></div></header>
      <div class="content gap20">
        <label class="field">Gemini API key<input type="password" id="skey" value="${esc(S.apiKey)}" autocomplete="off"></label>
        <label class="field">AI model<input type="text" id="smodel" value="${esc(S.model)}" placeholder="${DEFAULT_MODELS[0]}"><span class="note" style="font-weight:400">Leave empty to pick automatically. Change it if Google retires a model.</span></label>
        <label class="field">Speech language<select id="slang">${[['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['hi-IN', 'Hindi']].map(([v, t]) => `<option value="${v}" ${S.lang === v ? 'selected' : ''}>${t}</option>`).join('')}</select><span class="note" style="font-weight:400">English (India) usually understands Indian accents best.</span></label>
        <label class="field">Level<select id="slevel">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${S.level === n ? 'selected' : ''}>${n}. ${LEVELS[n].name}</option>`).join('')}</select><span class="note" style="font-weight:400">Goes up by itself after 7 finished quests. Words you mark “I already know this” are never taught again (${S.known.length} so far).</span></label>
        <button class="btn primary small" data-a="saveSettings">Save</button>
        <div class="stack gap10" style="padding-top:12px;border-top:1px solid var(--line)"><span class="label">Interests</span><p style="font-size:15px">${esc(S.interests.join(', '))}</p><button class="btn ghost small" data-a="editInterests">Change interests</button></div>
        <div class="stack gap10" style="padding-top:12px;border-top:1px solid var(--line)"><span class="label">Today</span><button class="btn ghost small" data-a="newStories">Write new stories for today</button><p class="note">Use this if today's stories failed to load properly. It replaces them.</p></div>
      </div></section>`;
  }
};

function audienceCard(a) {
  // stories made before this update used other field names
  a = Object.assign({}, a, { opener: a.opener || a.setup || '', desc: a.desc || a.relation || (a.format === 'room' ? a.name : a.setup) || '', where: a.where || (a.format === 'room' ? a.name : ''), who: a.who || a.size || a.relation || '', mood: a.mood || '' });
  if (a.format === 'room' && !/host/i.test(a.name || '')) a.name = 'The host';
  const fact = (k, v) => `<div class="fact"><span>${esc(k)}</span><b>${esc(v || '—')}</b></div>`;
  const whoLabel = a.format === 'room' ? 'Crowd' : 'Who';
  const title = a.format === 'room' ? 'Tonight' : a.format === 'listener' ? "Today's listener" : 'The situation';
  const mission = String(a.mission || '');
  const hl = String(a.highlight || '');
  const missionHtml = hl && mission.includes(hl) ? esc(mission).replace(esc(hl), `<b style="color:var(--accent)">${esc(hl)}</b>`) : esc(mission);
  const face = a.format === 'room' ? `<span class="avatar" style="width:28px;height:28px;background:var(--av)">${I.mic('#1E1426', 14)}</span>` : avatar(a, 28);
  const nameRe = new RegExp('^\\s*' + String(a.name || '').replace(/[^\w]/g, '') + '\\b[,.:]?\\s*', 'i');
  const desc = String(a.desc || '').replace(nameRe, '');
  return `<section class="aud ${a.format}" aria-label="${title}">
      <div class="facts">${fact('Where', a.where)}<i></i>${fact(whoLabel, a.who)}<i></i>${fact('Mood', a.mood)}</div>
      <div class="rule"></div>
      <div class="stack gap12"><p class="display" style="font-size:26px;font-weight:700;line-height:1.2">“${esc(a.opener)}”</p>
        <div class="row gap10">${face}<span style="font-size:14px;color:var(--sub)"><b style="color:var(--text)">${esc(a.name)}</b>${desc ? ' · ' + esc(desc) : ''}</span></div></div>
    </section>
    <section class="card stack gap8" style="padding:16px"><span class="label">Your mission</span><p style="font-size:16px;line-height:1.5">${missionHtml}</p></section>`;
}
function startLabel(a) { return a.format === 'room' ? 'Step up to the mic' : a.format === 'situation' ? 'Answer ' + esc(a.name) : 'Talk to ' + esc(a.name); }

// ---------- after-render hooks ----------
after.home = () => {
  const c = day().content;
  if ((!c || !c.stories || c.stories.filter(Boolean).length < 4) && !ui.err && !dailyLoading) actions.loadDaily();
  else if (c && c.stories && c.stories.filter(Boolean).length === 4) refillSpare();
  const el = document.getElementById('slides');
  if (el) {
    el.scrollLeft = (ui.slide || 0) * (el.clientWidth + 48);
    el.addEventListener('scroll', () => {
      const i = Math.round(el.scrollLeft / (el.clientWidth + 48));
      if (i !== (ui.slide || 0)) {
        ui.slide = i;
        el.parentElement.querySelectorAll('.dots i').forEach((d, j) => d.classList.toggle('on', j === i));
        const map = (el.parentElement.querySelector('.questrow').dataset.map || '').split(',');
        const st = day().content.stories[Number(map[i])];
        if (st) { const q = questLine(st); document.getElementById('qtitle').textContent = q.t; document.getElementById('qsub').textContent = q.sub; }
      }
    }, { passive: true });
  }
};
after.reply = () => { if ((ui.phase || 'load') === 'load') actions.loadReply(); };
after.feedback = () => { if (!run().feedback && (ui.phase || 'load') === 'load') actions.loadFeedback(); };

// ---------- actions ----------
const actions = {
  nav(ds) {
    const to = ds.to;
    if (to === 'retell') { const r = run().retell; return go('retell', { phase: r && r.text ? 'done' : 'ready', hideKeys: ui.hideKeys }); }
    if (to === 'reply') { const d = day(); return go('reply', { phase: run().reaction ? 'show' : 'load' }); }
    if (to === 'feedback') return go('feedback', { phase: run().feedback ? 'show' : 'load' });
    if (to === 'checkin') return go('checkin', { c: {} });
    if (to === 'onb1') return go('onb1', { picks: S.interests.slice() });
    go(to);
  },
  soon() { toast('Coming in the next stage.'); },
  say(ds) { say(ds.v); },

  // onboarding
  pick(ds) { const p = ui.picks || (ui.picks = []); const i = p.indexOf(ds.v); i >= 0 ? p.splice(i, 1) : p.push(ds.v); render(); },
  onbNext() { S.interests = ui.picks.slice(); save(); go('onb2'); },
  async saveKey() {
    const k = (document.getElementById('key').value || '').trim();
    if (!k) { ui.err = 'Paste your key first.'; return render(); }
    S.apiKey = k; save(); ui.busy = true; ui.err = ''; render();
    try { await gemini('Return {"ok":true}', { temperature: 0 }); ui.busy = false; go('home'); }
    catch (e) { ui.busy = false; ui.err = e.message; render(); }
  },
  editInterests() { go('onb1', { picks: S.interests.slice() }); },
  knowWord(ds) {
    const w = String(ds.v || '').toLowerCase(); if (!w) return;
    if (!S.known.includes(w)) { S.known.push(w); save(); toast("Got it. You won't be taught this one again."); }
    render();
  },

  // home
  async loadDaily() {
    if (dailyLoading) return;
    dailyLoading = true; ui.err = '';
    let err = '';
    try { await makeDay(today()); } catch (e) { err = e.message; }
    dailyLoading = false;
    if (ui.screen === 'home') { ui.err = err; render(); }
  },
  openStory(ds) {
    const d = day();
    const i = ds.i === 'current' ? Number((ds.map || '0').split(',')[ui.slide || 0] || 0) : Number(ds.i);
    if (d.storyIdx !== i) { d.storyIdx = i; save(); }
    go('read', { past: null });
  },
  openPast(ds) {
    if (ds.k === today() && !ds.x) return actions.openStory({ i: ds.i });
    go('read', { past: ds.k, pastIdx: ds.i, extra: !!ds.x, from: ds.from || 'home' });
  },
  openRef(ds) { const [k, x, i] = ds.id.split('|'); actions.openPast({ k, i, x: x === 'x' ? '1' : '', from: ds.from }); },

  // reading
  async word(ds) { const sel = window.getSelection && String(window.getSelection()); if (sel && sel.trim()) return; await lookUp(ds.v); },
  toggleSave() {
    const ref = currentRef(), id = refId(ref), st = storyAt(ref);
    const i = S.saved.findIndex((x) => x.id === id);
    if (i >= 0) { S.saved.splice(i, 1); toast('Removed from saved'); }
    else { S.saved.push({ id, title: st.title, topic: st.topic, at: today() }); toast('Saved. Find it in Stories → Saved'); }
    save(); render();
  },
  saveNote() {
    const text = selText.trim(); if (!text) return;
    const ref = currentRef(), st = storyAt(ref);
    S.notes.push({ text, title: st ? st.title : '', id: refId(ref), at: today() });
    save(); hideSelTool(); try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
    toast('Saved to Notebook → Notes');
  },
  saveWotd() {
    const w = (day().content || {}).wordOfDay; if (!w) return;
    const i = S.words.findIndex((x) => x.word.toLowerCase() === w.word.toLowerCase());
    if (i >= 0) { S.words.splice(i, 1); toast('Removed from Notebook'); }
    else { S.words.push({ word: w.word, say: w.say, pos: w.pos, meaning: w.meaning, example: w.example, instead: w.instead, added: today() }); toast('Saved to Notebook → Words'); }
    save(); render();
  },
  sayNote() { if (selText.trim()) say(selText.trim()); },
  delNote(ds) { S.notes.splice(Number(ds.i), 1); save(); render(); },
  tab(ds) { ui.tab = ds.v; render(); },
  async moreStories() {
    if (extraBusy) return; extraBusy = true; render();
    try { await makeExtra(); } catch (e) { toast(e.message); }
    extraBusy = false; if (ui.screen === 'stories') render();
  },
  async newWord() {
    const d = day(); if (!d.content || ui.wordBusy) return;
    ui.wordBusy = true; render();
    const L = LEVELS[S.level] || LEVELS[4];
    try {
      const w = await gemini(`Give ONE word or expression for a speaking-practice app. Level: ${L.words}. Never any of: ${avoidList().join(', ')}${d.content.wordOfDay ? ', ' + d.content.wordOfDay.word : ''}.
Return ONLY JSON {"word":"","say":"pronunciation respelling like STIK-ing point","pos":"part of speech","meaning":"plain meaning, max 14 words","example":"one natural example sentence","instead":"the plain everyday phrase a learner would say instead"}`, { thinking: 'low', temperature: 1 });
      if (w && w.word) { d.content.wordOfDay = w; S.usedWords.push(w.word.toLowerCase()); save(); }
    } catch (e) { toast(e.message); }
    ui.wordBusy = false; if (ui.screen === 'home') render();
  },
  keyword(ds) {
    const s = currentReadStory(); const w = s.words[Number(ds.n)];
    ui.sheet = Object.assign({}, w); render();
  },
  closeSheet() { ui.sheet = null; render(); },
  saveWord() {
    const w = ui.sheet; if (!w || !w.word) return;
    if (!S.words.some((x) => x.word.toLowerCase() === w.word.toLowerCase())) { S.words.push({ word: w.word, say: w.say, pos: w.pos, meaning: w.meaning, example: w.example, instead: w.instead, added: today() }); save(); toast('Saved to your words'); }
    render();
  },

  // retell
  toggleKeys() { ui.hideKeys = !(ui.hideKeys === true); render(); },
  startRec() {
    ui.err = '';
    recorder = makeRecorder((err) => { stopTick(); go('retell', { phase: 'ready', err: 'The microphone is blocked. Allow it for this site in the browser settings, then try again.' }); });
    try { recorder.start(); } catch (e) { return go('retell', { phase: 'ready', err: 'Could not start the microphone.' }); }
    ui.phase = 'rec'; render(); startTick();
  },
  async stopRec() {
    stopTick();
    const r = await recorder.stop();
    const d = day();
    run().retell = r; run().metrics = metrics(r); run().reaction = null; run().answer = null; run().feedback = null; run().redo = null;
    d.format = story().audience.format;
    delete pending[runKey(story()) + ':r']; delete pending[runKey(story()) + ':f'];
    save(); ui.phase = 'done'; render();
    if (r.text) ensureReaction().catch(() => {});
  },
  retryRec(ds) {
    const d = day();
    if (!ds.free) { if (run().retryUsed) return; run().retryUsed = true; save(); }
    go('retell', { phase: 'ready', hideKeys: ui.hideKeys });
  },

  // reply
  async loadReply() {
    const d = day();
    if (!run().retell || !run().retell.text) return go('retell', { phase: 'ready' });
    try { await ensureReaction(); if (ui.screen === 'reply') { ui.phase = 'show'; render(); } }
    catch (e) { if (ui.screen === 'reply') { ui.phase = 'err'; ui.err = e.message; render(); } }
  },
  async _reaction() {
    const d = day(), s = story(), a = s.audience;
    const who = a.format === 'room' ? `a crowd at ${a.desc || a.where} (${a.who}, mood: ${a.mood})` : `${a.name}, ${a.desc || ''} (where: ${a.where}, mood: ${a.mood}). Their opening line was: "${a.opener}"`;
    const prompt = `You are role-playing the audience in a speaking-practice app. Audience: ${who}. The speaker was asked: "${a.mission}". They retold a story titled "${s.title}".
What the speaker actually said (from speech recognition, may contain misheard words): """${run().retell.text}"""
React in character to what they actually said, not to the original story. Be warm but honest: if it was very short or confusing, react naturally to that. Keep it to one or two spoken sentences.
Return ONLY JSON: {"reaction":"...","questions":[${a.format === 'room' ? '{"from":"a first name","text":"a short audience question"},{"from":"another first name","text":"a different short question"}' : '{"text":"one natural follow-up question that invites a 20-second answer"}'}]}`;
    run().reaction = await gemini(prompt, { tier: 'lite', thinking: 'minimal' }); save();
  },
  answerQ(ds) {
    const q = run().reaction.questions[Number(ds.i)];
    ui.q = q.text || q; ui.phase = 'rec';
    recorder = makeRecorder(() => { stopTick(); toast('The microphone is blocked.'); ui.phase = 'show'; render(); });
    try { recorder.start(); } catch (e) { return toast('Could not start the microphone.'); }
    render(); startTick();
  },
  async stopAnswer() {
    stopTick();
    const r = await recorder.stop();
    const d = day(); run().answer = Object.assign({ question: ui.q }, r); run().feedback = null; delete pending[runKey(story()) + ':f']; save();
    ui.phase = 'show'; render();
    ensureFeedback().catch(() => {});
  },

  // feedback
  async loadFeedback() {
    const d = day();
    if (!run().retell || !run().retell.text) return go('retell', { phase: 'ready' });
    try { await ensureFeedback(); if (ui.screen === 'feedback') { ui.phase = 'show'; render(); } }
    catch (e) { if (ui.screen === 'feedback') { ui.phase = 'err'; ui.err = e.message; render(); } }
  },
  async _feedback() {
    const d = day(), s = story(), a = s.audience, m = run().metrics || {};
    const w = d.content.wordOfDay;
    const prompt = `You are an experienced, honest speaking coach. Give feedback on one short spoken retelling. Principles: be specific and quote the speaker's own words; never more than ONE fix; grammar fixes only for real, clear errors (max 2, skip if none); do not comment on accent; treat pauses as normal planning, not failure; no generic praise.
Context: the speaker read a story titled "${s.title}" and retold it to ${a.format === 'room' ? 'a room: ' + a.name : a.name} with this mission: "${a.mission}".
Transcript of the retelling (browser speech recognition; it may mishear words and usually drops fillers like "um", so don't blame the speaker for odd words that look misheard): """${run().retell.text}"""
${run().answer && run().answer.text ? `Then they were asked "${run().answer.question}" and answered: """${run().answer.text}"""` : ''}
Measured: ${m.secs}s speaking, ${m.wpm} words per minute, ${m.fillers} fillers detected, ${m.pauses} pauses over 3 seconds. The word of the day was "${w ? w.word : ''}".
Return ONLY JSON:
{"worked":"one specific thing that worked, max 18 words","didnt":"one specific thing that didn't work, max 16 words","fix":{"title":"the single highest-impact fix, max 6 words","why":"why it matters for the listener, max 25 words","said":"an exact short quote from the transcript where it showed up, max 14 words, or empty","try":"how they could have said that part instead, max 18 words"},"grammar":[{"said":"exact quote","better":"corrected version","why":"one short reason"}],"insights":[{"title":"max 7 words","text":"max 30 words, about HOW they spoke, using the measurements and the transcript"},{"title":"","text":""}],"usedWord":true}`;
    const fb = await gemini(prompt, { temperature: 0.5, thinking: 'low' });
    fb.fix = fb.fix || { title: 'Keep going', why: '', said: '', try: '' };
    run(s, d).feedback = fb;
    if (d.complete) S.sessions.push(Object.assign({ date: today(), format: a.format, level: S.level, bonus: true }, run(s, d).metrics || {}));
    if (!d.complete) {
      d.complete = true; d.doneIdx = d.storyIdx ?? 0;
      S.sessions.push(Object.assign({ date: today(), format: a.format, level: S.level }, run().metrics || {}));
      S.levelCount = (S.levelCount || 0) + 1; // counts once per day
      if (S.levelCount >= 7 && S.level < 4) { S.level++; S.levelCount = 0; setTimeout(() => toast('Level up: ' + LEVELS[S.level].name + '. Stories and words get harder from tomorrow.'), 600); }
    }
    save();
    refillSpare(); // make sure the next visit opens instantly
  },
  acc(ds) { const cur = ui.open === undefined ? 'grammar' : ui.open; ui.open = cur === ds.v ? null : ds.v; render(); },
  startRedo() {
    recorder = makeRecorder(() => { stopTick(); toast('The microphone is blocked.'); ui.phase = 'show'; render(); });
    try { recorder.start(); } catch (e) { return toast('Could not start the microphone.'); }
    ui.phase = 'redo'; render(); startTick();
  },
  async stopRedo() {
    stopTick();
    const r = await recorder.stop();
    const d = day();
    run().redo = { text: r.text || '(nothing heard)', comment: '' }; save();
    ui.phase = 'show'; render();
    if (!r.text) return;
    try {
      const out = await gemini(`A speaking coach asked a learner to redo one part. The fix was: "${run().feedback.fix.title}" (${run().feedback.fix.why}). Suggested: "${run().feedback.fix.try}". The learner now said: """${r.text}""". Return ONLY JSON {"comment":"one honest, specific, encouraging sentence, max 22 words, on whether this version is better and why"}`, { temperature: 0.4, tier: 'lite', thinking: 'minimal' });
      run().redo.comment = out.comment || ''; save(); if (ui.screen === 'feedback') render();
    } catch (e) { /* the redo text is still shown */ }
  },

  // mission + check-in
  acceptMission() { const d = day(); d.missionAccepted = true; save(); go('home'); },
  ci(ds) { ui.c = ui.c || {}; ui.c[ds.k] = ds.v; render(); },
  saveCheckin() { const y = S.days[dkey(addDays(new Date(), -1))]; if (y) { y.checkin = Object.assign({ at: today() }, ui.c); save(); } go('home'); },

  // settings
  saveSettings() {
    S.apiKey = document.getElementById('skey').value.trim();
    S.model = document.getElementById('smodel').value.trim();
    S.lang = document.getElementById('slang').value;
    const lv = Number(document.getElementById('slevel').value); if (lv !== S.level) { S.level = lv; S.levelCount = 0; }
    save(); toast('Saved. Level changes apply to new stories.');
  },
  newStories() {
    const d = day();
    if (d.complete && !confirm('You already finished today\'s quest. Replace today\'s stories anyway?')) return;
    delete d.content; delete d.storyIdx; ui.err = ''; save(); go('home');
  }
};

function currentRef() {
  if (ui.past) { const p = S.days[ui.past] || {}; return { k: ui.past, i: ui.pastIdx !== undefined && ui.pastIdx !== null ? Number(ui.pastIdx) : (p.doneIdx ?? p.storyIdx ?? 0), x: !!ui.extra }; }
  return { k: today(), i: day().storyIdx ?? 0, x: false };
}
function storyAt(ref) {
  const d = S.days[ref.k]; if (!d) return null;
  return ref.x ? (d.extra || [])[ref.i] : ((d.content || {}).stories || [])[ref.i];
}
const refId = (r) => r.k + '|' + (r.x ? 'x' : 'd') + '|' + r.i;
function currentReadStory() { return storyAt(currentRef()); }
function isSaved(ref) { return S.saved.some((x) => x.id === refId(ref)); }
async function lookUp(word) {
  const s = currentReadStory();
  const known = (s.words || []).find((w) => w.word.toLowerCase() === word.toLowerCase()) || S.words.find((w) => w.word.toLowerCase() === word.toLowerCase());
  if (known) { ui.sheet = Object.assign({}, known); return render(); }
  const sentence = (s.paragraphs || []).join(' ').split(/(?<=[.!?])\s+/).find((x) => new RegExp('\\b' + word.replace(/[^\w'’-]/g, '') + '\\b', 'i').test(x)) || '';
  ui.sheet = { word, loading: true }; render();
  try {
    const out = await gemini(`Explain the word "${word}" as it is used in this sentence: "${sentence}". Return ONLY JSON {"word":"${word}","say":"simple pronunciation respelling like ar-TIK-yuh-late","pos":"part of speech","meaning":"plain, short meaning in this context, max 14 words","example":"a different natural example sentence"}`, { temperature: 0.3, tier: 'lite', thinking: 'minimal' });
    if (ui.sheet && ui.sheet.word === word) { ui.sheet = Object.assign({ word }, out); render(); }
  } catch (e) { if (ui.sheet && ui.sheet.word === word) { ui.sheet = { word, err: e.message }; render(); } }
}

// ---------- background work: start AI calls early, share the result ----------
const pending = {};
function ensureReaction() {
  if (run().reaction) return Promise.resolve(run().reaction);
  const k = runKey(story()) + ':r';
  if (!pending[k]) pending[k] = actions._reaction().catch((e) => { delete pending[k]; throw e; });
  return pending[k];
}
function ensureFeedback() {
  if (run().feedback) return Promise.resolve(run().feedback);
  const k = runKey(story()) + ':f';
  if (!pending[k]) pending[k] = actions._feedback().catch((e) => { delete pending[k]; throw e; });
  return pending[k];
}

// ---------- floating toolbar for selected text ----------
let selText = '';
const selTool = document.createElement('div');
selTool.id = 'seltool'; selTool.setAttribute('role', 'toolbar'); selTool.setAttribute('aria-label', 'Selected text'); selTool.hidden = true;
selTool.innerHTML = `<button data-a="saveNote">${I.note('#F4F1EA')}Save to notes</button><button data-a="sayNote" class="plain">${I.speaker.replace('#F4F1EA', '#121212')}Read aloud</button>`;
document.body.appendChild(selTool);
selTool.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the selection while tapping the toolbar
selTool.addEventListener('mousedown', (e) => e.preventDefault());
function hideSelTool() { selTool.hidden = true; selText = ''; }
document.addEventListener('selectionchange', () => {
  if (ui.screen !== 'read') return hideSelTool();
  const sel = window.getSelection();
  const reading = document.querySelector('.reading');
  if (!sel || sel.isCollapsed || !reading || !reading.contains(sel.anchorNode) || String(sel).trim().length < 3) return hideSelTool();
  selText = String(sel).replace(/\s+/g, ' ');
  const r = sel.getRangeAt(0).getBoundingClientRect();
  selTool.hidden = false;
  const w = selTool.offsetWidth, h = selTool.offsetHeight;
  // on phones Chrome puts its own Copy/Share menu above the selection, so ours goes below
  const touch = window.matchMedia('(pointer: coarse)').matches;
  let top = touch ? r.bottom + 14 : r.top - h - 12;
  if (!touch && top < 70) top = r.bottom + 12;
  top = Math.min(top, window.innerHeight - h - 140);
  const left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12));
  selTool.style.top = top + 'px'; selTool.style.left = left + 'px';
});
window.addEventListener('scroll', () => { if (!selTool.hidden) document.dispatchEvent(new Event('selectionchange')); }, { passive: true });

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.a];
  if (fn) { e.preventDefault(); fn(el.dataset, e); }
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-a]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape' && ui.sheet) actions.closeSheet();
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  if (f.dataset.form === 'addInterest') {
    const v = (f.elements.v.value || '').trim().slice(0, 40);
    if (v) { ui.picks = ui.picks || []; if (!ui.picks.includes(v)) ui.picks.push(v); render(); }
  }
});

render();
