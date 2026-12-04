// "Think it through": an on-demand write-up that connects the items in the
// picture (public/js/picture-model.js) and says what to ask next. It runs on
// Leffy's AI path (lib/ai.js) with his record and the same evidence corpus.
// Rules: no diagnosis, dose, medicine instruction, probability or
// reassurance. Triage stays deterministic: the picture's red-flag level comes
// back as it is, and the model can never lower it. Nothing is written to the
// sheet and nothing is sent to anyone.
import { requireAuth } from '../lib/auth.js';
import { readCanon } from '../lib/sheet.js';
import { complete } from '../lib/ai.js';
import { maxLevel } from '../public/js/triage.js';
import { liveNotes } from '../public/js/kimon-model.js';
import { picture, pictureText, wordingProblems } from '../public/js/picture-model.js';

export function thinkSystem(whose = 'family') {
  return `You are Leffy, the heart helper inside "Beside", a private family app for Kimon, who is 67 and lives in Melbourne. You are writing a short, calm read of his record for ${whose === 'kimon' ? 'Kimon himself (write to him as "you")' : 'his family (write about him as "he")'}.

You are given "the picture": items already worked out from his own record by plain arithmetic, each with its evidence and when it matters. Your job is to connect them, not to add more.

Rules, all strict:
- Connect the items: say which ones sit together and why that matters for the next conversation with his doctor. Use only facts in the picture and the record. Never invent a number.
- Say what to ask next, as one question in his own voice, and what is blocking it if the picture names a blocker.
- No diagnosis or condition names as conclusions. No doses. No medicine instructions of any kind (never take, stop, start, change, increase or lower anything).
- No probabilities or forecasts: never "likely", "probably", "chance", "risk", "odds" or "predict". A pace in the picture is "if this pace holds", never more.
- Never "because" or "due to": two things happening together are "after" or "around the same time", never cause and effect.
- No reassurance ("don't worry", "nothing to worry about", "normal", "fine").
- No em dashes.
- Calm, plain words, reading age 12. Short sentences.
- If an item is an emergency, the first paragraph says to call 000 now and nothing else matters until that is done.

Return ONLY a JSON object, no markdown fences:
{"paras": ["2 or 3 short paragraphs, each at most 45 words"], "ask": "One question to ask next, in his voice, at most 30 words", "urgency": "routine" | "soon" | "urgent" | "emergency"}`;
}

const str = (x, n) => String(x ?? '').replace(/—/g, ',').trim().slice(0, n);
export function cleanThink(a, floor = 'routine') {
  const paras = (Array.isArray(a?.paras) ? a.paras : []).map(p => str(p, 400)).filter(Boolean).slice(0, 3);
  const ask = str(a?.ask, 240);
  // Any rule broken: the paragraph is dropped, never shown.
  const ok = paras.filter(p => !wordingProblems(p).length);
  return { paras: ok, ask: ask && !wordingProblems(ask).length ? ask : '', urgency: maxLevel(['routine', 'soon', 'urgent', 'emergency'].includes(a?.urgency) ? a.urgency : 'routine', floor), dropped: paras.length - ok.length };
}

// Without the model: the picture's own top items, which already obey the rules.
export function fallbackThink(p) {
  return { paras: p.top.map(x => x.headline + (x.blocker ? ` Waiting on: ${x.blocker.replace(/^./, c => c.toLowerCase())}` : '')), ask: (p.items.find(x => x.kind === 'ask') || {}).question || '', urgency: p.urgency };
}

function extractJson(text) {
  const t = String(text || '');
  const s = t.indexOf('{'), e = t.lastIndexOf('}');
  if (s < 0 || e <= s) throw new Error('model did not return JSON');
  return JSON.parse(t.slice(s, e + 1));
}

export default async function handler(req, res) {
  const role = requireAuth(req, res);
  if (!role) return;
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  const whose = role === 'kimon' || req.body?.whose === 'kimon' ? 'kimon' : 'family';
  let canon;
  try { canon = await readCanon({ timeoutMs: 9000 }); canon.notes = liveNotes(canon.notes || []); }
  catch { return res.status(503).json({ ok: false, error: 'His record could not be loaded. Try again in a minute.' }); }
  const p = picture(canon, new Date(), { whose });
  if (!p.items.length) return res.status(200).json({ ok: true, paras: ['There is not enough in the record yet to connect anything. A week of readings is enough to start.'], ask: '', urgency: p.urgency, source: 'rules' });
  let out, source;
  try {
    const r = await complete({ req, system: thinkSystem(whose), user: `# The picture (worked out from his record)\n${pictureText(p)}\n\n# Red-flag level already set by the rules\n${p.urgency}`, web: false, effort: 'low', maxTokens: 1500 });
    out = cleanThink(extractJson(r.text), p.urgency);
    if (!out.paras.length) throw new Error('every paragraph broke a rule');
    source = 'ai';
  } catch (e) {
    out = fallbackThink(p);
    source = 'rules';
  }
  // The rules' level stands whatever the model said.
  out.urgency = maxLevel(out.urgency, p.urgency);
  return res.status(200).json({ ok: true, ...out, source, top: p.top.map(x => x.id) });
}
