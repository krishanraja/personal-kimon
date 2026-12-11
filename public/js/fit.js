import { pagerHtml, wirePager } from './shell.js';
// No scroll, on any screen. Two tools, applied after every render:
// - A deck ([data-deck]) shows as many of its cards as fit, then Back and
//   Next with "3 to 5 of 12". Swipe and the arrow keys turn it too.
// - A box marked data-must-fit that overflows also counts as too tall.
// - On a short screen, parts marked data-shed="1", "2"... drop out, lowest
//   number first (the least important part carries 1), until it fits.
// Text never shrinks to fit. The chat thread is the only place that scrolls.
const over = el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
const items = deck => [...deck.children].filter(c => !c.classList.contains('deck-pager'));
const ARROW_L = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const ARROW_R = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

function pager(deck) {
  let p = deck.querySelector(':scope > .deck-pager');
  if (!p) {
    p = document.createElement('div');
    p.className = 'deck-pager';
    p.innerHTML = `<button type="button" class="deck-btn" data-deck-prev aria-label="Back">${ARROW_L}<span>Back</span></button><span class="deck-count" aria-live="polite"></span><button type="button" class="deck-btn" data-deck-next aria-label="Next"><span>Next</span>${ARROW_R}</button>`;
    deck.appendChild(p);
    p.querySelector('[data-deck-prev]').onclick = () => turn(deck, -1);
    p.querySelector('[data-deck-next]').onclick = () => turn(deck, 1);
  }
  return p;
}

// Show cards from `start` while they fit. Returns the index after the last shown.
function fill(deck, start, withPager) {
  const list = items(deck);
  list.forEach(c => { c.hidden = true; });
  const p = pager(deck);
  p.hidden = !withPager;
  let end = start;
  for (let i = start; i < list.length; i++) {
    list[i].hidden = false;
    if (over(deck) && i > start) { list[i].hidden = true; break; }
    end = i + 1;
  }
  return end;
}

// Inside the app shell a deck never draws its own pager: its pages go behind
// the shell's one segmented control under the title (SYSTEM.md rule 4).
function shellDeck(deck, pg) {
  const app = deck.closest('.sh-app');
  const list = items(deck);
  deck.querySelector(':scope > .deck-pager')?.remove();
  const st = deck.__sdeck ||= { page: 0 };
  app.classList.remove('sh-paged');
  list.forEach(c => { c.hidden = false; });
  let starts = [0];
  if (over(deck)) {
    app.classList.add('sh-paged');
    starts = [];
    for (let s = 0; s < list.length;) {
      starts.push(s);
      list.forEach(c => { c.hidden = true; });
      let e = s;
      for (let i = s; i < list.length; i++) { list[i].hidden = false; if (over(deck) && i > s) { list[i].hidden = true; break; } e = i + 1; }
      s = e > s ? e : s + 1;
    }
  }
  const n = starts.length, p = Math.min(st.page, n - 1);
  st.page = p; st.n = n;
  const from = starts[p], to = p + 1 < n ? starts[p + 1] : list.length;
  list.forEach((c, i) => { c.hidden = i < from || i >= to; });
  deck.dataset.pages = n > 1 ? 'many' : '1';
  pg.innerHTML = pagerHtml(n, p);
  if (n < 2) app.classList.remove('sh-paged');
  wirePager(pg, i => { st.page = i; shellDeck(deck, pg); });
}
const shellPagerFor = deck => {
  const app = deck.closest?.('.sh-app'); if (!app) return null;
  // Only the screen's first deck pages; the shell has one paging control.
  const first = [...app.querySelectorAll('[data-deck]')].find(d => !d.closest('[hidden]'));
  return first === deck ? app.querySelector('.sh-pager') : null;
};

export function layoutDeck(deck) {
  const pg = shellPagerFor(deck);
  if (pg) return shellDeck(deck, pg);
  const list = items(deck);
  const st = deck.__deck ||= { starts: [0] };
  if (st.n !== list.length) { st.starts = [0]; st.n = list.length; }
  let start = st.starts[st.starts.length - 1];
  if (start >= list.length) { st.starts = [0]; start = 0; }
  // Everything fits on one page: no pager at all.
  if (start === 0 && fill(deck, 0, false) === list.length) { deck.dataset.pages = '1'; return; }
  const end = fill(deck, start, true);
  st.end = end;
  const p = pager(deck);
  p.querySelector('.deck-count').textContent = end - start > 1 ? `${start + 1} to ${end} of ${list.length}` : `${start + 1} of ${list.length}`;
  p.querySelector('[data-deck-prev]').disabled = start === 0;
  p.querySelector('[data-deck-next]').disabled = end >= list.length;
  deck.dataset.pages = 'many';
}

function turn(deck, dir) {
  if (deck.__sdeck) { const s = deck.__sdeck; s.page = Math.max(0, Math.min(s.n - 1, s.page + dir)); return layoutDeck(deck); }
  const st = deck.__deck; if (!st) return;
  if (dir > 0 && st.end < items(deck).length) st.starts.push(st.end);
  if (dir < 0 && st.starts.length > 1) st.starts.pop();
  layoutDeck(deck);
}

// Fit one screen: decks first, then shed the least important parts.
export function fitScreen(scope) {
  if (!scope || !scope.isConnected) return;
  scope.querySelectorAll('[data-shed]').forEach(el => { el.hidden = false; });
  const decks = () => [...scope.querySelectorAll('[data-deck]')].filter(d => !d.closest('[hidden]'));
  decks().forEach(layoutDeck);
  // A deck that cannot show even one card with its pager also counts as too tall.
  const tight = () => over(scope) || decks().some(d => over(d)) || [...scope.querySelectorAll('[data-must-fit]')].some(el => !el.closest('[hidden]') && over(el));
  const order = [...scope.querySelectorAll('[data-shed]')].sort((a, b) => +a.dataset.shed - +b.dataset.shed);
  for (const el of order) {
    if (!tight()) break;
    el.hidden = true;
    decks().forEach(layoutDeck);
  }
}

// Swipe and arrow keys turn the first deck that has more than one page.
let wired = false;
export function wireDecks(root = document) {
  if (wired) return; wired = true;
  const target = () => [...root.querySelectorAll('[data-deck][data-pages="many"]')].find(d => d.offsetParent !== null);
  addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea, [contenteditable]')) return;
    const d = target(); if (!d) return;
    if (e.key === 'ArrowRight') turn(d, 1); else if (e.key === 'ArrowLeft') turn(d, -1);
  });
  let x0 = null, y0 = null, deck = null;
  addEventListener('pointerdown', e => { deck = e.target.closest?.('[data-deck][data-pages="many"]'); x0 = e.clientX; y0 = e.clientY; }, { passive: true });
  addEventListener('pointerup', e => {
    if (!deck || x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(deck, dx < 0 ? 1 : -1);
    deck = null; x0 = null;
  }, { passive: true });
}

// Refit a scope whenever it changes size or content.
export function keepFitted(scope) {
  let raf = 0;
  const go = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fitScreen(scope)); };
  new ResizeObserver(go).observe(scope);
  new MutationObserver(muts => { if (muts.some(m => ![...m.addedNodes, ...m.removedNodes].every(n => n.classList?.contains('deck-pager')) && m.type === 'childList')) go(); })
    .observe(scope, { childList: true, subtree: true });
  go();
  return go;
}
