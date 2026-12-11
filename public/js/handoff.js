// A question Kimon chose in his own app (a letter's "Ask Leffy about this"),
// handed to the Leffy view through this tab's sessionStorage, read once and
// removed. Never from the address: a link must not be able to ask Leffy
// anything in his name. Pure functions over a Storage-like object; unit tested.
export const ASK_KEY = 'kimon.askLeffy';
const FRESH_MS = 5 * 60000;

export function handAsk(storage, text, now = Date.now()) {
  const q = String(text || '').trim().slice(0, 600);
  if (!q) return false;
  try { storage.setItem(ASK_KEY, JSON.stringify({ q, ts: now })); return true; } catch { return false; }
}

// The question, once; '' when there is none, it is older than five minutes,
// or it cannot be read. Always removed, so a reload never asks again.
export function takeAsk(storage, now = Date.now()) {
  let raw = null;
  try { raw = storage.getItem(ASK_KEY); storage.removeItem(ASK_KEY); } catch { return ''; }
  try {
    const p = JSON.parse(raw || 'null');
    if (!p || typeof p.q !== 'string' || !(now - Number(p.ts) >= 0 && now - Number(p.ts) <= FRESH_MS)) return '';
    return p.q.trim().slice(0, 600);
  } catch { return ''; }
}
