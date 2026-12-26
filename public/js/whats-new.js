// "What's new": a one-time sheet the next time Kimon opens his app after a
// change he would notice. Each item has its own id. Once per person, not per
// phone (Krish, 8 Dec 2026): an item counts as seen the moment it shows, and
// the ids he has seen are kept in his record (Profile key SEEN_KEY), so a
// second phone, the home-screen app, a reload or closing the app mid-sheet
// never brings it back. Invisible fixes add nothing.
// Rule for every future change he would notice: add one item with a new id.
import { createLeffy } from './leffy.js';
import { fitScreen } from './fit.js';

export const WHATS_NEW = [
  { id: '2026-12-medchange', icon: 'pill', tone: 'tabl', title: 'Change a medicine in a few taps',
    line: 'Tap a medicine, tap what is different, Save. Your full list is kept each time, and you can see how you felt before and after.', action: 'meds' },
  { id: '2026-12-chat', icon: 'leffy', tone: 'fam', title: 'Leffy, quicker',
    line: 'Ask about your blood pressure, tablets or letter and the answer is there at once. Tell him how you feel and one tap adds it to your record.', action: 'leffy' },
  { id: '2026-12-plan', icon: 'doctor', tone: 'bp', title: 'Your plan, and one go each morning',
    line: 'Today shows your cholesterol goal and the next step. After a reading, your tablets and one question follow.' },
  { id: '2026-12-leffy-web', icon: 'leffy', tone: 'fam', title: 'Leffy looks things up for you',
    line: 'He searches the whole web for what is new, adds what else is worth knowing, and has a Full answer under each reply.', action: 'leffy' },
  { id: '2026-12-adddoc', icon: 'cam', tone: 'tabl', title: 'Add a letter or result',
    line: 'A photo, a screenshot or a PDF. Got it by email? Forward it from your own email. Show me has the address to copy.', action: 'adddoc' },
  { id: '2026-12-calm', icon: 'trend', tone: 'bp', title: 'A calmer Today, and your picture',
    line: 'Bigger numbers, nothing to scroll. Your picture puts your readings, tablets and how you feel together, and says what to ask next.', action: 'picture' },
  { id: '2026-12-letters', icon: 'doc', tone: 'bp', title: 'Your letters and results',
    line: 'Every letter and result in your record, with what Leffy read in it. Health, then Letters and results.', action: 'letters' },
  { id: '2026-12-month', icon: 'gauge', tone: 'bp', title: 'Your month, and your check-in',
    line: 'After each reading, see how your blood pressure has held this month. Once a week, Today brings back your check-in.' },
  { id: '2026-11-doctor', icon: 'doctor', tone: 'bp', title: 'For my doctor',
    line: 'Your numbers and the best questions to ask, on one page.', action: 'doctor' },
  { id: '2026-11-photo', icon: 'cam', tone: 'fam', title: 'Photos, explained',
    line: 'Leffy reads a photo of a result, says what it means, and saves it.', action: 'photo' },
  { id: '2026-11-email', icon: 'doc', tone: 'bp', title: 'Email your doctor\'s letters',
    line: 'Forward any doctor\'s email with a letter or result to the Beside email address Krish gave you. It appears here to check.' },
  { id: '2026-11-tablets', icon: 'pill', tone: 'tabl', title: 'Tablets, exactly',
    line: 'Today names exactly the tablets one tap ticks.' },
];

const KEY = 'kimon.me.seenNew';
// App bookkeeping, not part of his record: keys starting "app_" are left out
// of Leffy's context, the North Star count and "last added" (kimon-model.js).
export const SEEN_KEY = 'app_whats_new_seen';
let shownThisSession = false;

// The ids in his record: a space-separated list.
export const seenOnServer = value => String(value || '').split(/[\s,]+/).filter(Boolean);

function seen(storage) {
  try { return new Set(JSON.parse(storage.getItem(KEY) || '[]')); } catch { return new Set(); }
}
function markSeen(storage, ids) {
  try { storage.setItem(KEY, JSON.stringify([...new Set([...seen(storage), ...ids])])); } catch { /* blocked: once per session instead */ }
}

