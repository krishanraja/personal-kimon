// Kimon's own app. Three tabs: Today (his journal page and week), Health (his
// readings over time) and Medicines (the one list, easy to correct).
// Each screen asks one
// thing of him: one primary button, just above the tabs.
import { canRecord, startRecording, transcribeBlob, fmtTime } from './recorder.js';
import { pickPhoto, shrink, readPdf, isPdf } from './photo.js';
import { keepFresh, calm } from './fresh.js';
import { fmtDate, bpSeries, bpInsight, daysUntil, monthLine, changeWords, changeWord } from './metrics.js';
import { triage } from './triage.js';
import { removalNote, liveNotes, REMOVABLE, loadFailure, staleCopy, APP_TAGS } from './kimon-model.js';
import { documents, newDocument, docAsk, docShareText, sentences } from './record-model.js';
import { handAsk } from './handoff.js';
import { SYMPTOMS, WHEN, SEVERITY, FEELINGS, BODY_CHECK, TAGS, symptomLevel, checkLevel, noteText, melbDay, pendingNudge, tabletDays } from './kimon-model.js';
import { currentMeds, dailyMeds, medLine, medState, medChangeNote, needsCheck, CONFIRM_TAG, MED_CHECK_TAG } from './meds-model.js';
import { applyMed, medWords } from './med-log.js';
import { medFeel, feelLine, feelStrip, medStamp, TREND_WORDS, CAVEAT } from './med-feel.js';
import { createOutbox, newOpId } from './outbox.js';
import { todaysQuestion, todaysSlot, quickNote } from './quick-checks.js';
import { doctorSummary, nextQuestions, doctorText, apptLine, ASKED_TAG, RESULT_TAG } from './for-doctor.js';
import { showWhatsNew, SEEN_KEY, seenOnServer, missingFromRecord } from './whats-new.js';
import { startSplash, hideSplash, within, markFresh, warm, WAIT_WITH_COPY } from './splash.js';
import { leffySvg } from './leffy.js';
import { pendingDocs, INBOX_DONE } from './inbox-model.js';
import { MED_CATALOG, MED_WHEN, NOT_SURE, strengthsOf, inCatalog } from './med-catalog.js';
import { picture } from './picture-model.js';
import { pictureCard, fetchThink } from './picture-view.js';
import { myPlan } from './plan-model.js';
import { dailyLine } from './daily-line.js';
import { spark, ring } from './viz.js';
import { fitScreen, wireDecks } from './fit.js';
import { shell, tile, pagerHtml, wirePager, paginate } from './shell.js';
import { wells, pairWells, inkSpark } from './viz.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#me');
const TZ = 'Australia/Melbourne';

/* ---------- storage ---------- */
let storageOk = true;
const ls = (() => { try { localStorage.setItem('kimon.me.t', '1'); return localStorage; } catch { storageOk = false; const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; } })();
const store = {
  get(k, d) { try { const v = ls.getItem('kimon.me.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { ls.setItem('kimon.me.' + k, JSON.stringify(v)); } catch { /* full or blocked */ } },
};
const outbox = createOutbox({ storage: ls });
let canon = store.get('canon', null);
let loadedAt = store.get('loadedAt', '');
let fresh = false; // true once the server answered this session
// 'fresh' = loaded from the server now; 'copy' = an older copy on this phone;
// 'none' = nothing loaded. Never show an empty record as if it were the truth.
const recordState = () => (fresh ? 'fresh' : loadedAt ? 'copy' : 'none');
// Old queue items (before opIds): move them into the outbox once.
for (const it of store.get('queue', [])) outbox.pending().some(x => x.payload === it.payload) || ls.setItem('kimon.me.outbox', JSON.stringify([...outbox.pending(), { ...it, opId: newOpId(), ts: new Date().toISOString() }]));
store.set('queue', []);

/* ---------- data ---------- */
// Returns '' when the record loaded, else the kind of error (no text).
async function load() {
  try {
    const r = await fetch('/api/canon', { credentials: 'same-origin', signal: AbortSignal.timeout(15000) });
    if (r.status === 401) { toLogin(); return 'auth'; }
    if (!r.ok) return `http-${r.status}`;
    let server;
    try { server = await r.json(); } catch { return 'bad-reply'; }
    // Keep anything still waiting on this phone visible until the server has it.
    const waiting = outbox.pending();
    const ids = new Set((server.testResults || []).map(x => x.id).filter(Boolean));
    for (const w of waiting) {
      if (w.action === 'reading' && !ids.has(w.payload.id)) (server.testResults ||= []).push(localReading(w.payload));
      if (w.action === 'note') (server.notes ||= []).push({ tsUTC: w.ts, by: 'Kimon', tag: w.payload.tag, text: w.payload.text, local: true });
      if (w.action === 'medication') medLocal(server, w.payload, w.ts);
    }
    canon = server; fresh = true; loadedAt = new Date().toISOString();
    store.set('canon', canon); store.set('loadedAt', loadedAt);
    return '';
  } catch (e) {
    // Offline or too slow: keep the copy on this phone.
    return navigator.onLine === false ? 'offline' : e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network';
  }
}
// The copy on this phone is more than a day old and the server has not
// answered: Today and Health say so in one line, and a tap asks again.
const isStale = () => staleCopy({ fresh, loadedAt });
let retrying = false;
async function retryLoad() {
  if (retrying) return;
  retrying = true;
  const b = $('[data-stale]');
  if (b) { b.disabled = true; b.querySelector('span').textContent = 'Updating…'; }
  await flush();
  const kind = await load();
  retrying = false;
  if (fresh) { current(); return toast('Up to date.'); }
  if (kind === 'auth') return;
  // Still failing after he asked: one note with the kind of error only, once
  // per failure, so the next check-up has evidence.
  const f = loadFailure(store.get('loadFailNoted', ''), loadedAt, kind);
  if (f.note) { store.set('loadFailNoted', f.key); send('note', f.note); }
  current();
  toast("Still can't reach your record. Anything you add is kept on this phone.", 5000);
}
function toLogin() { location.replace('/'); }
// The single way anything is saved. Returns 'saved' | 'queued' | 'auth' | 'rejected' | 'unsafe'.
async function send(action, payload, opId) {
  const r = await outbox.send(action, payload, opId);
  if (r.status === 'auth') setTimeout(toLogin, 1800);
  return r.status;
}
async function flush() {
  const r = await outbox.flush();
  if (r.auth) toLogin();
  return r;
}
addEventListener('online', async () => { await flush(); await load(); rerender(); });
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && outbox.count()) { await flush(); rerender(); } });

function localReading(p) {
  return { date: melbDay(p.measuredAt), test: 'Blood pressure', result: p.retract ? 'retracted' : `${p.sys}/${p.dia} mmHg`, lab: '', notes: p.supersedes ? 'Corrected' : 'Typed in on the phone', source: 'Kimon', measuredAt: p.measuredAt, id: p.id, supersedes: p.supersedes || '', local: true };
}
// A medicine change shows on this phone at once, exactly as the server will
// write it: the new list, and the note of what changed. The server's copy
// replaces both on the next load.
function medLocal(c, p, ts = new Date().toISOString()) {
  const n = medChangeNote(c, p, new Date(ts));
  c.medications = applyMed(c.medications || [], p, melbDay(ts));
  const row = n && { ...n, tsUTC: ts, by: 'Kimon', local: true };
  if (row) (c.notes ||= []).push(row);
  return row;
}
let lastNote = null; // the entry just saved, so a mistake can be removed straight away
function addNoteLocal(tag, text) {
  const n = { tsUTC: new Date().toISOString(), by: 'Kimon', tag, text, local: true };
  ((canon ||= {}).notes ||= []).push(n); store.set('canon', canon);
  lastNote = n;
}
async function note(tag, summary, data) {
  // Symptom logs and body checks carry an id, so a mistake can be removed later.
  // How he feels is saved with what he takes that day and his last change.
  const felt = [TAGS.symptom, TAGS.check, TAGS.feeling].includes(tag) ? { ...data, meds: medStamp(canon || {}) } : data;
  const d = felt && REMOVABLE.includes(tag) ? { ...felt, nid: newOpId() } : felt;
  const text = d ? noteText(summary, d) : summary;
  addNoteLocal(tag, text);
  return send('note', { text, tag });
}
// Remove an entry saved by mistake: a "removed" marker; the sheet keeps both.
async function removeNote(n) {
  const r = removalNote(n);
  canon.notes = liveNotes([...(canon.notes || []), { ...r, tsUTC: new Date().toISOString(), by: 'Kimon' }]);
  store.set('canon', canon);
  return send('note', r);
}
// Status of a reading by id: saved on the server, or still on this phone.
const waitingIds = () => new Set(outbox.pending().filter(x => x.action === 'reading').map(x => x.payload.id));
const statusOf = r => (waitingIds().has(r.id) ? 'wait' : 'ok');

/* ---------- formatting ---------- */
const timeOf = ts => new Date(ts).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).replace(' ', ' ').toLowerCase();
const dayName = ts => new Date(ts).toLocaleDateString('en-AU', { weekday: 'short', timeZone: TZ });
const today = () => melbDay(new Date());
function whenLabel(ts) {
  const d = melbDay(ts), t = today();
  const y = melbDay(new Date(Date.now() - 86400000));
  return d === t ? `Today ${timeOf(ts)}` : d === y ? `Yesterday ${timeOf(ts)}` : `${dayName(ts)} ${fmtDate(d)}, ${timeOf(ts)}`;
}

/* ---------- icons: 24px stroke, like the family app's tabs ---------- */
const P = {
  journal: '<path d="M6 3.5h11a2 2 0 0 1 2 2v15H7.5A2.5 2.5 0 0 1 5 18V4.5a1 1 0 0 1 1-1z"/><path d="M5 18a2.5 2.5 0 0 1 2.5-2.5H19"/><path d="M9 7.5h6M9 11h4"/>',
  trend: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  pill: '<path d="M10.6 20.1a4.9 4.9 0 0 1-6.9-6.9l9.5-9.5a4.9 4.9 0 0 1 6.9 6.9z"/><path d="M8.4 8.4l7.2 7.2"/>',
  unwell: '<path d="M12 20s-7-4.3-7-9.4C5 7.9 7 6 9.3 6c1.1 0 2.1.5 2.7 1.3C12.6 6.5 13.6 6 14.7 6 17 6 19 7.9 19 10.6 19 15.7 12 20 12 20z"/><path d="M12 9.5v5M9.5 12h5"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l3.6-4.2"/><circle cx="12" cy="16" r="1.2"/><path d="M4 19.5h16"/>',
  chat: '<path d="M20 12.5a7.5 7.5 0 0 1-11.1 6.6L4 20l1-4.4A7.5 7.5 0 1 1 20 12.5z"/><path d="M9 11.5h.01M12.5 11.5h.01M16 11.5h.01"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/><path d="M5 20h14"/>',
  chev: '<path d="M9 5l7 7-7 7"/>', back: '<path d="M15 5l-7 7 7 7"/>',
  del: '<path d="M9 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5-6z"/><path d="M12 10l4 4M16 10l-4 4"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  stop: '<path d="M10.6 20.1a4.9 4.9 0 0 1-6.9-6.9l9.5-9.5a4.9 4.9 0 0 1 6.9 6.9z"/><path d="M3 3l18 18"/>',
  q: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4.9c0 1.6-2.2 2-2.2 3.4"/><path d="M12 16.8h.01"/>',
  cam: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.4-2h5.8l1.4 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="13" r="3.6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  record: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  body: '<circle cx="12" cy="5" r="2"/><path d="M12 7v7M8 10h8M9.5 21l2.5-7 2.5 7"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  phoneoff: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 17.5h2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M9.5 12h6M9.5 15.5h6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  doctor: '<path d="M6 3.5v4.5a4 4 0 0 0 8 0V3.5"/><path d="M10 12v3a4 4 0 0 0 8 0v-1.5"/><circle cx="18" cy="11.5" r="2"/>',
  leffy: '<path d="M10 3l1.6 4.4L16 9l-4.4 1.6L10 15l-1.6-4.4L4 9l4.4-1.6zM18 13l.9 2.1L21 16l-2.1.9L18 19l-.9-2.1L15 16l2.1-.9z"/>',
};
const ic = (id, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[id] || ''}</svg>`;
const chip = (kind, text, icon) => `<span class="j-chip ${kind}">${icon ? ic(icon, 's16') : ''}${esc(text)}</span>`;
const primary = (label, icon, attrs = '', cls = 'primary') => `<button class="btn ${cls}" data-primary ${attrs}>${icon ? ic(icon, 's20') : ''}${esc(label)}</button>`;
const link = (label, attrs) => `<button class="j-esc" ${attrs}>${esc(label)}</button>`;

/* ---------- the frame ---------- */
let tab = 'today';
let current = () => todayScreen();
// Every screen of his app sits in the approved shell (public/js/shell.js):
// title, date and status chip in the top bar, the four sections in the
// navigation, the action in one fixed place. tiles: true for tile screens.
function frame({ eyebrow = '', title, back = null, body, act = '', tabId = tab, unwell = false, stale = false, tiles = false, chip = null, pages = null }) {
  tab = tabId;
  const staleLine = stale && !back && loadedAt
    ? `<button class="sh-stale" data-stale aria-label="${esc(`Showing what this phone saved on ${new Date(loadedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: TZ })}. Tap to try again.`)}">${ic('clock', 's16')}<span>Last updated ${esc(fmtDate(melbDay(loadedAt)))}, tap to refresh</span></button>`
    : '';
  const nav = [['today', 'today', 'Today'], ['health', 'health', 'Health'], ['meds', 'meds', 'Medicines'], ['leffy', 'leffy', 'Ask Leffy']]
    .map(([id, icon, label]) => ({ id, icon, label, current: tab === id && !unwell }));
  shell(app, { app: 'me', title, date: back && eyebrow ? eyebrow : '', chip, nav, actHtml: act, back, body: staleLine + body, free: !tiles, who: 'Kimon' });
  app.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => go(b.dataset.nav));
  // A screen that pages itself (by whole sentences or real row heights) uses
  // the shell's one pager too: { n, page, go(i) }.
  if (pages && pages.n > 1) {
    const sa = app.querySelector('.sh-app'), pg = sa.querySelector('.sh-pager');
    sa.classList.add('sh-paged');
    pg.innerHTML = pagerHtml(pages.n, pages.page);
    wirePager(pg, pages.go);
  }
  requestAnimationFrame(() => { if (!tiles) fitScreen($('.sh-content')); });
  if (staleLine) $('[data-stale]').onclick = () => retryLoad();
}
function go(id) {
  // Leffy's chat lives in the main app; it opens with these same four tabs.
  if (id === 'leffy') return location.assign('/?full=1&leffy=1');
  ({ today: todayScreen, health: healthScreen, meds: medsScreen })[id]();
}
function screen(fn) { current = fn; fn(); }
function rerender() { if (app.dataset.tabroot === '1') current(); }
const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
const onAll = (sel, fn) => app.querySelectorAll(sel).forEach(el => el.onclick = () => fn(el));

// How many list rows of a given height fit above the action zone, given
// what else is on the screen. Lists page instead of ever scrolling.
// A size variable in real pixels (they are calc() expressions in the CSS).
function px(v) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;height:var(${v})`;
  app.appendChild(probe); const h = probe.getBoundingClientRect().height; probe.remove();
  return h;
}
function fits(rowVar, other) {
  const rowH = px(rowVar), gap = px('--gap');
  const wide = innerWidth > innerHeight && innerWidth >= 600;
  const content = wide ? innerHeight - 72 - 12 : innerHeight - 80 - (72 + 20 + 52 + 14);
  const h = content - other - gap * 2;
  return Math.max(1, Math.floor(h / rowH));
}

