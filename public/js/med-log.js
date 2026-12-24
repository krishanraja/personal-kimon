// Every medicine change, written down twice over: what changed, and the whole
// list as it stands afterwards. Each save adds one "meds-state" note beside
// the Medications row (api/write.js writes it), so any day's list can be read
// back later and matched to how he felt. Pure: no DOM, no network, and no
// import from kimon-model.js (which imports the readers of this file).
import { NOT_DAILY, MED_WHEN } from './med-catalog.js';

export const MED_STATE_TAG = 'meds-state';
const DAY = 86400000;
export const melbDayOf = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' }); };
const s = v => String(v ?? '').trim();
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = day => { const [, m, d] = String(day).split('-').map(Number); return m ? `${d} ${MON[m - 1]}` : ''; };

// The fields that say something about the save but are not columns in the sheet:
//   on      the day the change took effect (he may save it a day or two later)
//   listed  he has taken it for a while; only the list is new
//   fix     the list was wrong; nothing he takes has changed
export const MED_EXTRAS = ['existing', 'on', 'listed', 'fix'];
export const sheetFields = p => Object.fromEntries(Object.entries(p || {}).filter(([k]) => !MED_EXTRAS.includes(k)));

// The Medications rows after one write: the same rules as the sheet's own
// code (a missing field is left alone; a rename keeps the old row).
export function applyMed(rows = [], p = {}, day = melbDayOf(new Date())) {
  const out = rows.map(r => ({ ...r }));
  const name = s(p.name);
  if (p.previousName && s(p.previousName) !== name) {
    const old = out.find(r => s(r.name) === s(p.previousName));
    if (old) Object.assign(old, { status: 'superseded', updated: day });
  }
  const row = out.find(r => s(r.name) === name);
  if (!row) out.push({ name, dose: p.dose || '', frequency: p.frequency || '', started: p.started || '', status: p.status || 'current', source: 'app', updated: day });
  else { for (const k of ['dose', 'frequency', 'started', 'status']) if (p[k] !== undefined) row[k] = p[k]; row.updated = day; }
  return out;
}

const live = r => r && r.status !== 'superseded' && r.status !== 'removed';
// What one write changes, in kinds he and his doctor would recognise. Empty
// when nothing about what he takes is different.
export function medDiff(rows = [], p = {}) {
  const name = s(p.name), prevName = s(p.previousName);
  const old = rows.find(r => s(r.name) === name);
  const renamed = prevName && prevName !== name ? rows.find(r => s(r.name) === prevName) : null;
  const was = live(old) ? old : live(renamed) ? renamed : null;
  const now = applyMed(rows, p).find(r => s(r.name) === name);
  const st = r => s(r?.status) || 'current';
  if (!was) {
    if (!live(now)) return [];
    return [{ what: p.fix || p.listed || st(now) !== 'current' || !p.on ? 'listed' : 'started' }];
  }
  const out = [];
  if (renamed && was === renamed) out.push({ what: 'renamed', from: prevName, to: name });
  if (st(was) !== st(now)) {
    out.push({ what: st(now) === 'stopped' ? 'stopped' : st(now) === 'removed' ? 'removed' : st(now) === 'unconfirmed' ? 'unsure'
      : st(was) === 'stopped' ? 'restarted' : 'confirmed' });
  }
  const step = (k, what) => {
    const a = s(was[k]), b = s(now[k]);
    if (a !== b) out.push({ what: a && b ? what : 'detail', field: what, from: a, to: b });
  };
  step('dose', 'dose'); step('frequency', 'when');
  return out;
}

const TIMES = new Set(MED_WHEN);
export const whenWords = w => (TIMES.has(w) ? w[0].toLowerCase() + w.slice(1) : s(w));
export const medWords = m => [[s(m.name), s(m.dose)].filter(Boolean).join(' '), whenWords(m.when)].filter(Boolean).join(', ');
// One change in plain words: "Rosuvastatin went from 10 mg to 20 mg".
export function changeLine(name, c) {
  return {
    started: `${name} was started`, stopped: `${name} was stopped`, restarted: `${name} was started again`,
    dose: `${name} went from ${c.from} to ${c.to}`, when: `${name} moved from ${whenWords(c.from)} to ${whenWords(c.to)}`,
    listed: `${name} was added to the list`, confirmed: `${name} was confirmed`, unsure: `${name} was marked not sure`,
    removed: `${name} was taken off the list`, renamed: `${c.from} was renamed ${name}`,
    detail: `${name}: ${c.field === 'when' ? 'time' : 'strength'} ${c.to ? `set to ${whenWords(c.to)}` : 'cleared'}`,
  }[c.what] || `${name} was changed`;
}