// What to show: items seen neither on this phone nor in his record, and only
// for someone who has used the app before (a first-time user needs no
// "what's new").
export function unseen(storage, { hasHistory = true, server = [] } = {}) {
  if (shownThisSession) return [];
  const s = new Set([...seen(storage), ...server]);
  const items = WHATS_NEW.filter(x => !s.has(x.id));
  if (items.length && !hasHistory) { markSeen(storage, items.map(x => x.id)); return []; }
  return items;
}

// What his record should hold once `shown` has been seen: every current item
// seen anywhere, in list order (retired ids drop out).
export function seenValue(storage, server = [], shown = []) {
  const s = new Set([...seen(storage), ...server, ...shown]);
  return WHATS_NEW.map(x => x.id).filter(id => s.has(id)).join(' ');
}

// What this phone has seen that his record does not hold yet (the phones he
// used before Dec 2026 kept it only on the phone): the list to save, or ''.
export function missingFromRecord(storage, server = []) {
  const have = new Set(server);
  const local = seen(storage);
  return WHATS_NEW.some(x => local.has(x.id) && !have.has(x.id)) ? seenValue(storage, server) : '';
}

// icon(id) returns the app's own SVG icon. onAction(action) runs "Show me".
// server: the ids his record holds. onShown(value) saves the new list there.
export function showWhatsNew({ storage, icon, onAction, hasHistory = true, server = [], onShown }) {
  const items = unseen(storage, { hasHistory, server });
  if (!items.length || document.querySelector('.wn')) return false;
  shownThisSession = true;
  // Seen the moment it shows, here and in his record.
  const value = seenValue(storage, server, items.map(x => x.id));
  markSeen(storage, items.map(x => x.id));
  try { onShown?.(value); } catch { /* the phone still remembers */ }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = document.createElement('div');
  root.className = 'wn';
  root.innerHTML = `<div class="wn-scrim" data-wn-close></div>
    <section class="wn-sheet" role="dialog" aria-modal="true" aria-labelledby="wn-title">
      <button class="wn-x" data-wn-close aria-label="Close">${icon('x')}</button>
      <div class="wn-leffy" aria-hidden="true"></div>
      <span class="wn-eyebrow">What's new</span>
      <h2 id="wn-title" tabindex="-1">${items.length === 1 ? 'One new thing' : `${items.length} new things`}</h2>
      <div class="wn-cards" data-deck>${items.map((x, i) => `<div class="wn-card" style="--i:${i}">
        <span class="j-ic ${esc(x.tone)}">${icon(x.icon)}</span>
        <span class="wn-tx"><b>${esc(x.title)}</b><small>${esc(x.line)}</small>${x.action ? `<button class="wn-go" data-wn-go="${esc(x.action)}">Show me</button>` : ''}</span>
      </div>`).join('')}</div>
      <button class="btn primary wn-ok" data-wn-close>Got it</button>
    </section>`;
  document.body.appendChild(root);
  const app = document.getElementById('me');
  app?.setAttribute('inert', '');
  const lf = createLeffy(root.querySelector('.wn-leffy'));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) { lf.set('happy'); setTimeout(() => lf.set('idle'), 1600); }
  requestAnimationFrame(() => { root.classList.add('in'); fitScreen(root.querySelector('.wn-sheet')); });
  root.querySelector('#wn-title').focus();

  const close = (after) => {
    markSeen(storage, items.map(x => x.id));
    document.removeEventListener('keydown', key, true);
    app?.removeAttribute('inert');
    root.classList.remove('in');
    setTimeout(() => root.remove(), reduce ? 0 : 220);
    after?.();
  };
  // Escape closes; Tab stays inside the sheet.
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button')];
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  };
  document.addEventListener('keydown', key, true);
  root.querySelectorAll('[data-wn-close]').forEach(b => b.addEventListener('click', () => close()));
  root.querySelectorAll('[data-wn-go]').forEach(b => b.addEventListener('click', () => close(() => onAction?.(b.dataset.wnGo))));
  return true;
}