/* ---------- Today ---------- */
let ticking = false;
// "Aspirin (low dose)" -> "Aspirin"; "Vitamin D (colecalciferol)" -> "Vitamin D".
const shortName = n => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
function readings() { return bpSeries((canon?.testResults) || []).readings; }
function tabletsDays() { return tabletDays(canon?.notes || [], 'Kimon'); }

function weekStrip() {
  const rs = readings(), tabs = tabletsDays(), hasMeds = !currentMeds(canon || {}).empty;
  const waiting = waitingIds();
  let out = '';
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000), key = melbDay(d), isToday = i === 0;
    const r = rs.find(x => melbDay(x.at) === key);
    const wait = r && waiting.has(r.id);
    const took = tabs.has(key);
    const pm = !hasMeds ? 'off' : took ? 'yes' : isToday ? 'no' : 'no';
    const label = `${d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })}: ${r ? `blood pressure ${r.sys} over ${r.dia}${wait ? ', waiting to send' : ''}` : 'no reading'}${hasMeds ? `; tablets ${took ? 'ticked' : 'not ticked'}` : ''}`;
    out += `<div class="j-day${isToday ? ' today' : ''}" role="img" aria-label="${esc(label)}">
      <span class="dl">${d.toLocaleDateString('en-AU', { weekday: 'narrow', timeZone: TZ })}</span><span class="dn">${d.toLocaleDateString('en-AU', { day: 'numeric', timeZone: TZ })}</span>
      <span class="v ${r ? (wait ? 'wait' : '') : 'none'}">${r ? r.sys : '·'}</span><span class="pm ${pm}"></span></div>`;
  }
  return `<section class="j-card j-week" aria-label="This week: top number of each day's reading, and tablets ticked">${out}</section>`;
}

function todayState() {
  const rs = readings(), t = today();
  const todays = rs.filter(r => melbDay(r.at) === t);
  const latest = todays[0] || null;
  // The app's own notes never ask him to send anything.
  const waiting = outbox.pending().filter(x => !(x.action === 'note' && APP_TAGS.includes(x.payload?.tag)));
  const meds = currentMeds(canon || {});
  const daily = dailyMeds(canon || {});
  const took = tabletsDays().has(t);
  // Nothing to tick when every listed medicine is for a test or "when needed".
  const toTick = daily.length > 0;
  return { latest, last: rs[0] || null, waiting, meds, daily, toTick, took, nudge: canon ? pendingNudge(canon) : null, doc: canon ? pendingDocs(canon)[0] || null : null,
    newDoc: canon && recordState() !== 'none' ? newDocument(documents(canon), store.get('seenDocs', [])) : null };
}

function todayScreen() {
  current = todayScreen; app.dataset.tabroot = '1';
  const s = todayState();
  const rec = recordState();
  const r = s.latest;
  const rStatus = r ? statusOf(r) : null;
  const bp = r
    ? `<b class="num">${r.sys} / ${r.dia}<em>mmHg</em></b>${rStatus === 'wait' ? '<small class="wait">Waiting to send</small>' : `<small>Measured ${esc(timeOf(r.at))}</small>`}`
    : s.last ? `<b class="dim">Blood pressure</b><small>Last: ${s.last.sys}/${s.last.dia}, ${esc(whenLabel(s.last.at))}</small>` : `<b class="dim">Blood pressure</b><small>${rec === 'none' ? 'Past readings not loaded' : 'No readings yet'}</small>`;
  const bpChip = r ? (rStatus === 'wait' ? chip('wait', 'On phone', 'phoneoff') : chip('ok', 'Saved', 'check')) : chip('todo', 'To do');
  // Name exactly what one tap records, so the tick is never a guess.
  const names = s.daily.map(m => shortName(m.name)).join(', ');
  const tb = rec === 'none' ? '<b class="dim">Today\'s tablets</b><small>Medicines not loaded</small>'
    : s.meds.empty ? '<b class="dim">Today\'s tablets</b><small>No medicines listed yet</small>'
    : !s.toTick ? '<b class="dim">Today\'s tablets</b><small>None to take every day</small>'
    : s.took ? '<b>Today\'s tablets</b><small>Ticked today</small>' : `<b>Today's tablets</b><small>${esc(names)}</small>`;
  const tbChip = rec === 'none' ? chip('none', 'Not loaded') : s.meds.empty || !s.toTick ? chip('none', 'None') : s.took ? chip('ok', 'Taken', 'check') : chip('todo', 'To do');
  // What he sent today stays visible with its real status; a newer family
  // message takes the row first.
  const sentToday = (canon?.notes || []).filter(x => x.tag === TAGS.talk && x.by === 'Kimon' && melbDay(x.tsUTC) === today()).pop();
  const sentWaiting = sentToday && outbox.pending().some(x => x.action === 'note' && x.payload.text === sentToday.text);
  const fam = s.nudge
    ? `<b>From ${esc(/^(app|)$/i.test(s.nudge.from) ? 'family' : s.nudge.from)}</b><small>“${esc(s.nudge.text)}”</small>`
    : sentToday ? `<b>You sent</b><small>“${esc(String(sentToday.text).replace(/^KIMON SAYS:\s*/, ''))}”</small>`
      : '<b>Tell the family</b><small>How you are, or just hello</small>';
  const famChip = s.nudge ? chip('time', timeOf(s.nudge.ts)) : sentToday ? (sentWaiting ? chip('wait', 'On phone', 'phoneoff') : chip('ok', 'Sent', 'check')) : ic('chev', 's16 chev');
  const left = [!r, s.toTick && !s.took, !!s.doc].filter(Boolean).length;
  // One status line, most important first. Fixed slot; nothing else moves.
  const head = !storageOk ? '<span class="stale">Not kept on this phone</span>'
    : rec === 'none' ? '<span class="stale">Your record did not load</span>'
    : s.waiting.length ? `<span class="stale">${s.waiting.length} waiting to send</span>`
      : rec === 'copy' ? `<span class="stale">${isStale() ? 'Not up to date' : `Phone copy from ${esc(timeOf(loadedAt))}`}</span>`
        : `<span>${left ? `${left} thing${left === 1 ? '' : 's'} left` : 'All done today'}</span>`;

  // The one thing to do now.
  let act, slot;
  if (s.waiting.length) act = primary(`Send ${s.waiting.length === 1 ? 'it' : 'them'} now`, 'send', 'data-flush');
  else if (!r) act = primary("Add today's reading", 'plus', 'data-add');
  else if (s.toTick && !s.took) act = primary("I took today's tablets", 'check', 'data-took');
  // A document he forwarded by email, read and waiting for him to check.
  else if (s.doc) act = primary('Check your document', 'doc', 'data-doc');
  // Today's things done: the weekly check-in in a week without one, else
  // one quick question, if any, and not skipped today.
  else if ((slot = todaySlot())) act = slot.kind === 'checkin' ? primary('Weekly check-in', 'body', 'data-checkin') : primary('One quick question', 'q', 'data-quick');
  else act = primary('Add another reading', 'plus', 'data-add');

  const pic = canon && rec !== 'none' ? picture(canon, new Date(), { whose: 'kimon' }) : null;
  const rsAll = readings();
  const days14 = [...Array(14)].map((_, i) => { const k = melbDay(Date.now() - (13 - i) * 86400000); const day = rsAll.filter(x => melbDay(x.at) === k); return day.length ? Math.round(day.reduce((a, x) => a + x.sys, 0) / day.length) : null; });
  const tabSet = tabletsDays();
  const tab7 = [...Array(7)].filter((_, i) => tabSet.has(melbDay(Date.now() - i * 86400000))).length;
  // Today in the approved shell: one hero tile, then equal tiles.
  const em = pic?.items[0]?.kind === 'emergency';
  // His plan leads (Krish, 17 Dec 2026): where he stands against what his
  // doctors set. Blood pressure, steady for weeks, becomes one of the tiles.
  const plan = canon && rec !== 'none' ? myPlan(canon, new Date()) : { items: [], letter: null };
  const chol = plan.items.find(x => x.key === 'cholesterol');
  const bpPlan = plan.items.find(x => x.key === 'bp');
  const bpTile = (hero) => tile({ tone: 'sky', hero, label: 'Blood pressure', when: r ? 'Today' : s.last ? (melbDay(s.last.at) === melbDay(Date.now() - 86400000) ? 'Yesterday' : fmtDate(melbDay(s.last.at))) : '',
    fig: r ? `${r.sys}/${r.dia}` : s.last ? `${s.last.sys}/${s.last.dia}` : 'None yet', viz: hero ? inkSpark(days14) : '',
    sub: r ? (rStatus === 'wait' ? 'Waiting to send' : hero || !bpPlan ? `Measured ${timeOf(r.at)}` : bpPlan.now) : rec === 'none' ? 'Past readings not loaded' : "Today's reading still due", tap: 'data-readings' });
  const hero = em
    ? tile({ tone: 'em', hero: true, label: 'Emergency', fig: 'Call 000 now', sub: 'You logged chest pain. Sit down and call.', action: { label: 'Call 000', attrs: 'data-call000' } })
    : chol ? tile({ tone: 'lemon', hero: true, label: 'Your plan: cholesterol', fig: chol.status === 'on' ? 'On target' : chol.goal, sub: chol.short, tap: 'data-plan' })
      : bpTile(true);
  const week = [...Array(7)].map((_, i) => { const k = melbDay(Date.now() - (6 - i) * 86400000); return tabSet.has(k) ? 'done' : i === 6 ? 'today' : 'missed'; });
  const since = pic?.items.find(x => x.kind === 'since' && x.facts?.avg);
  const top = pic?.items.find(x => !['emergency', 'ask'].includes(x.kind));
  const tiles = [
    s.newDoc ? tile({ tone: 'coral', label: 'New letter', fig: 'In your record', sub: s.newDoc.yours, action: { label: 'Read it', attrs: 'data-newdoc' } }) : '',
    tile({ tone: 'mint', label: 'Tablets', fig: rec === 'none' ? 'Not loaded' : !s.toTick ? 'None daily' : `${tab7} of 7`, viz: s.toTick ? wells(week) : '', sub: s.toTick ? 'days this week' : '',
      action: s.toTick && !s.took && rec !== 'none' ? { label: "Tick today's tablets", attrs: 'data-took' } : null }),
    chol && !em ? bpTile(false) : '',
    s.nudge ? tile({ tone: 'coral', label: `From ${/^(app|)$/i.test(s.nudge.from) ? 'family' : s.nudge.from}`, fig: `“${s.nudge.text}”`, quote: true, tap: 'data-talk' })
      : tile({ tone: 'coral', label: 'Family', fig: sentToday ? 'Sent today' : 'Say hello', tap: 'data-talk' }),
    !(chol && !em) && since ? tile({ tone: 'lemon', label: 'Top number', when: `Since ${fmtDate(since.facts.contact.day)}`, fig: String(since.facts.avg), viz: since.facts.pre ? pairWells(since.facts.pre, since.facts.avg) : '', sub: since.facts.pre ? `average, was ${since.facts.pre}` : 'average', tap: 'data-picture' })
        : !(chol && !em) && top ? tile({ tone: 'lemon', label: 'Your picture', fig: top.figure.value, sub: top.figure.label, tap: 'data-picture' }) : '',
  ].filter(Boolean);
  const chipV = !storageOk ? { text: 'Not kept here', kind: 'watch' } : rec === 'none' ? { text: 'Not loaded', kind: 'watch' }
    : s.waiting.length ? { text: `${s.waiting.length} to send`, kind: 'watch' } : left ? { text: `${left} due`, kind: 'todo' } : { text: 'All done', kind: 'todo' };
  frame({
    title: 'Today', tabId: 'today', stale: isStale(), tiles: true, chip: chipV,
    body: `${hero}<div class="sh-grid">${tiles.join('')}</div>`,
    act,
  });
  on('[data-call000]', () => { location.href = 'tel:000'; });
  on('[data-add]', () => bpEntry());
  on('[data-quick]', () => quickFlow());
  on('[data-checkin]', () => bodyCheck({ from: 'today' }));
  on('[data-doc]', () => { const d = s.doc; reviewRead(d, { readId: d.id, inbox: { id: d.id } }); });
  on('[data-readings]', () => readingsScreen(() => todayScreen()));
  on('[data-newdoc]', () => docScreen(s.newDoc, () => todayScreen()));
  on('[data-newdoc-x]', () => { markDocSeen(s.newDoc.id); todayScreen(); });
  // The row and the button both tick: one shared guard, so a double tap
  // (or one tap on each) saves one row, not two.
  const tick = () => tickTablets(s, () => todayScreen());
  // While today's tablets are still to do, the row ticks them, the same as
  // the button. Once ticked, it opens the list.
  on('[data-meds]', () => (rec !== 'none' && s.toTick && !s.took ? tick() : medsScreen()));
  on('[data-talk]', () => talk());
  on('[data-picture]', () => pictureScreen());
  on('[data-plan]', () => { const d = plan.letter && documents(canon).find(x => x.id === plan.letter.id); if (d) docScreen(d, () => todayScreen()); else pictureScreen(); });
  on('[data-flush]', async () => {
    const b = $('[data-flush]'); b.disabled = true; b.lastChild.textContent = 'Sending…';
    const res = await flush(); await load(); todayScreen();
    if (res.left) toast('Still offline. It stays on this phone and sends by itself.');
  });
  on('[data-took]', () => tick());
}

// One tap ticks exactly today's daily tablets, from Today or the Saved
// screen. One shared guard: a double tap (or one tap on each) saves one row.
const tabletWords = s => (n => n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0] || '')(s.daily.map(m => shortName(m.name)));
async function tickTablets(s, then) {
  if (ticking || s.took) return;
  ticking = true;
  app.querySelectorAll('[data-meds],[data-took]').forEach(x => { x.disabled = true; });
  let st;
  try { st = await note(TAGS.meds, 'MEDS: taken', { meds: s.daily.map(m => m.name) }); } finally { ticking = false; }
  then();
  const what = tabletWords(s);
  toast(st === 'saved' ? `Ticked ${what}. Saved.` : st === 'unsafe' ? 'Not saved. Keep the app open and try again.' : `Ticked ${what}. Waiting to send.`, 4200);
}

/* ---------- his picture ---------- */
// One calm line on Today: the top item of his picture. Red only for an
// emergency the rules found; nothing here ever lowers what the rules say.
function picTile(pic) {
  if (!pic || !pic.items.length) return '';
  const x = pic.items[0];
  if (x.kind === 'emergency') return `<a class="j-card jt-pic em" href="tel:000"><span class="jt-h">Emergency</span><b class="jt-pic-h">Call 000 now.</b><span class="jt-sub">You logged chest pain. Sit down and call.</span></a>`;
  return `<button class="j-card jt-pic${x.kind === 'watching' ? ' watch' : ''}" data-picture data-shed="3" aria-label="Your picture: ${esc(x.headline)}">
    <span class="jt-h">${x.kind === 'watching' ? 'Watching' : 'Your picture'}<span class="jt-more">${pic.items.length > 1 ? `${pic.items.length} things` : ''}${ic('chev', 's16')}</span></span>
    <span class="jt-pic-h">${esc(x.headline)}</span></button>`;
}

