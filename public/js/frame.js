// The family app's fixed frame (the approved shell, in index.html): every
// screen sets the bar's title, status chip and back button, and the one
// primary action, through here, so they never move between screens.
const $ = s => document.querySelector(s);
// el: the view's element; a view that is not showing leaves the frame alone.
export function setFrame({ title = '', chip = null, act = null, back = null, el = null } = {}) {
  const t = $('#shTitle'); if (!t) return;
  if (el && el.closest('.view')?.hidden) return;
  t.textContent = title;
  const c = $('#shChip');
  // The chip keeps its line when empty, so the title never moves.
  c.hidden = false; c.style.visibility = chip ? '' : 'hidden'; c.setAttribute('aria-hidden', chip ? 'false' : 'true'); c.textContent = chip?.text || ''; c.className = 'sh-chip' + (chip?.kind ? ' sh-' + chip.kind : '');
  const b = $('#shBack');
  b.hidden = !back; b.onclick = back || null;
  const a = $('#shAct');
  a.hidden = !act; a.textContent = act?.label || ''; a.onclick = act?.onClick || null; a.disabled = !!act?.disabled;
  $('#app')?.classList.toggle('sh-noact', !act);
  // A new screen starts on one page; a tile screen paginates after this.
  $('#app')?.classList.remove('sh-paged');
  const pg = $('#app .sh-pager'); if (pg) pg.innerHTML = '';
}
