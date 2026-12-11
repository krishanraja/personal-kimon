// Keep an open app on the live version (Krish, 7 Dec 2026: "is there any way
// to force refresh on the users end?"). A phone often brings Beside back from
// memory without loading it again, so an open app can show an old version
// for days. This checks /api/version when the app comes back to the
// foreground and every few minutes while it is open. When a newer version is
// live it reloads, but only at a safe moment that safe() approves: nothing
// being typed, no form half-filled, no sheet open. Until then it waits.
// Anything saved and not yet sent is kept on the phone and survives a reload.
const EVERY = 5 * 60 * 1000;

async function live() {
  try {
    const r = await fetch('/api/version', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) });
    const d = await r.json();
    return d && d.ok && typeof d.version === 'string' ? d.version : null;
  } catch { return null; }
}

// Shared by both apps: nothing typed, no sheet or What's new open.
export function calm() {
  const f = document.activeElement;
  if (f && f.matches?.('input, textarea, select, [contenteditable]')) return false;
  if (document.querySelector('.sheet, .wn, [role="dialog"]:not([hidden])')) return false;
  return true;
}

let started = false;
export function keepFresh({ safe = calm } = {}) {
  if (started) return; started = true;
  let base = null, pending = false, waiting = 0;
  const tryReload = () => {
    if (!pending || document.visibilityState !== 'visible') return;
    if (!safe()) { clearTimeout(waiting); waiting = setTimeout(tryReload, 2000); return; }
    location.reload();
  };
  const check = async () => {
    const v = await live();
    if (!v || v === 'dev') return;
    if (!base) { base = v; return; }
    if (v !== base) { pending = true; tryReload(); }
  };
  check();
  setInterval(check, EVERY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (pending) tryReload(); else check(); } });
  addEventListener('pageshow', e => { if (e.persisted) check(); });
}