let picBack = () => todayScreen();
let inboxAddress = ''; // where he forwards emails (api/session.js); '' when not set
// Your picture and For my doctor are one screen (Krish, 7 Dec 2026): what his
// record adds up to, then his numbers and the questions to ask.
function pictureScreen(back = null) {
  if (back) picBack = back; else if (back === null && arguments.length === 0) picBack = () => todayScreen();
  doctorScreen(picBack);
}

async function thinkScreen() {
  app.dataset.tabroot = '';
  frame({ title: 'Think it through', back: () => doctorScreen(picBack), body: `<p class="j-note">Leffy is reading your picture as a whole.</p>` });
  let d;
  try { d = await fetchThink({ whose: 'kimon' }); }
  catch (e) { frame({ title: 'Think it through', back: () => doctorScreen(picBack), body: `<p class="j-note">${esc(e.message)}</p>`, act: primary('Try again', 'q', 'data-again') }); on('[data-again]', () => thinkScreen()); return; }
  frame({
    title: 'Think it through', back: () => doctorScreen(picBack),
    body: `<div class="j-pics" data-deck>${d.paras.map(p => `<p class="j-card jt-para">${esc(p)}</p>`).join('')}${d.ask ? `<div class="j-card jt-para ask"><span class="jt-h">Ask next</span>${esc(d.ask)}</div>` : ''}</div>`,
    act: d.ask ? primary('Ask Leffy this', 'leffy', 'data-askit') : '',
  });
  on('[data-askit]', () => { handAsk(sessionStorage, d.ask); location.assign('/?full=1&leffy=1'); });
}

/* ---------- blood pressure entry ---------- */
// fix: a reading being corrected (its id goes in "supersedes").
function bpEntry({ fix = null, at = null, sys = '', dia = '' } = {}) {
  app.dataset.tabroot = '';
  const opId = newOpId();
  const v = { sys: fix ? String(fix.sys) : sys, dia: fix ? String(fix.dia) : dia };
  let field = v.sys ? 'dia' : 'sys';
  let when = at || (fix ? fix.at : null); // null = now
  const draw = () => {
    frame({
      eyebrow: fix ? 'Fix a reading' : 'Blood pressure', title: fix ? 'Fix it' : 'Reading', tabId: 'today',
      back: () => todayScreen(),
      body: `<div class="j-fields">
          <button class="j-field ${field === 'sys' ? 'on' : ''}" data-f="sys" aria-label="Top number, ${v.sys || 'empty'}"><span>Top number (mmHg)</span><b>${esc(v.sys)}</b></button>
          <button class="j-field ${field === 'dia' ? 'on' : ''}" data-f="dia" aria-label="Bottom number, ${v.dia || 'empty'}"><span>Bottom number (mmHg)</span><b>${esc(v.dia)}</b></button>
        </div>
        <div class="j-keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(k => `<button class="j-key" data-k="${k}">${k}</button>`).join('')}<span></span><button class="j-key" data-k="0">0</button><button class="j-key fn" data-k="del" aria-label="Delete">${ic('del')}</button></div>`,
      act: `${link(when ? timeOf(when) : 'Now', 'data-when aria-label="Measured at, change"')}${primary(fix ? 'Save correction' : 'Save reading', 'check', 'data-save')}`,
    });
    onAll('[data-f]', b => { field = b.dataset.f; draw(); });
    onAll('[data-k]', b => {
      const k = b.dataset.k;
      if (k === 'del') v[field] = v[field].slice(0, -1);
      else if (v[field].length < 3) { v[field] += k; if (field === 'sys' && v.sys.length === 3) field = 'dia'; }
      draw();
    });
    on('[data-when]', () => pickTime(when, t => { when = t; draw(); }));
    on('[data-save]', () => check());
  };
  // Typed with a hardware keyboard: digits, backspace, tab, enter.
  const keys = e => {
    if (!app.contains($('.j-keys'))) return removeEventListener('keydown', keys);
    if (/^\d$/.test(e.key)) $(`[data-k="${e.key}"]`)?.click();
    else if (e.key === 'Backspace') $('[data-k="del"]')?.click();
    else if (e.key === 'Enter' && !e.target.closest('button')) $('[data-save]')?.click();
  };
  addEventListener('keydown', keys);
  const check = () => {
    const s = v.sys, d = v.dia;
    if (!s || !d) { field = !s ? 'sys' : 'dia'; draw(); return toast(`Type the ${!s ? 'top' : 'bottom'} number`); }
    const a = +s, b = +d;
    // Entry checks only: likely typing slips, not a judgement about his health.
    const swapped = a <= b, odd = a < 50 || a > 300 || b < 20 || b > 200;
    if (swapped || odd) return confirmOdd(a, b, swapped);
    save(a, b);
  };
  const confirmOdd = (a, b, swapped) => {
    frame({
      eyebrow: 'Blood pressure', title: 'Check', tabId: 'today', back: draw,
      body: `<div class="j-fields"><div class="j-field bad"><span>Top number</span><b>${a}</b></div><div class="j-field bad"><span>Bottom number</span><b>${b}</b></div></div>
        <p class="j-note warn">${swapped ? 'The top number is usually the bigger one. They may be the wrong way round.' : 'These numbers look unusual for a home monitor. Check the screen and your typing.'}</p>`,
      act: swapped ? `${link('Save as typed', 'data-asis')}${primary('Swap and save', 'check', 'data-swap')}` : `${link('Save as typed', 'data-asis')}${primary('Fix the numbers', '', 'data-fixnums')}`,
    });
    on('[data-swap]', () => save(b, a));
    on('[data-asis]', () => save(a, b));
    on('[data-fixnums]', () => { field = 'sys'; draw(); });
  };
  let busy = false;
  const save = async (a, b) => {
    if (busy) return; busy = true;
    const p = { id: fix ? 'r-' + opId : 'r-' + opId, sys: String(a), dia: String(b), measuredAt: new Date(when || Date.now()).toISOString(), ...(fix ? { supersedes: fix.id } : {}) };
    ((canon ||= {}).testResults ||= []).push(localReading(p)); store.set('canon', canon);
    const st = await send('reading', p, opId);
    if (st === 'rejected') { canon.testResults = canon.testResults.filter(x => x.id !== p.id); store.set('canon', canon); busy = false; draw(); return toast("That didn't save. Check the numbers and try again."); }
    savedScreen(p, st);
  };
  draw();
}

function pickTime(at, done) {
  const d = new Date(at || Date.now());
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  frame({
    eyebrow: 'When was it taken?', title: 'Time', tabId: 'today', back: () => done(at),
    body: `<div class="j-input j-when"><label for="when">Date and time</label><input id="when" type="datetime-local" value="${local}" max="${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}"></div>
      <p class="j-note">Leave it as now unless you measured earlier.</p>`,
    act: `${link('Now', 'data-now')}${primary('Use this time', 'clock', 'data-use')}`,
  });
  on('[data-now]', () => done(null));
  on('[data-use]', () => { const v = $('#when').value; const t = v ? new Date(v) : null; done(t && !isNaN(t) && t <= new Date() ? t.toISOString() : null); });
}

// The end of his morning routine (Krish, 17 Dec 2026): after the reading,
// the same screen carries today's tablets and today's one question, one tap
// each, so nothing waits for a third visit to Today.
function savedScreen(p, st) {
  app.dataset.tabroot = '';
  const ok = st === 'saved';
  const appt = canon?.profile?.next_appointment, inDays = appt ? daysUntil(appt) : null;
  // A very high or low reading gets the same red-flag rules as everything else.
  const level = triage(`BP ${p.sys}/${p.dia}`).level;
  const flagged = level === 'emergency' || level === 'urgent';
  // One line that is new today (daily-line.js); not beside a red flag, which
  // needs the room. The same line all day on this phone, then a fresh one.
  const shown = store.get('dailyLine', { day: '', recent: [] });
  const base = shown.day === today() ? (shown.recent || []).slice(1) : (shown.recent || []);
  const line = !flagged && canon ? dailyLine(canon, new Date(), base) : null;
  if (line) store.set('dailyLine', { day: today(), recent: [line.id, ...base].slice(0, 5) });
  const next = inDays !== null && inDays >= 0 && inDays <= 14 ? (inDays === 0 ? 'Your appointment is today.' : `Your appointment is in ${inDays} day${inDays === 1 ? '' : 's'}.`) : '';
  // What is left of today, in order: tablets, then the check-in or one question.
  const s = todayState();
  const tabletsDue = !flagged && ok && recordState() !== 'none' && s.toTick && !s.took;
  const slot = !flagged && ok && !tabletsDue ? todaySlot() : null;
  const msg = ok ? `Saved for your family and Leffy. ${next}`.trim()
    : st === 'auth' ? 'Kept on this phone. Log in again and it sends by itself.'
      : st === 'unsafe' ? 'Not saved, and this phone could not keep a copy. Keep the app open and tap Try again.'
        : "Kept on this phone. It sends by itself as soon as it can. Your family can't see it yet.";
  // The tablet names give way last on a tiny screen; the toast after the tick names them too.
  const step = tabletsDue ? `Next: today's tablets<span data-shed="4"> (${esc(tabletWords(s))})</span>.`
    : slot?.kind === 'checkin' ? 'Next: your weekly check-in, five quick taps.'
      : slot?.kind === 'quick' ? `Next: one quick question about ${esc(slot.check.title.toLowerCase())}.` : '';
  const act = st === 'unsafe' ? primary('Try again', 'send', 'data-retry')
    : tabletsDue ? `${link('Later', 'data-done')}${primary('Took my tablets', 'check', 'data-took')}`
      : slot?.kind === 'checkin' ? `${link('Later', 'data-done')}${primary('Weekly check-in', 'body', 'data-checkin')}`
        : slot?.kind === 'quick' ? `${link('Later', 'data-done')}${primary('One question', 'q', 'data-quick')}`
          : `${link("That's wrong", 'data-fix')}${primary('Done', '', 'data-done')}`;
  // With a next step in the action slot, the fix moves here; on a short
  // screen it gives way first (Readings still fixes any reading).
  const fixLink = step ? '<button class="j-esc j-fix" data-fix data-shed="1">That\'s wrong? Fix it</button>' : '';
  frame({
    eyebrow: whenLabel(p.measuredAt), title: ok ? 'Saved' : 'Waiting', tabId: 'today',
    body: `${weekStrip().replace('<section class="j-card j-week"', '<section data-shed="2" class="j-card j-week"')}<section class="j-card j-saved" role="status">
        <span class="seal ${ok ? '' : 'wait'}">${ic(ok ? 'check' : 'phoneoff')}</span>
        <div><b class="j-saved-h">${p.supersedes ? 'Corrected' : 'Blood pressure'}</b><div class="big">${esc(p.sys)} / ${esc(p.dia)}<em>mmHg</em></div></div>
        <p>${esc(msg)}${ok && line ? ` <span data-shed="3">${esc(line.text)}</span>` : ''}</p>${step ? `<p class="j-next">${step}</p>` : ''}</section>
        ${fixLink}
        ${flagged ? `<button class="j-card j-row" data-flag><span class="j-ic em">${ic('alert', 's20')}</span><span class="j-tx"><b>About this reading</b><small>See what to do</small></span>${ic('chev', 's16 chev')}</button>` : ''}`,
    act,
  });
  on('[data-done]', () => todayScreen());
  on('[data-fix]', () => { const r = readings().find(x => x.id === p.id); if (r) bpEntry({ fix: r }); else todayScreen(); });
  on('[data-retry]', async () => { const r = await flush(); savedScreen(p, r.left ? 'unsafe' : 'saved'); });
  on('[data-flag]', () => result(level));
  // Ticked here, the Saved screen moves on to today's question.
  on('[data-took]', () => tickTablets(s, () => savedScreen(p, st)));
  on('[data-checkin]', () => bodyCheck({ from: 'today' }));
  on('[data-quick]', () => quickFlow());
}

/* ---------- readings and corrections ---------- */
function readingsScreen(back) {
  app.dataset.tabroot = '';
  const { readings: rs } = bpSeries(canon?.testResults || []);
  const row = r => `<button class="j-row" data-r="${esc(r.id)}" ${r.id ? '' : 'disabled'}><span class="j-ic bp">${ic('gauge', 's20')}</span>
      <span class="j-tx"><b class="num">${r.sys} / ${r.dia}<em>mmHg</em></b><small>${esc(r.exactTime ? whenLabel(r.at) : fmtDate(melbDay(r.at)) + ' · from a photo')}${r.corrected ? ` · fixed from ${r.was.sys}/${r.was.dia}` : ''}</small></span>
      ${statusOf(r) === 'wait' ? chip('wait', 'On phone', 'phoneoff') : chip('ok', 'Saved', 'check')}</button>`;
  // Every reading in one deck; the shell's pager turns it (SYSTEM.md rule 4).
  frame({
    eyebrow: rs.length ? `${rs.length} since ${fmtDate(melbDay(rs[rs.length - 1].at))}` : 'Blood pressure', title: 'Readings', back,
    body: rs.length ? `<p class="j-note">Tap one to fix it.</p><section class="j-card j-page" data-deck>${rs.map(row).join('')}</section>`
      : '<div class="j-card j-chart"><div class="j-empty-chart">Your readings show here after the first one.</div></div>',
    act: primary('Add a reading', 'plus', 'data-add'),
  });
  on('[data-add]', () => bpEntry());
  onAll('[data-r]', b => { const r = rs.find(x => x.id === b.dataset.r); if (r) readingDetail(r, () => readingsScreen(back)); });
}

function readingDetail(r, back) {
  frame({
    eyebrow: whenLabel(r.at), title: `${r.sys} / ${r.dia}`, tabId: 'health', back,
    body: `<section class="j-card j-page">
        <div class="j-row"><span class="j-ic bp">${ic('gauge', 's20')}</span><span class="j-tx"><b class="num">${r.sys} / ${r.dia}<em>mmHg</em></b><small>${esc(whenLabel(r.at))}</small></span>${statusOf(r) === 'wait' ? chip('wait', 'On phone', 'phoneoff') : chip('ok', 'Saved', 'check')}</div>
      </section>
      <p class="j-note">Fixing it keeps the first entry in your history, marked as replaced.</p>`,
    act: `${link('Not a real reading', 'data-retract')}${primary('Fix this reading', '', 'data-fix')}`,
  });
  on('[data-fix]', () => bpEntry({ fix: r }));
  on('[data-retract]', () => {
    frame({
      eyebrow: 'Remove this reading?', title: 'Remove', tabId: 'health', back: () => readingDetail(r, back),
      body: `<section class="j-card j-change"><span class="lbl">${r.sys} / ${r.dia} mmHg</span><div class="by">${ic('user', 's16')}It leaves your charts. The sheet keeps a record that you removed it.</div></section>`,
      act: primary('Yes, remove it', '', 'data-yes'),
    });
    on('[data-yes]', async () => {
      const opId = newOpId();
      const p = { id: 'r-' + opId, measuredAt: new Date(r.at).toISOString(), supersedes: r.id, retract: true };
      canon.testResults.push(localReading(p)); store.set('canon', canon);
      const st = await send('reading', p, opId);
      toast(st === 'saved' ? 'Removed. Saved.' : 'Removed. Waiting to send.');
      back();
    });
  });
}

