// The loading screen (Krish, 8 Dec 2026: "a proper loading splash screen
// until the entirety of the data is loaded and the What's New pop up comes
// up"). It is in each page's HTML, so it shows from the first paint, and it
// stays until the record has come from the server. With a copy on the phone
// it waits at most WAIT_WITH_COPY, then the copy shows with its "saved copy"
// line while the load carries on.
//
// A page this tab loaded fresh in the last WARM_MS is "warm": a one-line
// script in the page's <head> hides the splash before the first paint, so
// moving between Kimon's app and his Ask Leffy (two pages) never flashes it.
// That script and this file use the same key: 'beside.fresh.' + page.

export const WARM_MS = 5 * 60000;
export const WAIT_WITH_COPY = 8000;
const SLOW_MS = 4000;
const GIVE_UP_MS = 25000;

const el = () => document.getElementById('splash');
export const warm = () => document.documentElement.classList.contains('warm');

let slowTimer, giveUp, hiding = null;

// The record came from the server: the next page in this tab can open warm.
export function markFresh(page) {
  try { sessionStorage.setItem('beside.fresh.' + page, String(Date.now())); } catch { /* storage blocked: the splash shows each time */ }
}

// Show it (again, after the login card) and start the clock: after SLOW_MS
// a calmer line, and never stuck for more than GIVE_UP_MS.
export function startSplash() {
  const s = el();
  if (!s) return;
  if (warm()) { finish(s); return; }
  if (s.hidden) {
    s.hidden = false; s.classList.remove('out', 'slow'); s.setAttribute('role', 'status'); hiding = null;
    document.querySelectorAll('[data-splash-cover]').forEach(e => e.setAttribute('inert', ''));
  }
  clearTimeout(slowTimer); clearTimeout(giveUp);
  slowTimer = setTimeout(() => s.classList.add('slow'), SLOW_MS);
  giveUp = setTimeout(hideSplash, GIVE_UP_MS);
}

// Resolves when the splash has gone, so What's new comes up after it.
export function hideSplash() {
  const s = el();
  if (!s || s.hidden) return Promise.resolve();
  if (hiding) return hiding;
  clearTimeout(slowTimer); clearTimeout(giveUp);
  const quick = warm() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  s.classList.add('out');
  release();
  hiding = new Promise(r => setTimeout(() => { finish(s); r(); }, quick ? 0 : 260));
  return hiding;
}

// The record, or the copy on the phone after `ms`: whichever comes first.
// True when the load finished in time.
export function within(promise, ms) {
  return Promise.race([Promise.resolve(promise).then(() => true, () => true), new Promise(r => setTimeout(() => r(false), ms))]);
}

function release() { document.querySelectorAll('[data-splash-cover]').forEach(e => e.removeAttribute('inert')); }
function finish(s) {
  clearTimeout(slowTimer); clearTimeout(giveUp);
  release();
  s.hidden = true;
  s.removeAttribute('role');
}
