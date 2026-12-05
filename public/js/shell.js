// The approved app shell (docs/design/2026-12-05-app-shell, approved by Krish
// on 5 Dec 2026). Both apps render every screen through it: a fixed top bar
// (title, date, status chip), navigation for the size (bottom bar, rail or
// sidebar), one primary action in one fixed place, and tiles in the content
// area. Tiles that do not fit go to later pages behind a segmented control.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

export const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  health: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  meds: '<rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="m9.6 8.6 4.8 6.8"/>',
  leffy: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  record: '<path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  monitor: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
};
const HEART = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M12 20.5s-8-4.9-8-11.1A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.8c0 6.2-8 11.1-8 11.1z"/></svg>';
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ''}</svg>`;

// One tile. tone: sky | mint | lemon | coral | watch. hero: the screen's lead tile.
export function tile({ tone = 'sky', label = '', when = '', fig = '', quote = false, viz = '', sub = '', extra = '', action = null, hero = false, wide = false, tap = null, id = '' } = {}) {
  const tag = tap ? 'button' : 'article';
  return `<${tag} class="sh-tile sh-${tone}${hero ? ' sh-hero' : ''}${wide ? ' sh-wide' : ''}${tap ? ' sh-tap' : ''}"${wide || action ? ' data-wide="1"' : ''}${tap ? ` type="button" ${tap}` : ''}${id ? ` data-tile="${esc(id)}"` : ''}>
    <span class="sh-lab">${esc(label)}${when ? `<span class="sh-when">${esc(when)}</span>` : ''}</span>
    <span class="sh-mid"><span class="sh-fig${quote ? ' sh-q' : ''}">${esc(fig)}</span>${viz ? `<span class="sh-viz">${viz}</span>` : ''}</span>
    ${sub ? `<span class="sh-sub">${esc(sub)}</span>` : ''}${extra ? `<span class="sh-extra">${esc(extra)}</span>` : ''}
    ${action ? `<span class="sh-more"><button type="button" class="sh-sbtn" ${action.attrs || ''}>${esc(action.label)}</button></span>` : ''}
  </${tag}>`;
}

// The whole screen. body: tiles (hero first) or, with free: true, any content.
export function shell(root, { app = 'me', title, date = '', chip = null, nav, act = null, actHtml = '', back = null, body, free = false, who = '' }) {
  document.body.classList.add('sh');
  document.body.classList.toggle('k', app === 'me');
  const d = date || new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Australia/Melbourne' });
  const short = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Melbourne' });
  root.innerHTML = `<div class="sh-app">
    <header class="sh-bar">${back ? '<button type="button" class="sh-back" data-back aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' : ''}<div class="sh-head"><h1 class="sh-title">${esc(title)}</h1><span class="sh-date"><span class="sh-dl-long">${esc(d)}</span><span class="sh-dl-short">${esc(date || short)}</span></span></div>
      <span class="sh-chip${chip?.kind ? ' sh-' + chip.kind : ''}"${chip ? '' : ' hidden'}>${esc(chip?.text || '')}</span>
      <div class="sh-pager" role="tablist" aria-label="Pages"></div></header>
    <main class="sh-content${free ? ' sh-free' : ''}">${body}</main>
    ${act ? `<button type="button" class="sh-act" ${act.attrs || ''}>${esc(act.label)}</button>` : actHtml ? `<div class="sh-actrow">${actHtml}</div>` : ''}
    <nav class="sh-dock" aria-label="Sections"><span class="sh-brand">${HEART}Beside</span>
      ${nav.map(n => `<button type="button" class="sh-dk" data-nav="${esc(n.id)}"${n.current ? ' aria-current="page"' : ''}><span class="sh-ic">${icon(n.icon)}</span><span>${esc(n.label)}</span></button>`).join('')}
      <span class="sh-who">${esc(who)}</span></nav>
  </div>`;
  root.querySelector('.sh-app').classList.toggle('sh-noact', !act && !actHtml);
  if (back) root.querySelector('[data-back]').onclick = back;
  if (!free) requestAnimationFrame(() => paginate(root));
  return root.querySelector('.sh-app');
}

// Hero always shows. Grid tiles fill page 1 while they fit whole; the rest
// go to page 2, 3... A lone tile in its row spans both columns on phones.
export function paginate(root, page = 0, content = null) {
  const app = root.closest?.('.sh-app') || root.querySelector('.sh-app'); if (!app) return;
  content = content || app.querySelector('.sh-content');
  if (!content.getClientRects().length) return; // a view that is not showing
  const tiles = [...content.querySelectorAll('.sh-grid > .sh-tile')];
  const pager = app.querySelector('.sh-pager');
  // Action tiles span both columns before anything is measured.
  tiles.forEach(t => { t.removeAttribute('data-off'); t.classList.toggle('sh-wide', t.dataset.wide === '1'); });
  app.classList.remove('sh-paged');
  const over = () => content.scrollHeight > content.clientHeight + 1;
  const hero = content.querySelector(':scope > .sh-hero');
  if (hero) hero.removeAttribute('data-off');
  let pages = [[]];
  if (over()) {
    app.classList.add('sh-paged');
    tiles.forEach(t => t.setAttribute('data-off', ''));
    let cur = 0;
    for (const t of tiles) {
      t.removeAttribute('data-off');
      if (over()) {
        // Too tall beside the hero even on its own: the hero keeps page 1,
        // and from page 2 on the tiles get the whole area.
        pages[cur].forEach(x => x.setAttribute('data-off', ''));
        if (cur === 0 && hero) hero.setAttribute('data-off', '');
        if (pages[cur].length || cur === 0) { cur++; pages[cur] = []; }
      }
      pages[cur].push(t);
    }
  } else pages[0] = tiles;
  const n = pages.length, p = Math.min(page, n - 1);
  tiles.forEach(t => t.setAttribute('data-off', ''));
  pages[p].forEach(t => t.removeAttribute('data-off'));
  if (hero) hero.toggleAttribute('data-off', p > 0 && pages[0].length === 0);
  pager.innerHTML = pagerHtml(n, p);
  wirePager(pager, i => paginate(root, i, content));
  app.dataset.page = String(p);
}

let ro = null;
export function keepPaged(root) {
  if (ro) return;
  ro = new ResizeObserver(() => { const a = root.querySelector('.sh-app:not(.sh-free-app)'); if (a && !a.querySelector('.sh-free')) paginate(root, +(a.dataset.page || 0)); });
  ro.observe(root);
}

// The one pager's buttons. Up to five pages show as numbers; more show a
// window of three around the current page between Back and Next arrows, so
// the control keeps one size and place. Each button carries data-pg.
export function pagerHtml(n, p, label = 'Page') {
  if (n < 2) return '';
  const num = i => `<button type="button" role="tab" data-pg="${i}" aria-selected="${i === p}" class="${i === p ? 'sh-on' : ''}" aria-label="${label} ${i + 1} of ${n}">${i + 1}</button>`;
  if (n <= 5) return [...Array(n)].map((_, i) => num(i)).join('');
  const from = Math.max(0, Math.min(n - 3, p - 1));
  const arrow = (d, path, name) => `<button type="button" data-pg="${p + d}" aria-label="${name}" ${p + d < 0 || p + d >= n ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;
  return arrow(-1, 'M15 5l-7 7 7 7', `Previous ${label.toLowerCase()}`) + [from, from + 1, from + 2].map(num).join('') + arrow(1, 'M9 5l7 7-7 7', `Next ${label.toLowerCase()}`);
}
export function wirePager(pg, go) { pg.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { if (!b.disabled) go(+b.dataset.pg); }); }