/* ---------- Health ---------- */
function healthScreen() {
  current = healthScreen; app.dataset.tabroot = '1';
  const rs = readings().filter(r => Date.now() - new Date(r.at).getTime() <= 30 * 86400000).reverse();
  let chart;
  if (recordState() === 'none') chart = '<div class="j-empty-chart">Your readings could not load right now. Anything you add is kept on this phone.</div>';
  else if (rs.length < 2) chart = `<div class="j-empty-chart">${rs.length ? 'One reading so far. Your chart draws itself from the second one.' : 'Your chart draws itself here after your first readings.'}</div>`;
  else {
    const all = rs.flatMap(p => [p.sys, p.dia]);
    const lo = Math.floor((Math.min(...all) - 6) / 10) * 10, hi = Math.ceil((Math.max(...all) + 4) / 10) * 10;
    // Drawn at the card's real size so text and lines never stretch.
    const W = Math.max(240, Math.round((app.clientWidth || 360) - 60)), H = Math.max(80, Math.round(px('--chart') - 72)), L = 26, R = 4, T = 6, B = 16;
    const t0 = new Date(rs[0].at).getTime(), t1 = new Date(rs[rs.length - 1].at).getTime() || t0 + 1;
    const x = r => L + ((new Date(r.at).getTime() - t0) / Math.max(1, t1 - t0)) * (W - L - R);
    const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let grid = '';
    const step = hi - lo > 60 ? 40 : 20;
    for (let v = lo; v <= hi; v += step) grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="0" y="${y(v) + 4}">${v}</text>`;
    const avg = k => Math.round(rs.reduce((a, p) => a + p[k], 0) / rs.length);
    const line = k => rs.map((p, j) => `${j ? 'L' : 'M'}${x(p).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
    const last = rs[rs.length - 1];
    const dots = (k, c) => rs.map(p => `<circle cx="${x(p).toFixed(1)}" cy="${y(p[k]).toFixed(1)}" r="${p === last ? 4.5 : 2.6}" fill="${p === last ? c : 'var(--card)'}" stroke="${statusOf(p) === 'wait' ? 'var(--j-wait)' : c}" stroke-width="2"/>`).join('');
    const xl = [rs[0], last].map((p, i) => `<text x="${x(p)}" y="${H - 1}" text-anchor="${i ? 'end' : 'start'}">${i && melbDay(p.at) === today() ? 'Today' : fmtDate(melbDay(p.at))}</text>`).join('');
    chart = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Blood pressure, ${rs.length} readings in the last 30 days, average ${avg('sys')} over ${avg('dia')}">
      ${grid}
      <line x1="${L}" x2="${W - R}" y1="${y(avg('sys'))}" y2="${y(avg('sys'))}" stroke="var(--ink-3)" stroke-dasharray="4 4" stroke-width="1.2"/>
      <line x1="${L}" x2="${W - R}" y1="${y(avg('dia'))}" y2="${y(avg('dia'))}" stroke="var(--ink-3)" stroke-dasharray="4 4" stroke-width="1.2"/>
      <path d="${line('sys')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
      <path d="${line('dia')}" fill="none" stroke="var(--j-dia)" stroke-width="2" stroke-linejoin="round"/>
      ${dots('sys', 'var(--accent)')}${dots('dia', 'var(--j-dia)')}${xl}</svg>
      <div class="j-legend"><span><i style="background:var(--accent)"></i>Top</span><span><i style="background:var(--j-dia)"></i>Bottom</span><span><i class="avg"></i>Average ${avg('sys')}/${avg('dia')}</span></div>`;
  }
  const lastCheck = (canon?.notes || []).filter(n => n.tag === TAGS.check).map(n => n.tsUTC).sort().pop();
  const checkDue = !lastCheck || Date.now() - new Date(lastCheck).getTime() > 6 * 86400000;
  const all = readings();
  const nq = canon ? nextQuestions(canon).length : 0;
  const docs = canon ? documents(canon) : [];
  const docLine = docs.length ? `${docs[0].title}, ${fmtDate(docs[0].day)}` : recordState() === 'none' ? 'Not loaded' : 'None yet';
  frame({
    eyebrow: recordState() === 'none' ? 'Not loaded' : recordState() === 'copy' ? `Copy from ${timeOf(loadedAt)}` : '', title: 'Health', tabId: 'health', stale: isStale(),
    body: `<section class="j-card j-chart tap" data-readings role="button" tabindex="0" aria-label="Blood pressure, last 30 days. Open all ${all.length} readings">
        <div class="j-chart-h"><b>Blood pressure</b><span>${all.length ? `All ${all.length} readings` : 'Last 30 days'}${ic('chev', 's16')}</span></div>${chart}</section>
      <section class="j-card j-page j-rows" data-deck>
        <button class="j-row short" data-feel><span class="j-ic unsure">${ic('body', 's20')}</span><span class="j-tx"><b>How I'm feeling</b><small>${checkDue ? 'Check-in due · or note a symptom' : 'Check-in or a symptom'}</small></span>${ic('chev', 's16 chev')}</button>
        <button class="j-row short" data-doctor><span class="j-ic bp">${ic('doctor', 's20')}</span><span class="j-tx"><b>For my doctor</b><small>${nq ? `What it adds up to, and ${nq} question${nq === 1 ? '' : 's'}` : 'What it adds up to, and your numbers'}</small></span>${ic('chev', 's16 chev')}</button>
        <button class="j-row short" data-adddoc><span class="j-ic tabl">${ic('cam', 's20')}</span><span class="j-tx"><b>Add a document</b><small>A photo, screenshot, PDF or email</small></span>${ic('chev', 's16 chev')}</button>
        <button class="j-row short" data-letters><span class="j-ic bp">${ic('doc', 's20')}</span><span class="j-tx"><b>Letters and results</b><small>${esc(docLine)}</small></span>${ic('chev', 's16 chev')}</button>
        <a class="j-row short" href="/?full=1"><span class="j-ic fam">${ic('record', 's20')}</span><span class="j-tx"><b>Full record and Leffy</b><small>Results, questions, chat</small></span>${ic('chev', 's16 chev')}</a>
      </section>`,
  });
  on('[data-readings]', () => readingsScreen(() => healthScreen()));
  $('[data-readings]')?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); readingsScreen(() => healthScreen()); } });
  on('[data-doctor]', () => doctorScreen());
  on('[data-letters]', () => lettersScreen());
  on('[data-adddoc]', () => addDocScreen());
  on('[data-feel]', () => feelingScreen());
}

/* ---------- Letters and results ---------- */
// Every letter and result in his record, newest first (record-model.js
// documents()). A document opens on Leffy's read; the report itself is one
// tap further, word for word. Lists and long text page; nothing scrolls.
const docSeen = () => store.get('seenDocs', []);
function markDocSeen(id) { const s = docSeen(); if (id && !s.includes(id)) store.set('seenDocs', [...s, id].slice(-200)); }
const docHow = d => d.from === 'record' ? `${d.rows.length} result${d.rows.length === 1 ? '' : 's'}`
  : d.from === 'photo' ? 'Your photo, read by Leffy' : d.from === 'email' ? 'From your email, read by Leffy'
    : d.read ? 'Leffy read it for you' : `${d.rows.length} line${d.rows.length === 1 ? '' : 's'}`;

// Today's card, in the week strip's slot until he opens it (or closes it).
function newDocCard(d) {
  return `<section class="j-card j-newdoc" data-shed="2" aria-label="New in your record">
      <button class="j-newdoc-go" data-newdoc>${lf()}<span class="j-tx"><span class="eyebrow">New in your record</span><b>${esc(d.yours)} is in.</b><small>Leffy read it for you.</small></span>${ic('chev', 's16 chev')}</button>
      <button class="j-newdoc-x" data-newdoc-x aria-label="Close. You can find it under Health, Letters and results.">${ic('x', 's20')}</button>
    </section>`;
}

// The letter Leffy was asked for: by id, else the newest specialist letter,
// else the newest document. Back goes to Letters and results.
function letterFromLeffy(id) {
  const docs = canon ? documents(canon) : [];
  const d = docs.find(x => x.id === id) || docs.find(x => /cardiolog|letter/i.test(`${x.title} ${x.rows.map(r => `${r.test} ${r.lab}`).join(' ')}`)) || docs[0];
  if (!d) return lettersScreen();
  docScreen(d, () => lettersScreen());
}

function lettersScreen(page = 0) {
  app.dataset.tabroot = '';
  const docs = canon ? documents(canon) : [];
  const nd = newDocument(docs, docSeen());
  const row = (d, i) => `<button class="j-row" data-d="${i}"><span class="j-ic ${d.from === 'record' ? 'tabl' : 'bp'}">${ic('doc', 's20')}</span>
      <span class="j-tx"><b>${esc(d.title)}</b><small>${esc(fmtDate(d.day))} · ${esc(docHow(d))}</small></span>${nd && nd.id === d.id ? chip('new', 'New') : ic('chev', 's16 chev')}</button>`;
  frame({
    eyebrow: docs.length ? `${docs.length} in your record` : 'Your record', title: 'Letters and results', tabId: 'health', back: () => healthScreen(),
    body: docs.length ? `<section class="j-card j-page" data-deck>${docs.map(row).join('')}</section>`
      : `<p class="j-note">${recordState() === 'none' ? 'Your record could not load right now.' : 'Letters and results you or your family add show here.'}</p>`,
    act: primary('Add a document', 'cam', 'data-adddoc'),
  });
  on('[data-adddoc]', () => addDocScreen());
  onAll('[data-d]', b => docScreen(docs[+b.dataset.d], () => lettersScreen()));
}

// One document: Leffy's read first, in pages of whole sentences if it is long.
function docScreen(d, back, page = 0, pages = null) {
  if (!d) return back();
  app.dataset.tabroot = '';
  markDocSeen(d.id);
  if (!d.read || !(d.read.summary || d.read.meaning)) return docRows(d, back);
  const said = sentences(d.read.meaning);
  const [from, to] = pages ? pages[page] : [0, said.length];
  const many = pages && pages.length > 1, last = many && page === pages.length - 1;
  frame({
    // On a later page the header's back arrow goes to the page before, so the
    // last page needs no Back of its own.
    eyebrow: fmtDate(d.day, { year: true }), title: d.title, tabId: 'health', back: page > 0 ? () => docScreen(d, back, page - 1, pages) : back,
    // Every page says these are Leffy's words, so his summary is never taken
    // for the doctor's.
    body: `<section class="j-card j-lcard">${lf()}<div><b>What Leffy read${page > 0 ? ' (continued)' : ''}</b>${page === 0 && d.read.summary ? `<p class="j-lsum">${esc(d.read.summary)}</p>` : ''}${said.slice(from, to).length ? `<p>${esc(said.slice(from, to).join(' '))}</p>` : ''}</div></section>
      <section class="j-card j-page">
        <button class="j-row short" data-rows><span class="j-ic tabl">${ic('list', 's20')}</span><span class="j-tx"><b>What the report says</b><small>${d.rows.length ? `${d.rows.length} line${d.rows.length === 1 ? '' : 's'}, word for word` : 'Nothing saved from it'}</small></span>${ic('chev', 's16 chev')}</button>
        <button class="j-row short" data-askdoc><span class="j-ic fam">${ic('leffy', 's20')}</span><span class="j-tx"><b>Ask Leffy about this</b><small>In your own words</small></span>${ic('chev', 's16 chev')}</button>
      </section>`,
    act: primary('Share with my doctor', 'send', 'data-share'),
    pages: many ? { n: pages.length, page, go: k => docScreen(d, back, k, pages) } : null,
  });
  // Never scroll: if Leffy's words do not all fit, page them by whole sentences.
  if (!pages && said.length > 1) {
    const main = $('.sh-content');
    if (main.scrollHeight > main.clientHeight + 1) {
      const out = []; let i = 0;
      while (i < said.length) {
        let n = said.length - i;
        // Fewest sentences first would page too much; take the most that fit.
        for (; n > 1; n--) {
          docScreen(d, back, out.length, [...out, [i, i + n], [i + n, said.length]]);
          const m = $('.sh-content');
          if (m.scrollHeight <= m.clientHeight + 1) break;
        }
        out.push([i, i + n]); i += n;
      }
      return docScreen(d, back, 0, out);
    }
  }
  on('[data-prev]', () => docScreen(d, back, page - 1, pages));
  on('[data-next]', () => docScreen(d, back, page + 1, pages));
  on('[data-rows]', () => docRows(d, () => docScreen(d, back, page, pages)));
  on('[data-askdoc]', () => askAboutDoc(d));
  on('[data-share]', () => shareDoc(d));
}

// The report itself, word for word, paged by each row's real height.
function docRows(d, back, page = 0, pages = null) {
  app.dataset.tabroot = '';
  const [from, to] = pages ? pages[page] : [0, d.rows.length];
  const noRead = !d.read || !(d.read.summary || d.read.meaning);
  frame({
    eyebrow: 'What the report says', title: d.title, tabId: 'health', back,
    body: d.rows.length ? `<section class="j-card j-docrows">${d.rows.slice(from, to).map(r => `<div class="j-docrow"><b>${esc(r.test)}</b><p>${esc(r.result)}</p></div>`).join('')}</section>
      <p class="j-note">${fmtDate(d.day, { year: true })}${d.rows.length > 1 ? ` · ${d.rows.length} lines` : ''}</p>`
      : '<p class="j-note">Nothing from this one was saved as a result. Leffy\'s read is on the page before.</p>',
    act: noRead ? `${link('Ask Leffy', 'data-askdoc')}${primary('Share with my doctor', 'send', 'data-share')}` : primary('Share with my doctor', 'send', 'data-share'),
    pages: pages && pages.length > 1 ? { n: pages.length, page, go: k => docRows(d, back, k, pages) } : null,
  });
  if (!pages && d.rows.length > 1) {
    const main = $('.sh-content'), over = main.scrollHeight - main.clientHeight;
    if (over > 1) {
      const hs = [...app.querySelectorAll('.j-docrow')].map(el => el.getBoundingClientRect().height);
      const room = hs.reduce((a, h) => a + h, 0) - over;
      const out = []; let s0 = 0, used = 0;
      hs.forEach((h, i) => { if (i > s0 && used + h > room) { out.push([s0, i]); s0 = i; used = 0; } used += h; });
      out.push([s0, hs.length]);
      return docRows(d, back, 0, out);
    }
  }
  on('[data-prev]', () => docRows(d, back, page - 1, pages));
  on('[data-next]', () => docRows(d, back, page + 1, pages));
  on('[data-askdoc]', () => askAboutDoc(d));
  on('[data-share]', () => shareDoc(d));
}
// Leffy's chat opens with his question already asked, in his own words. The
// question goes through this tab's sessionStorage (handoff.js), never the
// address, so no link can make him ask anything.
function askAboutDoc(d) { handAsk(sessionStorage, docAsk(d)); location.assign('/?full=1&leffy=1'); }
async function shareDoc(d) {
  const text = docShareText(d);
  try {
    if (navigator.share) { await navigator.share({ title: d.title, text }); return; }
    await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message or email.');
  } catch (e) { if (e?.name !== 'AbortError') toast('Could not share from this phone.'); }
}

/* ---------- For my doctor ---------- */
// His own numbers, and the questions worth asking next, worked out from his
// record (for-doctor.js). One page; questions page instead of scrolling.
function doctorScreen(back = () => healthScreen()) {
  app.dataset.tabroot = '';
  picBack = back;
  const c = canon || {};
  const s = doctorSummary(c), qs = nextQuestions(c);
  const pic = canon ? picture(c, new Date(), { whose: 'kimon' }) : { top: [], items: [] };
  const nums = [
    s.bp ? ['Blood pressure', `${s.bp.sys}/${s.bp.dia}`, `${s.bp.n} readings`] : null,
    s.tablets ? ['Tablets', `${s.tablets.yes} of ${s.tablets.of}`, 'days ticked'] : null,
  ].filter(Boolean);
  // One deck, in reading order: what it adds up to, your numbers, then the
  // questions. The shell's pager turns it (SYSTEM.md rule 4).
  const parts = [
    ...pic.top.map(x => pictureCard(x, { big: true })),
    // Think it through: a soft pill in its own row, under the picture.
    pic.items.length ? '<div class="j-thinkrow"><button type="button" class="sh-sbtn" data-think>Think it through</button></div>' : '',
    nums.length ? `<button class="j-card j-nums" data-nums aria-label="See everything your doctor gets">${nums.map(n => `<span><small>${esc(n[0])}</small><b class="num">${esc(n[1])}</b><small>${esc(n[2])}</small></span>`).join('')}${ic('chev', 's16 chev')}</button>` : '',
    ...qs.map((q, i) => `<button class="j-card j-row short" data-q="${i}"><span class="j-ic unsure">${ic('q', 's20')}</span><span class="j-tx"><b>${esc(q.topic)}</b><small>${esc(q.ask)}</small></span>${ic('chev', 's16 chev')}</button>`),
  ].filter(Boolean);
  frame({
    eyebrow: qs.length ? `${qs.length} question${qs.length === 1 ? '' : 's'} to ask` : 'From your own records', title: 'For my doctor', back,
    body: parts.length ? `<div class="j-pics" data-deck>${parts.join('')}</div>` : '<p class="j-note">Your numbers and questions show here as your record grows.</p>',
    act: primary('Share with my doctor', 'send', 'data-share'),
  });
  on('[data-nums]', () => doctorNumbers());
  onAll('[data-q]', b => questionScreen(qs[+b.dataset.q]));
  on('[data-share]', () => shareDoctor());
  on('[data-think]', () => thinkScreen());
}
function doctorNumbers() {
  const s = doctorSummary(canon || {});
  const rows = [
    // His month, where there is one, is his blood pressure row: one row, the
    // most said. The share text keeps every line.
    s.month ? ['Blood pressure at home', `${s.month.sys}/${s.month.dia} ${s.month.held ? 'held' : 'average'}`, `${s.month.weeks} weeks${s.month.since ? ` since ${String(s.month.since.name).replace(/\s*\(.*?\)/, '').toLowerCase()} ${changeWord(s.month.since)}` : ''} · ${s.month.n} readings`]
      : s.bp && ['Blood pressure at home', `${s.bp.sys}/${s.bp.dia} average`, `${s.bp.n} readings on ${s.bp.days} days since ${fmtDate(s.bp.from)}`],
    !s.month && s.sinceChange && s.sinceChange.before && [`Since ${changeWords(s.sinceChange, String(s.sinceChange.name).replace(/\s*\(.*?\)/, ''))}`, `${s.sinceChange.after.sys}/${s.sinceChange.after.dia} average`, `${s.sinceChange.after.n} readings${s.sinceChange.before ? `, ${s.sinceChange.before.sys}/${s.sinceChange.before.dia} before` : ''}`],
    s.tablets && ['Daily tablets', `${s.tablets.yes} of ${s.tablets.of} days`, `ticked since ${fmtDate(s.tablets.from)}`],
    s.checks.length && ['Weekly check-in', s.checks[s.checks.length - 1].clear ? 'No symptoms' : 'Something noted', `last on ${fmtDate(s.checks[s.checks.length - 1].day)}`],
    s.appt && s.appt.status !== 'upcoming' && s.appt.status !== 'moved'
      ? ['Appointment', 'None booked', `Last on ${fmtDate(s.appt.date)}${s.appt.status === 'results-in' ? ', results in your record' : ''}`]
      : ['Appointment', apptLine(s.appt).replace(/\.$/, ''), ''],
  ].filter(Boolean);
  frame({
    eyebrow: 'What your doctor gets', title: 'Your numbers', back: () => doctorScreen(),
    body: `<section class="j-card j-facts">${rows.map(r => `<div><small>${esc(r[0])}</small><b>${esc(r[1])}</b>${r[2] ? `<small>${esc(r[2])}</small>` : ''}</div>`).join('')}</section>`,
    act: primary('Share with my doctor', 'send', 'data-share'),
  });
  on('[data-share]', () => shareDoctor());
}
function questionScreen(q) {
  if (!q) return doctorScreen();
  frame({
    title: q.topic, back: () => doctorScreen(),
    body: `<div data-deck><p class="j-q">“${esc(q.ask)}”</p><section class="j-card j-why"><b>Why it matters</b><p>${esc(q.why)}</p></section></div>`,
    act: `${link('Not yet', 'data-later')}${primary('I asked this', 'check', 'data-asked')}`,
  });
  on('[data-later]', () => doctorScreen());
  let busy = false;
  on('[data-asked]', async () => {
    if (busy) return; busy = true;
    const st = await note(ASKED_TAG, `Asked the doctor: ${q.ask}`, { id: q.id });
    doctorScreen();
    toast(st === 'saved' ? 'Marked as asked. Tell Leffy or your family what they said.' : 'Marked. Waiting to send.');
  });
}
async function shareDoctor() {
  const text = doctorText(canon || {});
  try {
    if (navigator.share) { await navigator.share({ title: 'For my doctor', text }); return; }
    await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message or email.');
  } catch (e) { if (e?.name !== 'AbortError') toast('Could not share from this phone.'); }
}

/* ---------- Medicines ---------- */
function medsScreen(page = 0) {
  current = () => medsScreen(page); app.dataset.tabroot = '1';
  const m = currentMeds(canon || {});
  const waiting = outbox.pending().some(x => x.action === 'medication');
  const rows = [...m.unconfirmed.map(x => ({ ...x, kind: 'unsure' })), ...m.current.map(x => ({ ...x, kind: 'current' }))];
  const row = (x, i) => {
    const [cls, stc, word, icon] = { current: ['tabl', 'ok', 'Taking', 'pill'], unsure: ['unsure', 'wait', 'Not sure yet', 'q'] }[x.kind];
    const detail = [x.dose, x.when].filter(Boolean).join(' · ') || '';
    return `<button class="j-row ${x.kind === 'unsure' ? 'flag' : ''}" data-m="${i}"><span class="j-ic ${cls}">${ic(icon, 's20')}</span><span class="j-tx"><b>${esc(x.name)}</b><small><span class="st ${stc}">${word}</span>${detail ? ' · ' + esc(detail) : ''}</small></span>${ic('chev', 's16 chev')}</button>`;
  };
  const stoppedRow = m.stopped.length ? `<button class="j-row stopped" data-stopped><span class="j-ic stop">${ic('stop', 's20')}</span><span class="j-tx"><b>Stopped</b><small>${esc(m.stopped.map(x => x.name).join(', '))}</small></span>${ic('chev', 's16 chev')}</button>` : '';
  const first = m.unconfirmed[0];
  const listEmpty = m.empty;
  const check = needsCheck(canon || {});
  const confirmedLine = m.confirmed ? `Checked ${fmtDate(melbDay(m.confirmed.ts))}` : m.updatedAt ? `Changed ${fmtDate(m.updatedAt)}` : '';
  const story = recordState() === 'none' ? [] : medFeel(canon || {});
  const storyRow = story.length ? `<button class="j-row" data-story><span class="j-ic bp">${ic('trend', 's20')}</span><span class="j-tx"><b>Changes and how I felt</b><small>${esc(feelLine(story.find(g => g.after.days) || story[0]))}</small></span>${ic('chev', 's16 chev')}</button>` : '';
  let act;
  if (recordState() === 'none') act = primary('Try again', 'send', 'data-reload');
  else if (m.empty) act = primary('Add a medicine I take', 'plus', 'data-addmed');
  else if (first) act = primary(`Check ${first.name.length > 18 ? 'this medicine' : first.name}`, 'q', 'data-first');
  else if (check) act = `${link('Add', 'data-addmed aria-label="Add a medicine I take"')}${primary('Yes, this list is right', 'check', 'data-right')}`;
  else act = primary('Add a medicine I take', 'plus', 'data-addmed');
  frame({
    eyebrow: waiting ? 'Waiting to send' : confirmedLine || 'What you take', title: 'Medicines', tabId: 'meds',
    body: recordState() === 'none' ? '<section class="j-card j-chart"><div class="j-empty-chart">Your medicines could not load right now. Try again in a moment.</div></section>'
      : listEmpty ? '<section class="j-card j-chart"><div class="j-empty-chart">No medicines are listed yet. Add the ones you take, as written on the box.</div></section>'
      : `<p class="j-note">Tap a medicine to change it.</p><section class="j-card j-page j-meds" aria-label="Medicine list" data-deck>${rows.map(row).join('')}${stoppedRow}${storyRow}</section>`,
    act,
  });
  onAll('[data-m]', b => medEdit(rows[+b.dataset.m]));
  on('[data-first]', () => medEdit({ ...first, kind: 'unsure' }));
  on('[data-addmed]', () => medPick());
  on('[data-story]', () => storyScreen(() => medsScreen()));
  on('[data-reload]', async () => { await load(); medsScreen(); });
  on('[data-stopped]', () => stoppedScreen());
  on('[data-right]', async () => {
    const st = await note(CONFIRM_TAG, 'MEDS: list is right', { meds: m.current.map(x => x.name), state: medState(canon) });
    medsScreen(page); toast(st === 'saved' ? 'Thanks. Saved.' : 'Thanks. Waiting to send.');
  });
}

function stoppedScreen() {
  const m = currentMeds(canon || {});
  frame({
    eyebrow: 'Kept in your history', title: 'Stopped', tabId: 'meds', back: () => medsScreen(),
    body: `<section class="j-card j-page j-meds">${m.stopped.slice(0, 4).map((x, i) => `<button class="j-row stopped" data-s="${i}"><span class="j-ic stop">${ic('stop', 's20')}</span><span class="j-tx"><b>${esc(x.name)}</b><small>${esc([x.dose, x.updated ? 'stopped ' + fmtDate(x.updated) : ''].filter(Boolean).join(' · '))}</small></span>${ic('chev', 's16 chev')}</button>`).join('')}</section>
      <p class="j-note">Tap one if you have started taking it again.</p>`,
  });
  onAll('[data-s]', b => medEdit({ ...m.stopped[+b.dataset.s], kind: 'stopped' }, { back: stoppedScreen }));
}

// Which medicine: picked, never typed, so there is one spelling of each
// everywhere. Choosing one opens it. from: the entry whose name was wrong.
function medPick(from = null) {
  frame({
    title: from ? 'Right name' : 'Add', tabId: 'meds', back: () => (from ? medEdit(from) : medsScreen()),
    body: `<div class="j-input"><label for="mn">${from ? `What is ${esc(from.name)} really?` : 'Which medicine?'}</label><select id="mn"><option value="">Choose a medicine</option>${MED_CATALOG.filter(([n]) => n !== from?.name).map(([n]) => `<option>${esc(n)}</option>`).join('')}</select></div>
      <p class="j-note">Look for the name in small print on the box. It may differ from the brand.</p>`,
  });
  $('#mn').onchange = e => {
    const name = e.target.value; if (!name) return;
    const m = currentMeds(canon || {});
    const has = [...m.unconfirmed, ...m.current, ...m.stopped].find(x => x.name === name);
    if (has && !from) return medEdit({ ...has, kind: { current: 'current', stopped: 'stopped' }[has.status] || 'unsure' }, { back: medPick });
    medEdit({ name, dose: strengthsOf(name).includes(from?.dose) ? from.dose : '', when: from?.when || '', kind: from ? 'rename' : 'new', previous: from }, { back: () => medPick(from) });
  };
}

// One medicine, one screen: tap what is different, then Save. Everything is
// a chip, so a new strength is two taps from the list.
const nb = s => String(s).replace(/(\d) (mg|mcg|IU)\b/g, '$1\u00a0$2'); // a strength never breaks across lines
const WHEN_SHORT = { 'Morning and evening': 'Morning and evening', 'Before a test or procedure': 'Before a test' };
const daysBack = n => melbDay(Date.now() - n * 86400000);
function medEdit(x, { back = () => medsScreen() } = {}) {
  const fresh = x.kind === 'new', rename = x.kind === 'rename';
  const was = { status: { current: 'current', stopped: 'stopped' }[x.kind] || '', dose: x.dose || '', when: x.when || '' };
  const v = { ...was, status: fresh || rename ? 'current' : was.status, from: '0' };
  // An older entry keeps what it already says as a choice of its own.
  const withOwn = (list, own) => (own && !list.includes(own) ? [...list, own] : [...list, '']);
  const doses = strengthsOf(x.name).length || was.dose ? withOwn(strengthsOf(x.name), was.dose) : [];
  const groups = [
    !fresh && !rename && ['status', 'Do you take it?', [['current', 'Yes'], ['stopped', 'I stopped'], ['unconfirmed', 'Not sure']]],
    doses.length && ['dose', 'Strength', doses.map(d => [d, d || NOT_SURE])],
    ['when', 'When', withOwn(MED_WHEN, was.when).map(w => [w, w ? WHEN_SHORT[w] || w[0].toUpperCase() + w.slice(1) : NOT_SURE])],
    fresh ? ['from', 'When did you start?', [['0', 'Today'], ['1', 'Yesterday'], ['3', '3 days ago'], ['7', 'A week ago'], ['14', '2 weeks ago'], ['listed', 'Longer ago']]]
      : !rename && ['from', 'Since when?', [['0', 'Today'], ['1', 'Yesterday'], ['3', '3 days ago'], ['7', 'A week ago'], ['14', '2 weeks ago'], ['fix', 'Fix a mistake']]],
  ].filter(Boolean);
  const chips = ([key, title, list]) => `<div class="j-group" role="group" aria-label="${esc(title)}" data-g="${key}"><p class="j-sec">${esc(title)}</p><div class="j-chips">${list.map(([k, l]) => `<button class="j-chipbtn" data-k="${key}" data-v="${esc(k)}" aria-pressed="${v[key] === k}">${esc(l)}</button>`).join('')}</div></div>`;
  frame({
    eyebrow: fresh ? 'New medicine' : rename ? 'Right name' : [{ current: 'Taking', stopped: 'Stopped' }[x.kind] || 'Not sure yet', x.dose, x.when].filter(Boolean).join(' · '), title: shortName(x.name), tabId: 'meds', back,
    body: `<div class="j-edit" data-deck>${groups.map(chips).join('')}</div>`,
    act: `${fresh || rename ? '' : link('Wrong name?', 'data-name')}${primary('Save', 'check', 'data-save')}`,
  });
  const inSheet = (canon?.medications || []).some(m => m.name === x.name && m.status !== 'superseded' && m.status !== 'removed');
  const stopping = () => v.status === 'stopped';
  const diff = () => fresh || rename || !inSheet || v.status !== (was.status || 'unconfirmed') || (!stopping() && (v.dose !== was.dose || v.when !== was.when));
  // Only the marks and the button change on a tap, so nothing moves.
  const paint = () => {
    app.querySelectorAll('[data-k]').forEach(b => {
      b.setAttribute('aria-pressed', String(v[b.dataset.k] === b.dataset.v));
      b.disabled = (stopping() && ['dose', 'when'].includes(b.dataset.k)) || (b.dataset.k === 'from' && !diff());
    });
    const s = $('[data-save]');
    s.disabled = !v.status;
    s.lastChild.textContent = diff() || !v.status ? 'Save' : 'No change';
  };
  app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { v[b.dataset.k] = b.dataset.v; navigator.vibrate?.(8); paint(); });
  paint();
  on('[data-name]', () => medPick(x));
  let busy = false;
  on('[data-save]', async () => {
    if (busy || !v.status) return; busy = true;
    // Nothing different: record that he looked, rather than an update the
    // sheet would ignore and nobody could see.
    if (!diff()) {
      const st = await note(MED_CHECK_TAG, `MED: still ${{ stopped: 'stopped', current: 'taking' }[v.status] || 'not sure about'} ${x.name}`, { name: x.name, status: v.status });
      medsScreen();
      return toast(st === 'saved' ? `Noted, no change to ${shortName(x.name)}.` : 'Noted here. Waiting to send.');
    }
    const all = fresh || rename || !inSheet;
    const p = {
      name: x.name, status: v.status, ...(fresh || rename ? {} : { existing: true }),
      ...(all || (!stopping() && v.dose !== was.dose) ? { dose: v.dose } : {}),
      ...(all || (!stopping() && v.when !== was.when) ? { frequency: v.when } : {}),
      ...(rename && x.previous?.from !== 'family-list' ? { previousName: x.previous.name } : {}),
      ...(v.from === 'fix' || rename ? { fix: true } : v.from === 'listed' ? { listed: true } : { on: daysBack(+v.from), ...(fresh ? { started: daysBack(+v.from) } : {}) }),
    };
    // A legacy time he left as it was ("daily") goes with the entry it came from.
    if (rename && p.frequency && !MED_WHEN.includes(p.frequency)) p.frequency = '';
    saveMed(p, { undo: undoFor(x, was, p, inSheet) });
  });
}
// The write that puts it back, or null where one save cannot.
function undoFor(x, was, p, inSheet) {
  if (p.previousName) return null;
  const same = { ...(p.on ? { on: p.on } : {}), ...(p.fix ? { fix: true } : {}), existing: true };
  if (!inSheet) return { name: p.name, status: 'removed', ...same };
  if (p.dose !== undefined && was.dose && inCatalog(x.name) && !strengthsOf(x.name).includes(was.dose)) return null;
  return { name: p.name, status: was.status || 'unconfirmed', ...(p.dose !== undefined ? { dose: was.dose } : {}), ...(p.frequency !== undefined ? { frequency: was.when } : {}), ...same };
}

// Save a change. The next screen shows at once: what changed, the whole list
// as it now stands, and one tap for how he feels, which is what a change is
// later compared with.
function saveMed(p, { undo = null } = {}) {
  const before = canon?.medications || [];
  const n = medLocal(canon ||= {}, p);
  store.set('canon', canon);
  const sending = send('medication', p).then(st => {
    if (st !== 'rejected') return st;
    // The server refused it: put the list back rather than show a change nobody has.
    canon.medications = before; canon.notes = (canon.notes || []).filter(x => x !== n);
    store.set('canon', canon);
    medsScreen(); toast("That didn't save. Try again.");
    return st;
  });
  const what = String(n?.text || '').split('\nDATA: ')[0].replace(/^MEDICINE CHANGE:\s*/, '').replace(/\. List now:[\s\S]*$/, '') || `${p.name} updated`;
  const shown = p.on === today() ? what.replace(/, from \d+ \w+$/, ', from today') : what;
  const list = currentMeds(canon).current;
  // A long list, or a small screen, carries on to the next page.
  const words = list.length ? list.map(medWords) : ['No medicines being taken'], per = innerWidth < 300 || innerHeight < 500 ? 1 : 4;
  const nowCards = []; for (let i = 0; i < words.length; i += per) nowCards.push(words.slice(i, i + per));
  const t0 = today();
  const askFeel = !p.fix && !(canon.notes || []).some(x => x.tag === TAGS.feeling && x.by === 'Kimon' && melbDay(x.tsUTC) === t0);
  frame({
    title: 'Saved', tabId: 'meds', back: () => medsScreen(),
    body: `<div data-deck class="j-edit"><section class="j-card j-change" role="status"><b class="j-medname">${esc(nb(shown))}</b><span class="by" data-savemsg>${ic('clock', 's16')}Saving…</span></section>
      ${nowCards.map((part, i) => `<section class="j-card j-now"><p class="j-sec">Your list now${i ? ', continued' : ''}</p>${part.map(m => `<p>${esc(nb(m))}</p>`).join('')}</section>`).join('')}
      ${askFeel ? `<div class="j-group"><p class="j-sec">How do you feel today?</p>${feelChips()}</div>` : ''}
      ${p.fix || p.listed ? '' : '<p class="j-note">Not your doctor\'s or pharmacist\'s idea? Let them know.</p>'}</div>`,
    act: `${undo ? link('Undo', 'data-undo') : ''}${primary('Done', '', 'data-done')}`,
  });
  sending.then(st => { const el = $('[data-savemsg]'); if (el) el.innerHTML = st === 'saved' ? `${ic('check', 's16')}Saved with today's list. Your family can see it.` : st === 'unsafe' ? 'Not saved. Tell your family directly.' : `${ic('phoneoff', 's16')}Kept on this phone. It sends by itself.`; });
  on('[data-done]', () => medsScreen());
  on('[data-undo]', async () => { medLocal(canon, undo); store.set('canon', canon); medsScreen(); const st = await send('medication', undo); toast(st === 'saved' ? 'Put back as it was.' : 'Put back here. Waiting to send.'); });
  wireFeel(() => medsScreen());
}

/* ---------- how he feels, in one tap ---------- */
const feelChips = () => `<div class="j-chips">${FEELINGS.map(([k, l]) => `<button class="j-chipbtn" data-feelnow="${k}">${esc(l)}</button>`).join('')}</div>`;
function wireFeel(next) {
  let busy = false;
  onAll('[data-feelnow]', async b => {
    if (busy) return; busy = true;
    const [k, l] = FEELINGS.find(f => f[0] === b.dataset.feelnow);
    b.setAttribute('aria-pressed', 'true'); navigator.vibrate?.(10);
    const saving = note(TAGS.feeling, `FEELING: ${l.toLowerCase()}`, { feel: k });
    // Not good: what is happening, through the same red-flag questions as always.
    if (k === 'poor') return logSymptom();
    next();
    const st = await saving;
    toast(st === 'saved' ? 'Thanks. Saved.' : 'Thanks. Waiting to send.');
  });
}

/* ---------- his changes, and how he felt around them ---------- */
let storyBack = () => medsScreen();
function storyScreen(back) {
  if (back) storyBack = back;
  app.dataset.tabroot = '';
  const all = medFeel(canon || {}), strip = feelStrip(canon || {});
  const laneH = 26, T = 26, H = T + Math.max(1, strip.lanes.length) * laneH + 22;
  const said = `${strip.marks.map(m => `Change ${m.n}, ${fmtDate(m.day)}: ${m.title}`).join('. ')}. ${strip.lanes.map(l => `${l.label} noted on ${l.days.map(d => fmtDate(d.day)).join(', ')}`).join('. ')}`;
  frame({
    title: 'How I felt', tabId: 'meds', back: () => storyBack(),
    body: `<div class="j-pics" data-deck>
      <section class="j-card j-strip"><div class="j-chart-h"><b>Changes and symptoms</b></div><svg height="${H}" data-strip role="img" aria-label="${esc(said)}"></svg>
        <div class="j-legend"><span><i style="background:var(--ink)"></i>Medicine change</span><span><i style="background:var(--accent)"></i>A day you noted it</span></div></section>
      ${all.map((g, i) => `<button class="j-card j-row j-storyrow" data-g="${i}"><span class="j-num">${all.length - i}</span><span class="j-tx"><b>${esc(nb(g.title))}</b><small>${esc(fmtDate(g.day))} · ${esc(feelLine(g))}</small></span>${ic('chev', 's16 chev')}</button>`).join('')}
    </div>`,
    act: primary('Note how I feel', 'plus', 'data-feel'),
  });
  // Drawn at the card's real size, so text and dots never stretch.
  const svg = $('[data-strip]'), W = Math.max(200, Math.round(svg.getBoundingClientRect().width)), LW = 100;
  const x = f => LW + 8 + f * (W - LW - 16);
  // Numbers over their lines; two changes close together sit side by side.
  let lastX = -99;
  const marks = strip.marks.map(m => { const at = x(m.x), tx = Math.max(at, lastX + 20); lastX = tx; return `<line x1="${at}" x2="${at}" y1="${T - 6}" y2="${H - 20}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="3 3"/><circle cx="${tx}" cy="10" r="9" fill="var(--ink)"/><text x="${tx}" y="14" text-anchor="middle" style="fill:var(--card);font-weight:650">${m.n}</text>`; }).join('');
  const lanes = strip.lanes.length ? strip.lanes.map((l, i) => { const y = T + i * laneH + laneH / 2; return `<line x1="${LW}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="0" y="${y + 4}">${esc(l.label)}</text>${l.days.map(d => `<circle cx="${x(d.x)}" cy="${y}" r="5" fill="var(--accent)" stroke="var(--card)" stroke-width="2"><title>${esc(`${l.label}, ${fmtDate(d.day)}`)}</title></circle>`).join('')}`; }).join('')
    : `<text x="0" y="${T + laneH / 2 + 4}">No symptoms noted</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `${lanes}${marks}<text x="${LW + 8}" y="${H - 2}">${esc(fmtDate(strip.from))}</text><text x="${W}" y="${H - 2}" text-anchor="end">Today</text>`;
  onAll('[data-g]', b => storyOne(all[+b.dataset.g]));
  on('[data-feel]', () => feelingScreen(() => storyScreen()));
}
// One change: the days before beside the days after.
function storyOne(g) {
  const cell = (n, of) => (of ? `${n || 'No'} day${n === 1 ? '' : 's'}` : 'None yet');
  const mood = s => (s.good + s.ok + s.poor ? [s.good && `${s.good} good`, s.ok && `${s.ok} so-so`, s.poor && `${s.poor} not good`].filter(Boolean).join(', ') : 'Not noted');
  const rows = [
    ...g.symptoms.filter(s => s.id !== 'poor').map(s => [s.label, cell(s.before, g.before.days), cell(s.after, g.after.days), TREND_WORDS[s.trend] || '']),
    ['How you felt', mood(g.before), mood(g.after), ''],
    ['Blood pressure', g.before.bp ? `${g.before.bp.sys}/${g.before.bp.dia}` : 'Too few', g.after.bp ? `${g.after.bp.sys}/${g.after.bp.dia}` : 'Too few', 'Average at home'],
  ];
  const table = part => `<table class="j-card j-cmp"><thead><tr><td></td><th scope="col">${g.before.days} day${g.before.days === 1 ? '' : 's'} before</th><th scope="col">${g.after.days} day${g.after.days === 1 ? '' : 's'} after</th></tr></thead><tbody>${part.map(r => `<tr><th scope="row">${esc(r[0])}${r[3] ? `<small>${esc(r[3])}</small>` : ''}</th><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table>`;
  const parts = []; for (let i = 0; i < rows.length; i += 4) parts.push(rows.slice(i, i + 4));
  const cut = [g.cut.before && 'an earlier change came first', g.cut.after && 'another change followed'].filter(Boolean).join(', and ');
  frame({
    eyebrow: 'Before and after', title: fmtDate(g.day), tabId: 'meds', back: () => storyScreen(),
    body: `<div class="j-pics" data-deck><p class="j-q">${esc(nb(g.words))}</p>${parts.map(table).join('')}
      <p class="j-note">${g.early ? 'Early days. ' : ''}${cut ? `These days are fewer: ${cut}. ` : ''}${esc(CAVEAT)}</p></div>`,
    act: primary('Note how I feel', 'plus', 'data-feel'),
  });
  on('[data-feel]', () => feelingScreen(() => storyOne(g)));
}

/* ---------- quick questions: one tap each ---------- */
// Loose ends in his record only he can settle (quick-checks.js). One per
// screen; a tap saves it and moves on. "Skip for now" hides them until tomorrow.
function quickDue() {
  if (recordState() === 'none' || store.get('quickSkip', '') === today()) return null;
  return todaysQuestion(canon || {});
}
// The check-in in a week without one, else the quick question (quick-checks.js).
function todaySlot() {
  if (recordState() === 'none') return null;
  return todaysSlot(canon || {}, new Date(), { checkSkipped: store.get('checkSkip', '') === today(), quickSkipped: store.get('quickSkip', '') === today() });
}
function applyLocal(action, p) {
  canon ||= {};
  if (action === 'medication') medLocal(canon, p);
  if (action === 'gap') { const g = (canon.gaps || []).find(x => x.id === p.id); if (g) g.status = p.status; }
  if (action === 'question') { const q = (canon.questions || []).find(x => x.id === p.id); if (q) Object.assign(q, { status: p.status, answer: p.answer }); }
  if (action === 'profile') (canon.profile ||= {})[p.key] = p.value;
  store.set('canon', canon);
}
// One question a day. Answering it, or skipping, returns to Today.
function quickFlow() {
  app.dataset.tabroot = '';
  const c = quickDue();
  if (!c) return todayScreen();
  frame({
    eyebrow: "Today's quick question", title: c.title, tabId: 'today',
    body: c.grid
      ? `<p class="j-q">${esc(c.q)}</p><div class="j-grid">${c.opts.map(o => `<button class="j-opt" data-o="${esc(o.k)}">${esc(o.label)}</button>`).join('')}</div>`
      : `<p class="j-q">${esc(c.q)}</p><div class="j-opts">${c.opts.map(o => `<button class="j-opt" data-o="${esc(o.k)}"><span class="j-dot"></span>${esc(o.label)}</button>`).join('')}</div>`,
    act: link('Skip for now', 'data-skip'),
  });
  on('[data-skip]', () => { store.set('quickSkip', today()); todayScreen(); });
  let busy = false;
  onAll('[data-o]', async b => {
    if (busy) return; busy = true;
    b.setAttribute('aria-checked', 'true');
    const o = c.opts.find(x => x.k === b.dataset.o);
    for (const w of o.writes) {
      if (w.note) { await note(w.note.tag, w.note.summary, w.note.data); continue; }
      applyLocal(w.action, w.payload);
      const st = await send(w.action, w.payload);
      if (st === 'rejected') { busy = false; return toast("That didn't save. Try again."); }
    }
    const n = quickNote(c, o);
    const st = await note(n.tag, n.summary, n.data);
    // Worse since a change: straight to what is happening, with its red flags.
    if (o.then === 'symptom') return logSymptom();
    // "I have the results": straight to the photo, so the result is in his record.
    if (o.then === 'photo') return resultsNext(st);
    todayScreen();
    toast(o.say || (st === 'saved' ? 'Thanks. Your family and Leffy can see it.' : 'Thanks. Waiting to send.'), o.say ? 6000 : 3200);
  });
}

// After "Yes, I have them": one calm step to put them in his record.
function resultsNext(st) {
  frame({
    eyebrow: st === 'saved' ? 'Saved' : 'Waiting to send', title: 'Your results', tabId: 'today',
    body: `<p class="j-q">Take a photo of the letter or report. It goes into your record for your family and Leffy.</p>`,
    act: `${link('Later', 'data-later')}${primary('Photo of the results', 'cam', 'data-photo')}`,
  });
  on('[data-later]', () => todayScreen());
  on('[data-photo]', () => photoResult());
}

/* ---------- urgent help: the existing red-flag rules ---------- */
// A calm way in: the weekly check-in, or noting a symptom. Both use the
// existing red-flag rules; nothing here says he is unwell.
function feelingScreen(from = null) {
  const back = typeof from === 'function' ? from : () => healthScreen();
  app.dataset.tabroot = '';
  const lastCheck = (canon?.notes || []).filter(n => n.tag === TAGS.check).map(n => n.tsUTC).sort().pop();
  const due = !lastCheck || Date.now() - new Date(lastCheck).getTime() > 6 * 86400000;
  const askFeel = !(canon?.notes || []).some(n => n.tag === TAGS.feeling && n.by === 'Kimon' && melbDay(n.tsUTC) === today());
  frame({
    title: 'Feeling', tabId: 'health', back,
    body: `${askFeel ? `<div class="j-group"><p class="j-sec">How do you feel today?</p>${feelChips()}</div>` : ''}<section class="j-card j-page">
        <button class="j-row" data-check><span class="j-ic unsure">${ic('body', 's20')}</span><span class="j-tx"><b>Weekly check-in</b><small>${due ? 'Due · five quick questions' : 'Done this week'}</small></span>${ic('chev', 's16 chev')}</button>
        <button class="j-row" data-log><span class="j-ic bp">${ic('q', 's20')}</span><span class="j-tx"><b>Note a symptom</b><small>Anything you noticed</small></span>${ic('chev', 's16 chev')}</button>
        ${medFeel(canon || {}).length ? `<button class="j-row" data-story><span class="j-ic tabl">${ic('trend', 's20')}</span><span class="j-tx"><b>Medicine changes</b><small>And how you felt around them</small></span>${ic('chev', 's16 chev')}</button>` : ''}
      </section>`,
  });
  on('[data-story]', () => storyScreen(() => feelingScreen(from)));
  wireFeel(back);
  on('[data-check]', () => bodyCheck());
  on('[data-log]', () => logSymptom());
}

function logSymptom() {
  const log = {};
  const step1 = () => {
    frame({
      eyebrow: '', title: 'Symptoms', tabId: 'health', back: () => feelingScreen(),
      body: `<p class="j-q">What's happening?</p><div class="j-grid">${SYMPTOMS.map(s => `<button class="j-opt${s.id === 'other' ? ' wide' : ''}" data-s="${s.id}">${esc(s.label)}</button>`).join('')}<button class="j-opt wide fine" data-fine>I'm feeling fine</button></div>`,
    });
    onAll('[data-s]', b => { log.symptom = b.dataset.s; step2(); });
    // Nothing is saved: he just looked, or he feels fine.
    on('[data-fine]', () => healthScreen());
  };
  const lbl = () => SYMPTOMS.find(s => s.id === log.symptom).label;
  const pickStep = (title, list, key, next, backTo) => {
    frame({
      eyebrow: lbl(), title: 'Symptoms', tabId: tab, unwell: true, back: backTo,
      body: `<p class="j-q">${esc(title)}</p><div class="j-opts">${list.map(([v, l]) => `<button class="j-opt" data-v="${v}"><span class="j-dot"></span>${esc(l)}</button>`).join('')}</div>`,
    });
    onAll('[data-v]', b => { log[key] = b.dataset.v; next(); });
  };
  const step2 = () => pickStep('When did it start?', WHEN, 'when', step3, step1);
  const step3 = () => pickStep('How bad is it?', SEVERITY, 'severity', step4, step2);
  // One tap per question: what he was doing and how long it lasted. Speaking
  // stays as an option, never required. No typing.
  const DOING = ['Resting', 'Walking', 'Stairs or a hill', 'After eating', 'Just got up'];
  const LASTED = ['Seconds', 'A few minutes', 'Over 15 minutes', 'Still going'];
  const step4 = () => {
    const pick = { doing: '', lasted: '' }, said = { text: '' };
    const save = () => {
      log.note = [pick.doing, pick.lasted && `lasted ${pick.lasted.toLowerCase()}`, said.text.trim()].filter(Boolean).join('; ');
      log.level = symptomLevel(log);
      const w = WHEN.find(x => x[0] === log.when)[1], sev = SEVERITY.find(x => x[0] === log.severity)[1];
      // Show what to do first; the save happens alongside and never delays it.
      const saving = note(TAGS.symptom, `SYMPTOM: ${lbl()}, ${w.toLowerCase()}, ${sev.toLowerCase()}${log.note ? '. ' + log.note : ''}`, log);
      result(log.level, saving);
    };
    const chips = (key, list) => `<div class="j-chips">${list.map(c => `<button class="j-chipbtn" aria-pressed="${pick[key] === c}" data-k="${key}" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`;
    const draw = () => {
      frame({
        eyebrow: lbl(), title: 'Symptoms', tabId: tab, unwell: true, back: step3,
        body: `<p class="j-sec">What were you doing?</p>${chips('doing', DOING)}
          <p class="j-sec">How long did it last?</p>${chips('lasted', LASTED)}
          ${said.text ? `<section class="j-card j-msg mine"><b>You said</b><span>${esc(said.text)}</span></section>` : ''}`,
        act: `<button class="j-esc" data-mic aria-pressed="false">${ic('mic', 's20')}<span>Speak</span></button>${primary(pick.doing || pick.lasted || said.text ? 'Save' : 'Skip and save', 'check', 'data-save')}`,
      });
      app.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; pick[k] = pick[k] === b.dataset.v ? '' : b.dataset.v; draw(); });
      let busy = false;
      on('[data-save]', () => { if (busy) return; busy = true; save(); });
      wireMic($('[data-mic]'), { get value() { return said.text; }, set value(v) { said.text = v; draw(); } });
    };
    draw();
  };
  step1();
}

// What to do next, for him in Melbourne (he can dial these numbers).
function result(level, saving = null) {
  const entry = saving && lastNote && REMOVABLE.includes(lastNote.tag) ? lastNote : null;
  const msg = {
    emergency: ['Call 000 now', 'Ask for an ambulance. Sit or lie down and stop what you are doing. Unlock the front door. Do not drive.'],
    urgent: ['Get checked today', 'Call your GP for a same-day appointment, or the free Virtual ED video doctor. If it gets worse, call 000.'],
    soon: ['Thanks for telling us', 'Mention it to your GP this week. Your family will keep an eye on it too.'],
    routine: ['Thanks, all noted', 'Nothing worrying in that. Keep going.'],
  }[level];
  const cls = level === 'emergency' ? '' : level === 'urgent' ? 'urgent' : 'calm';
  const act = level === 'emergency' ? `<a class="btn primary danger" data-primary href="tel:000">${ic('phone', 's20')}Call 000</a>`
    : level === 'urgent' ? `<a class="j-esc" href="https://www.vved.org.au" target="_blank" rel="noopener">Virtual ED</a><a class="btn primary" data-primary href="tel:1300606024">${ic('phone', 's20')}Nurse on call</a>`
      : primary('Back to today', '', 'data-home');
  frame({
    eyebrow: '', title: 'Next', tabId: tab, unwell: level === 'emergency' || level === 'urgent',
    back: () => todayScreen(),
    body: `<section class="j-card j-em ${cls}" role="${level === 'emergency' || level === 'urgent' ? 'alert' : 'status'}"><span class="j-ic">${ic(level === 'emergency' || level === 'urgent' ? 'phone' : 'check', 's20')}</span><div><h2>${esc(msg[0])}</h2><p>${esc(msg[1])}</p></div></section>
      <p class="j-note" data-savemsg>${saving ? 'Saving…' : ''}</p>
      ${saving && entry ? '<button class="j-esc" data-undo style="align-self:flex-start">Saved by mistake? Remove it</button>' : ''}`,
    act,
  });
  on('[data-home]', () => todayScreen());
  on('[data-undo]', () => {
    frame({
      title: 'Remove', tabId: tab, back: () => result(level, saving),
      body: '<section class="j-card j-change"><span class="lbl">Remove this entry?</span><div class="by">It was saved by mistake. Your family and Leffy won\'t see it.</div></section>',
      act: primary('Yes, remove it', '', 'data-yes'),
    });
    let busy = false;
    on('[data-yes]', async () => {
      if (busy) return; busy = true;
      const st = await removeNote(entry);
      todayScreen(); toast(st === 'saved' ? 'Removed.' : 'Removed. Waiting to send.');
    });
  });
  if (saving) saving.then(st => { const el = $('[data-savemsg]'); if (el) el.textContent = st === 'saved' ? 'Saved. Your family can see it.' : st === 'unsafe' ? 'Not saved. Tell your family directly.' : "Kept on this phone. Your family can't see it until it sends."; });
}

/* ---------- weekly body check ---------- */
// from 'today': started from Today's slot, so back returns there and the
// first question offers "Not today".
function bodyCheck({ from = 'health' } = {}) {
  const answers = {}; let i = 0;
  const step = () => {
    const q = BODY_CHECK[i];
    frame({
      eyebrow: `Question ${i + 1} of ${BODY_CHECK.length}`, title: 'Check-in', tabId: from === 'today' ? 'today' : 'health',
      back: () => (i === 0 ? (from === 'today' ? todayScreen() : feelingScreen()) : (i--, step())),
      act: from === 'today' && i === 0 ? link('Not today', 'data-notnow') : '',
      body: `<p class="j-note">Question ${i + 1} of ${BODY_CHECK.length} · last 7 days</p><p class="j-q">${esc(q.q)}</p>
        <div class="j-opts">${q.opts.map(([v, l]) => `<button class="j-opt" data-a="${v}"><span class="j-dot"></span>${esc(l)}</button>`).join('')}<button class="j-opt" data-a="unsure"><span class="j-dot"></span>Not sure</button></div>`,
    });
    on('[data-notnow]', () => { store.set('checkSkip', today()); todayScreen(); });
    onAll('[data-a]', async b => {
      answers[q.id] = b.dataset.a; navigator.vibrate?.(10);
      if (++i < BODY_CHECK.length) return step();
      const level = checkLevel(answers);
      const text = BODY_CHECK.map(x => `${x.id}: ${(x.opts.find(o => o[0] === answers[x.id]) || [, 'not sure'])[1].toLowerCase()}`).join('; ');
      result(level, note(TAGS.check, `BODY CHECK: ${text}`, { answers, level }));
    });
  };
  step();
}

/* ---------- tell the family ---------- */
// One tap sends a ready message; or speak and send what he said. No typing.
const TALK_CHIPS = ['All good today', 'Went for my walk', 'A bit tired today', 'Call me when you can', 'Thinking of you', 'Saw the doctor today'];
function talk() {
  app.dataset.tabroot = '';
  const n = canon ? pendingNudge(canon) : null;
  if (n) note(TAGS.seen, 'Seen the nudge ♥');
  const from = n ? (/^(app|)$/i.test(n.from) ? 'Family' : n.from) : '';
  const said = { text: '' };
  // One tap: back to Today at once; the send finishes in the background.
  const sendIt = (text, btn) => {
    btn?.setAttribute('aria-pressed', 'true');
    const sending = note(TAGS.talk, `KIMON SAYS: ${text}`);
    todayScreen(); toast('Sending…', 20000);
    sending.then(st => { toast(st === 'saved' ? 'Sent to the family ♥' : "Kept on this phone. It sends by itself."); rerender(); });
  };
  const draw = () => {
    frame({
      eyebrow: n ? `Message from ${from}` : 'Send to your family', title: 'Family', tabId: 'today', back: () => todayScreen(),
      body: `${n ? `<section class="j-card j-msg"><b>${esc(from)}</b><span>${esc(n.text)}</span></section>` : ''}
        ${said.text ? `<section class="j-card j-msg mine"><b>You said</b><span>${esc(said.text)}</span></section>`
          : `<div class="j-grid">${TALK_CHIPS.map((c, i) => `<button class="j-opt" data-c="${i}">${esc(c)}</button>`).join('')}</div>`}`,
      act: said.text ? `${link('Say it again', 'data-again')}${primary('Send', 'send', 'data-send')}`
        : `<button class="btn primary" data-primary data-mic aria-pressed="false">${ic('mic', 's20')}<span>Speak a message</span></button>`,
    });
    let busy = false;
    onAll('[data-c]', b => { if (busy) return; busy = true; sendIt(TALK_CHIPS[+b.dataset.c], b); });
    on('[data-send]', () => { if (busy) return; busy = true; sendIt(said.text); });
    on('[data-again]', () => { said.text = ''; draw(); });
    wireMic($('[data-mic]'), { get value() { return said.text; }, set value(v) { said.text = v; draw(); } });
  };
  draw();
}

/* ---------- photo of a result ---------- */
// Upload with real progress: XHR reports the bytes sent, so the steps show
// what is actually happening, not a timer.
function postPhoto(body, onSent) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/photo'); x.withCredentials = true; x.timeout = 70000;
    x.setRequestHeader('content-type', 'application/json');
    x.upload.onprogress = e => { if (e.lengthComputable) onSent(e.loaded / e.total); };
    x.upload.onload = () => onSent(1);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch { /* not JSON */ } resolve({ status: x.status, ok: x.status >= 200 && x.status < 300, json: j }); };
    x.onerror = () => reject(new Error(''));
    x.ontimeout = () => reject(new Error('That took too long. Try again.'));
    x.send(body);
  });
}
const lf = () => `<span class="j-leffy" aria-hidden="true">${leffySvg()}</span>`;

// Add a document (Krish, 7 Dec 2026): a photo of a result, a screenshot of
// his health app, or a PDF, chosen on the phone; or an email he forwards to
// his own address for Beside (read by api/inbox.js, checked by him before it
// is saved).
function addDocScreen() {
  app.dataset.tabroot = '';
  frame({
    eyebrow: 'Photo, screenshot or PDF', title: 'Add a document', tabId: 'health', back: () => healthScreen(),
    body: `<div data-deck><section class="j-card j-adddoc"><b>A result, a letter or your health app</b><p>Take a photo, or choose a screenshot or PDF on your phone. Leffy reads it, and you check it before it is saved.</p></section>
      ${inboxAddress ? `<section class="j-card j-adddoc"><b>Got it by email?</b><p>Forward the email from your own address to:</p><p class="j-addr" data-addr>${esc(inboxAddress)}</p><button type="button" class="sh-sbtn" data-copy>Copy the address</button></section>` : ''}</div>`,
    act: primary('Add a photo or file', 'cam', 'data-pick'),
  });
  on('[data-pick]', async () => { const f = await pickPhoto({ documents: true }); if (f) photoResult(f); });
  on('[data-copy]', async () => {
    try { await navigator.clipboard.writeText(inboxAddress); toast('Copied. Paste it into the To line.'); }
    catch { const r = document.createRange(); r.selectNodeContents($('[data-addr]')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); toast('Selected. Tap Copy.'); }
  });
}

async function photoResult(given = null) {
  const file = given || await pickPhoto({ camera: true });
  if (!file) return;
  const pdf = isPdf(file);
  let img;
  const STEPS = [pdf ? 'Sending your document' : 'Sending your photo', 'Reading the page', 'Checking your record'];
  const reading = () => frame({
    title: 'Reading', tabId: 'health', back: () => healthScreen(),
    body: `<section class="j-card j-reading">${img?.thumb ? `<img src="${img.thumb}" alt="Your photo">` : '<div class="j-reading-ph"></div>'}<div class="j-scan" aria-hidden="true"></div></section>
      <div class="j-steps" role="status" aria-live="polite">${STEPS.map((t, i) => `<div class="j-step-line" data-st="${i}"><span class="j-tick"></span><span>${t}</span><em data-pc="${i}"></em></div>`).join('')}</div>`,
  });
  const mark = n => app.querySelectorAll('[data-st]').forEach(el => { const i = +el.dataset.st; el.classList.toggle('done', i < n); el.classList.toggle('now', i === n); });
  let out;
  try {
    img = pdf ? await readPdf(file) : await shrink(file);
    reading(); mark(0);
    const r = await postPhoto(JSON.stringify({ image: { data: img.data, type: img.type } }), f => {
      const pc = $('[data-pc="0"]'); if (pc) pc.textContent = f < 1 ? `${Math.round(f * 100)}%` : '';
      if (f >= 1) mark(1);
    });
    if (r.status === 401) return toLogin();
    out = r.json || {};
    if (!r.ok || !out.ok) throw new Error(out.error || '');
    mark(2); await new Promise(res => setTimeout(res, 450)); mark(3);
  } catch (e) {
    frame({ title: 'Photo', tabId: 'health', back: () => healthScreen(), body: `<p class="j-note">Couldn't read that. ${esc(e.message || 'Try again in good light, with the whole page in the photo.')}</p>`, act: primary('Take it again', 'cam', 'data-again') });
    return on('[data-again]', photoResult);
  }
  reviewRead(out, { readId: newOpId() });
}

// Check what was read, then save it: the same steps for a photo he took and
// for a document he forwarded by email (inbox: { id } settles it on save).
function reviewRead(out, { readId, inbox = null }) {
  const back = () => (inbox ? todayScreen() : healthScreen());
  const what = inbox ? 'document' : 'photo';
  const rows = out.results || [];
  const fresh = rows.map((x, i) => ({ ...x, i })).filter(x => !x.duplicate);
  const picked = new Set(fresh.map(x => x.i));
  const leffyCard = (cls = '') => (out.summary || out.meaning) ? `<section class="j-card j-lcard ${cls}">${lf()}<div><b>${esc(out.summary || 'Your result')}</b>${out.meaning ? `<p>${esc(out.meaning)}</p>` : ''}</div></section>` : '';
  // Pages: row index ranges, measured from each row's real height on first draw.
  let page = 0, pages = null;
  const draw = () => {
    const [start, end] = pages ? pages[page] : [0, rows.length], n = end - start;
    const shown = rows.slice(start, start + n);
    frame({
      title: !rows.length ? 'No results' : fresh.length ? 'Check' : 'Already saved', tabId: inbox ? 'today' : 'health', back,
      body: `${leffyCard('tight')}${rows.length ? `<section class="j-card">${shown.map(x => { const k = rows.indexOf(x); return `<label class="j-check ${x.duplicate ? 'dup' : ''}"><input type="checkbox" data-r="${k}" ${x.duplicate ? 'disabled' : picked.has(k) ? 'checked' : ''}><span><b>${esc(x.test)}: ${esc(x.result)}</b><small>${esc(fmtDate(x.date, { year: true }) || x.date)}${x.duplicate ? ' · already saved' : x.dateGuessed ? ' · no date on the paper' : ''}</small></span></label>`; }).join('')}</section>
        <p class="j-note">${out.unreadable ? `Couldn't read: ${esc(out.unreadable)}` : fresh.length ? 'Untick anything that is wrong' : 'Nothing new to save'}</p>`
        : `<p class="j-note">Nothing on that ${what} looked like a test result.</p>`}`,
      act: `${inbox ? link('Set aside', 'data-aside') : ''}${fresh.length ? primary(`Save ${picked.size} to my record`, 'check', `data-save ${picked.size ? '' : 'disabled'}`)
        : inbox ? primary('Done', 'check', 'data-aside') : primary('Take another photo', 'cam', 'data-again')}`,
      pages: pages && pages.length > 1 ? { n: pages.length, page, go: k => { page = k; draw(); } } : null,
    });
    // Never scroll: if every row does not fit, page them by real row height.
    if (!pages && rows.length > 1) {
      const main = $('.sh-content'), over = main.scrollHeight - main.clientHeight;
      if (over > 1) {
        const hs = [...app.querySelectorAll('.j-check')].map(el => el.getBoundingClientRect().height);
        const room = hs.reduce((a, h) => a + h, 0) - over;
        pages = []; let from = 0, used = 0;
        hs.forEach((h, i) => { if (i > from && used + h > room) { pages.push([from, i]); from = i; used = 0; } used += h; });
        pages.push([from, hs.length]);
        return draw();
      }
      pages = [[0, rows.length]];
    }
    app.querySelectorAll('[data-r]').forEach(c => c.onchange = () => { c.checked ? picked.add(+c.dataset.r) : picked.delete(+c.dataset.r); draw(); });
    on('[data-prev]', () => { page--; draw(); });
    on('[data-next]', () => { page++; draw(); });
    on('[data-again]', photoResult);
    // Set aside: not for his record (or nothing new); it stops waiting.
    on('[data-aside]', async () => {
      if (inbox) await note(INBOX_DONE, 'DOCUMENT SET ASIDE', { id: inbox.id, saved: false });
      todayScreen();
    });
    let busy = false;
    on('[data-save]', async () => {
      if (busy) return; busy = true;
      const picks = [...picked].sort((a, b) => a - b).map(k => ({ k, x: rows[k] }));
      const sts = [];
      // Each write carries an id made from this read, so a retry never doubles a row.
      for (const { k, x } of picks) {
        ((canon ||= {}).testResults ||= []).push({ date: x.date, test: x.test, result: x.result, lab: x.lab, notes: x.notes, source: 'Kimon', local: true });
        sts.push(await send('testResult', { date: x.date, test: x.test, result: x.result, lab: x.lab, notes: x.notes }, `${inbox ? 'inbox' : 'photo'}-${readId}-${k}`));
      }
      // What Leffy told him goes in the record too, for the family and Leffy.
      if (out.meaning) {
        const data = { summary: out.summary, meaning: out.meaning, askNext: out.askNext || '', urgency: out.urgency || 'routine', tests: picks.map(p => p.x.test) };
        const text = noteText(`${inbox ? 'Document from email' : 'Photo of a result'}: ${out.summary || picks.map(p => p.x.test).join(', ')} Leffy: ${out.meaning}`, data);
        addNoteLocal(RESULT_TAG, text);
        sts.push(await send('note', { text, tag: RESULT_TAG }, `${inbox ? 'inbox' : 'photo'}-${readId}-note`));
      }
      if (inbox) {
        const text = noteText('DOCUMENT SAVED', { id: inbox.id, saved: true, rows: picks.length });
        addNoteLocal(INBOX_DONE, text);
        sts.push(await send('note', { text, tag: INBOX_DONE }, `inbox-${readId}-done`));
      }
      store.set('canon', canon);
      photoSaved(out, picks.map(p => p.x), sts.every(s => s === 'saved') ? 'saved' : sts.includes('unsafe') ? 'unsafe' : 'queued', inbox);
    });
  };
  draw();
}
// After saving: what was saved, what it means, and what to ask next.
function photoSaved(out, saved, st, inbox = null) {
  if (out.urgency === 'emergency') return result('emergency');
  const ok = st === 'saved';
  const flag = { urgent: ['Talk to your doctor about this today', 'Call your cardiologist\'s rooms or your GP today and go over this report.'], soon: ['Go over this with your doctor soon', 'Ask your cardiologist or GP about this report this week.'] }[out.urgency];
  const names = saved.map(x => x.test);
  const what = `${saved.length} result${saved.length === 1 ? '' : 's'} saved: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}`;
  frame({
    eyebrow: inbox ? 'Document from your email' : 'Photo of a result', title: ok ? 'Saved' : 'On this phone', tabId: inbox ? 'today' : 'health',
    body: `<section class="j-card j-done"><span class="seal ${ok ? '' : 'wait'}">${ic(ok ? 'check' : 'phoneoff')}</span><div><b>${ok ? 'In your record' : "Kept on this phone. It sends by itself when you're online."}</b><small>${esc(what)}</small></div></section>
      ${out.meaning || flag ? `<section class="j-card j-lcard">${lf()}<div><b>What it means</b>${out.meaning ? `<p>${esc(out.meaning)}</p>` : ''}${flag ? `<p class="j-flag ${out.urgency}"><b>${esc(flag[0])}.</b> ${esc(flag[1])}</p>` : ''}</div></section>` : ''}
      ${out.askNext ? `<button class="j-card j-row short" data-ask><span class="j-ic unsure">${ic('q', 's20')}</span><span class="j-tx"><b>Ask your doctor</b><small>${esc(out.askNext)}</small></span>${ic('chev', 's16 chev')}</button>` : ''}`,
    act: `${link('Ask Leffy more', 'data-leffy')}${primary('Done', 'check', 'data-done')}`,
  });
  // Never scroll: on a short screen, Leffy's words are trimmed to fit (the
  // full text is in his record and in Ask Leffy).
  const main = $('.sh-content');
  if (main.scrollHeight > main.clientHeight + 1) main.classList.add('tight');
  if (main.scrollHeight > main.clientHeight + 1) main.classList.add('tighter');
  on('[data-done]', () => (inbox ? todayScreen() : healthScreen()));
  on('[data-ask]', () => doctorScreen());
  on('[data-leffy]', () => location.assign('/?full=1&leffy=1'));
}

function wireMic(btn, ta) {
  if (!btn) return;
  if (!canRecord()) { btn.hidden = true; return; }
  let h = null, timer = 0;
  const label = t => { const sp = btn.querySelector('b span') || btn.querySelector('span'); if (sp) sp.textContent = t; };
  btn.onclick = async () => {
    if (btn.dataset.busy) return;
    if (!h) {
      try { h = await startRecording({ onAutoStop: () => btn.click() }); } catch { toast('The microphone is blocked. Type instead.'); return; }
      btn.setAttribute('aria-pressed', 'true');
      timer = setInterval(() => label('Stop ' + fmtTime(h.elapsed())), 250);
      return;
    }
    clearInterval(timer); btn.setAttribute('aria-pressed', 'false'); btn.dataset.busy = '1'; label('Writing it down…');
    const rec = h; h = null;
    try {
      const blob = await rec.stop();
      if (rec.silent()) toast("I didn't hear anything. Try again, closer to the phone.");
      else { const text = await transcribeBlob(blob); if (text) { ta.value = (ta.value ? ta.value.trim() + ' ' : '') + text; } }
    } catch { toast("Couldn't hear that. Try again, or type."); }
    delete btn.dataset.busy; label('Speak');
  };
}

/* ---------- toast ---------- */
let toastT;
function toast(m, ms = 3200) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms); }

/* ---------- keyboard ---------- */
// The phone keyboard must never cover the action. Size the app to the part of
// the screen the keyboard leaves free (iOS does not resize the page itself).
if (window.visualViewport) {
  const vv = window.visualViewport, rootEl = document.documentElement;
  // Android resizes the page with the keyboard, iOS does not: compare with the
  // tallest the screen has been in this orientation, not just innerHeight.
  let tall = innerHeight, wide = innerWidth;
  const onVV = () => {
    if (innerWidth !== wide) { wide = innerWidth; tall = vv.height; }
    tall = Math.max(tall, innerHeight, vv.height);
    rootEl.style.setProperty('--app-h', vv.height + 'px');
    document.body.classList.toggle('kb', tall - vv.height > 140);
    // iOS leaves the page tall and lays the keyboard over it: lift the action by that much.
    rootEl.style.setProperty('--kb-gap', Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px');
    if (vv.offsetTop) window.scrollTo(0, 0);
    const f = document.activeElement;
    if (f && /INPUT|TEXTAREA/.test(f.tagName)) requestAnimationFrame(() => f.scrollIntoView({ block: 'nearest' }));
  };
  vv.addEventListener('resize', onVV); vv.addEventListener('scroll', onVV); onVV();
}

// When the screen changes size (he turns the phone, or his text size
// changes), the screen on show fits itself again: tiles re-page, decks re-page.
{
  let t = 0;
  addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      document.querySelectorAll('.wn-sheet').forEach(fitScreen);
      const c = $('.sh-content'); if (!c) return;
      if (c.classList.contains('sh-free')) fitScreen(c);
      else paginate(app, +($('.sh-app')?.dataset.page || 0));
    }, 120);
  });
}