// The note itself. `state` is the whole list after the change
// (meds-model.js medState); `changes` comes from medDiff.
export function stateNote({ name, changes, state, on, fix = false }) {
  const taking = state.filter(m => m.status === 'current');
  const unsure = state.filter(m => m.status === 'unconfirmed');
  const words = changes.map(c => changeLine(name, c)).join('; ');
  const summary = `MEDICINE CHANGE: ${words}${fix ? ' (the list was wrong; nothing he takes changed)' : `, from ${dm(on)}`}. `
    + `List now: ${taking.length ? taking.map(medWords).join('; ') : 'nothing being taken'}${unsure.length ? `. Not sure: ${unsure.map(medWords).join('; ')}` : ''}.`;
  return { tag: MED_STATE_TAG, text: `${summary}\nDATA: ${JSON.stringify({ name, on, ...(fix ? { fix: true } : {}), changes, state })}` };
}

function parse(n) {
  const t = String(n.text || ''), i = t.indexOf('\nDATA: ');
  if (i < 0) return null;
  try { const d = JSON.parse(t.slice(i + 7)); return d && Array.isArray(d.changes) && d.name ? d : null; } catch { return null; }
}
// The saved changes, oldest first, each with the list as it stood after it.
export function medLog(notes = []) {
  return notes.filter(n => n.tag === MED_STATE_TAG && n.by !== 'claude-test').map(n => { const d = parse(n); return d && { ...d, by: n.by, logged: String(n.tsUTC) }; })
    .filter(Boolean).sort((a, b) => a.logged.localeCompare(b.logged));
}

const REAL = ['started', 'stopped', 'restarted', 'dose'];
const undoes = (a, b) => (a.what === 'dose' && b.what === 'dose' && a.from === b.to)
  || (['started', 'restarted'].includes(a.what) && ['stopped', 'removed'].includes(b.what)) || (a.what === 'stopped' && b.what === 'restarted')
  || (a.what === 'when' && b.what === 'when' && a.from === b.to);

// Every medicine change, oldest first, from the saved notes and, for changes
// made before those existed, the change log. A change put back the same day
// (a slip, or Undo) is no change at all.
//   all: false  the ones that count for blood pressure: started, stopped,
//               started again, a new dose; never a when-needed or test medicine
//   all: true   also a new time of day, and short courses, for how he feels
export function medChanges(canon = {}, { all = false } = {}) {
  const freq = new Map((canon.medications || []).map(m => [s(m.name).toLowerCase(), m.frequency]));
  const skip = name => { const w = freq.get(s(name).toLowerCase()); return all ? w === 'Before a test or procedure' : NOT_DAILY.includes(w); };
  const log = medLog(canon.notes || []);
  const out = [];
  for (const e of log) {
    if (e.fix) continue;
    const logged = melbDayOf(e.logged), day = e.on || logged;
    // Saved the same day: the moment of saving. Earlier: the start of that day.
    const ts = day === logged ? e.logged : new Date(`${day}T00:00:00+11:00`).toISOString();
    for (const c of e.changes) if (REAL.includes(c.what) || c.what === 'removed' || (all && c.what === 'when')) out.push({ name: e.name, what: c.what, ...(c.from ? { from: c.from, to: c.to } : {}), ts, day, logged: e.logged });
  }
  // The change log says the same thing a moment later: the note wins, and a
  // correction to the list ("fix") silences the row too.
  const covered = (name, field, to, ts) => log.some(e => e.name === name && Math.abs(new Date(e.logged) - new Date(ts)) < 3 * DAY
    && e.changes.some(c => (field === 'dose' ? c.field === 'dose' && c.to === to
      : field === 'frequency' ? c.field === 'when' && c.to === to
        : (to === 'stopped' ? c.what === 'stopped' : ['restarted', 'started', 'confirmed'].includes(c.what)))));
  for (const c of canon.changelog || []) {
    if (c.tab !== 'Medications') continue;
    const k = String(c.key).match(/^(.*)\.(status|dose|frequency)$/);
    if (!k) continue;
    const [, name, field] = k, from = s(c.old), to = s(c.new);
    if (covered(name, field, to, c.ts)) continue;
    const base = { name, ts: c.ts, day: melbDayOf(c.ts), logged: String(c.ts) };
    if (field === 'status' && (to === 'stopped' || (to === 'current' && from === 'stopped'))) out.push({ ...base, what: to === 'stopped' ? 'stopped' : 'restarted' });
    if (field === 'dose' && from && to && from !== '(none)' && from !== to) out.push({ ...base, what: 'dose', from, to });
    if (all && field === 'frequency' && TIMES.has(from) && TIMES.has(to) && from !== to) out.push({ ...base, what: 'when', from, to });
  }
  out.sort((a, b) => String(a.ts).localeCompare(String(b.ts)) || a.logged.localeCompare(b.logged));
  // Put back the same day: drop both. Two steps the same day: one change.
  const kept = [];
  for (const c of out) {
    let i = kept.length - 1;
    while (i >= 0 && !(kept[i].name === c.name && kept[i].day === c.day && (undoes(kept[i], c) || (kept[i].what === c.what && ['dose', 'when'].includes(c.what) && kept[i].to === c.from)))) i--;
    if (i < 0) { if (c.what !== 'removed') kept.push(c); continue; }
    if (undoes(kept[i], c)) kept.splice(i, 1);
    else kept[i] = { ...kept[i], to: c.to };
  }
  return kept.filter(c => !skip(c.name)).map(({ logged, ...c }) => c);
}
