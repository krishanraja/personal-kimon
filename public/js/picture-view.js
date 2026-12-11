// How the picture shows: the top one to three items as calm cards, and the
// on-demand "Think it through" write-up. Shared by the family app and /me.
import { spark, bars, ring } from './viz.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WHEN = { now: 'Now', 'this week': 'This week', 'next appointment': 'For the next visit' };

function visual(x) {
  const v = x.visual || {};
  if (v.type === 'spark') return spark(v.values, { target: v.target });
  if (v.type === 'bars') return bars(v.before, v.after, v.of);
  if (v.type === 'pair') return bars(v.a, v.b, Math.max(v.a, v.b));
  if (v.type === 'count') return ring(Math.min(1, (v.n || 0) / 4));
  return '';
}

// One item as a card. Red only for an emergency; an urgent log reads "Watching".
export function pictureCard(x, { big = false, pager = null, action = '' } = {}) {
  const tone = x.kind === 'emergency' ? 'em' : x.kind === 'watching' ? 'watch' : '';
  return `<article class="pic ${tone}${big ? ' big' : ''}" data-pic="${esc(x.id)}">
    <div class="pic-top">${pager ? `<span class="pic-pager"><button type="button" class="pic-arrow" data-pic-prev aria-label="Previous">‹</button><span class="pic-count">${pager.i + 1} of ${pager.n}</span><button type="button" class="pic-arrow" data-pic-next aria-label="Next">›</button></span>` : ''}<span class="pic-when">${esc(x.kind === 'emergency' ? 'Emergency' : x.kind === 'watching' ? 'Watching' : WHEN[x.horizon] || x.horizon)}</span><span class="pic-on">${esc(x.bearsOn)}</span></div>
    <div class="pic-body"><p class="pic-h">${esc(x.headline)}</p>${x.kind !== 'emergency' && x.kind !== 'watching' && !big ? `<span class="pic-vz">${visual(x)}</span>` : ''}</div>
    ${x.blocker ? `<p class="pic-block">Waiting on: ${esc(x.blocker.replace(/\.$/, '').replace(/^./, c => c.toLowerCase()))}</p>` : ''}
    ${action ? `<span class="sh-more">${action}</span>` : ''}
  </article>`;
}

// The write-up, from /api/think. Plain paragraphs; nothing else.
export function thinkSheetHtml(state) {
  const done = '<button class="btn primary think-done" data-close>Done</button>';
  if (state.loading) return `<p class="kicker">Think it through</p><p class="think-wait">Reading the picture as a whole</p>${done}`;
  if (state.error) return `<p class="kicker">Think it through</p><p>${esc(state.error)}</p>${done}`;
  return `<p class="kicker">Think it through</p>
    <div class="think" data-deck>${state.paras.map(p => `<p class="think-p">${esc(p)}</p>`).join('')}</div>
    ${state.ask ? `<div class="think-ask"><span class="pic-when">Ask next</span><p>${esc(state.ask)}</p></div>` : ''}
    <p class="meta think-meta" data-shed="1">Written from the record and the picture. Not medical advice.</p>${done}`;
}

export async function fetchThink({ whose = 'family', by = '' } = {}) {
  const r = await fetch('/api/think', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ whose, by }), signal: AbortSignal.timeout(60000) });
  const d = await r.json().catch(() => ({ ok: false }));
  if (!r.ok || !d.ok) throw new Error(d.error || 'The write-up did not come through. Try again in a minute.');
  return d;
}