// Reload onto a newer live version only on a main tab (Today, Health,
// Medicines) with nothing typed and no sheet open: never mid-entry.
keepFresh({ safe: () => app.dataset.tabroot === '1' && calm() });

/* ---------- boot ---------- */
(async () => {
  startSplash();
  try {
    const r = await fetch('/api/session', { credentials: 'same-origin', signal: AbortSignal.timeout(10000) });
    if (r.status === 401) return toLogin();
    const s = await r.json().catch(() => ({}));
    document.body.classList.toggle('preview', s.role !== 'kimon');
    inboxAddress = s.inboxAddress || '';
  } catch { if (!canon) return toLogin(); }
  const qs = new URLSearchParams(location.search);
  const start = qs.get('tab');
  // Leffy opens his letter: "show me my doctor's report" (chat-intent.js).
  const openDoc = qs.get('open') === 'letter' ? (qs.get('doc') || 'newest') : '';
  const first = openDoc ? () => letterFromLeffy(openDoc) : { health: healthScreen, meds: medsScreen }[start] || todayScreen;
  if (start || openDoc) history.replaceState(null, '', '/me');
  // The loading screen stays until the record has come from the server. With
  // a copy on this phone it waits WAIT_WITH_COPY at most, then the copy shows
  // while the load carries on. Opened warm (this tab, minutes ago): no wait.
  let settled = false;
  const loading = flush().then(() => load()).finally(() => { settled = true; });
  const quick = warm() && !!canon;
  if (!quick) await within(loading, canon ? WAIT_WITH_COPY : 20000);
  if (!canon) canon = { notes: [], profile: {} };
  const early = !settled; // drawn before the server answered: draw again after
  first();
  await hideSplash();
  await loading;
  if (fresh) markFresh('me');
  // Refresh, but never pull him out of something he's doing.
  if (early && (app.dataset.tabroot === '1' || app.querySelector('.j-loading'))) current();
  // Once per person, after a change he would notice: what's new. Only when
  // his record answered (it holds what he has seen), only on his own home
  // screens, never over an urgent screen, and not for a brand-new user.
  if (fresh && app.dataset.tabroot === '1' && !document.body.classList.contains('preview')) {
    const server = seenOnServer(canon.profile?.[SEEN_KEY]);
    const save = value => { const p = { key: SEEN_KEY, value }; applyLocal('profile', p); send('profile', p); };
    // Nothing new to show: still give his record what this phone has seen.
    const shown = showWhatsNew({
      storage: ls, icon: id => ic(id, 's20'),
      server, onShown: save,
      hasHistory: readings().length > 0 || (canon?.notes || []).some(n => n.by === 'Kimon'),
      onAction: a => { if (a === 'doctor') doctorScreen(); if (a === 'photo') addDocScreen(); if (a === 'letters') lettersScreen(); if (a === 'picture') pictureScreen(() => todayScreen()); if (a === 'adddoc') addDocScreen(); if (a === 'meds') medsScreen(); if (a === 'leffy') location.assign('/?full=1&leffy=1'); },
    });
    const missing = shown ? '' : missingFromRecord(ls, server);
    if (missing) save(missing);
  }
})();

