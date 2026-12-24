// Medicine changes beside how he felt: for each change, the days after it (up
// to 28) and the same number of days before, and what he logged in each. Symptoms, weekly check-ins, one-tap feelings, the family's
// check-ins and his blood pressure all count.
//
// Rules (tested in test/med-feel.test.js):
// - Counts and dates only. "After", never "because": two things close in
//   time do not show that one led to the other, and every view says so.
// - Every count carries the number of days it was taken over.
// - Nothing logged is said as nothing logged, never as feeling well.
// - Never a word about starting, stopping or changing a medicine.
// Pure: no DOM, no network. Browser, server and tests.
import { medChanges, bpSeries, fmtDate, changeWords } from './metrics.js';
import { whenWords } from './med-log.js';
import { TAGS, BODY_CHECK, noteData, liveNotes, melbDay } from './kimon-model.js';
import { currentMeds, medLine } from './meds-model.js';

const DAY = 86400000;
export const WINDOW = 28;
const short = n => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const days = (n, w = 'day') => `${n} ${w}${n === 1 ? '' : 's'}`;
export const FEEL_LABEL = {
  chest: 'Chest pain', breath: 'Breathless', dizzy: 'Dizzy', racing: 'Heart racing', tired: 'Very tired',
  swelling: 'Swollen ankles', walking: 'Walking less far', aches: 'Muscle aches', poor: 'Not feeling good', other: 'Something else',
};

// Everything he, or the family for him, logged about how he feels, oldest
// first. id 'good' and 'ok' are feelings that are not a symptom; a check-in
// with nothing noted counts as a day he was asked.
export function feelEvents(canon = {}) {
  const out = [];
  const add = (ts, id) => { if (ts && !isNaN(new Date(ts))) out.push({ ts: new Date(ts).toISOString(), day: melbDay(ts), id }); };
  for (const n of liveNotes(canon.notes || [])) {
    if (n.by === 'claude-test') continue;
    const d = noteData(n);
    if (n.tag === TAGS.symptom && d?.symptom) add(n.tsUTC, FEEL_LABEL[d.symptom] ? d.symptom : 'other');
    if (n.tag === TAGS.feeling && d?.feel) add(n.tsUTC, d.feel);
    if (n.tag === TAGS.check && d?.answers) {
      add(n.tsUTC, 'asked');
      for (const q of BODY_CHECK) if ((q.opts.find(o => o[0] === d.answers[q.id]) || [, , 0])[2] >= 1) add(n.tsUTC, q.id);
    }
    if (n.tag === 'quick-check' && /^aches:/.test(d?.id || '')) add(n.tsUTC, ['little', 'bad'].includes(d.answer) ? 'aches' : 'asked');
    if (n.tag === 'quick-check' && /^felt:/.test(d?.id || '') && d.answer !== 'unsure') add(n.tsUTC, d.answer === 'worse' ? 'poor' : 'ok');
  }
  for (const c of canon.checkins || []) {
    if (c.by === 'claude-test') continue;
    add(c.tsUTC, 'asked');
    if (c.chest && c.chest !== 'none') add(c.tsUTC, 'chest');
    if (c.breath && c.breath !== 'none') add(c.tsUTC, 'breath');
    if (c.walking && c.walking !== 'same') add(c.tsUTC, 'walking');
    if (c.energy && c.energy !== 'normal') add(c.tsUTC, 'tired');
    if (c.mood && c.mood !== 'ok') add(c.tsUTC, 'poor');
  }
  return out.sort((a, b) => a.ts.localeCompare(b.ts));
}

// One change in a few words: "Rosuvastatin 10 mg to 20 mg".
export function changeShort(c) {
  const n = short(c.name);
  return c.what === 'dose' ? `${n} ${c.from} to ${c.to}` : c.what === 'when' ? `${n} to ${whenWords(c.to)}` : `${n} ${c.what === 'restarted' ? 'started again' : c.what}`;
}

const MOOD = ['good', 'ok', 'asked'];
// His changes, newest first, each with the days before and after it. Changes
// made the same day are one entry: nobody can tell them apart afterwards.
export function medFeel(canon = {}, now = new Date()) {
  const groups = [];
  for (const c of medChanges(canon, { all: true })) {
    const g = groups[groups.length - 1];
    if (g && g.day === c.day) { g.changes.push(c); continue; }
    groups.push({ id: `${c.day}:${c.name}`, day: c.day, ts: new Date(c.ts).toISOString(), changes: [c] });
  }
  const ev = feelEvents(canon), bp = bpSeries(canon.testResults || []).readings;
  const t = now.getTime();
  // Days before he kept any record are not days he felt nothing.
  const start = Math.min(...[ev[0]?.ts, bp[bp.length - 1]?.at, ...(canon.notes || []).filter(n => n.by !== 'claude-test').map(n => n.tsUTC)].filter(Boolean).map(x => new Date(x).getTime()).filter(x => !isNaN(x)));
  return groups.map((g, i) => {
    const at = new Date(g.ts).getTime();
    const prev = groups[i - 1] && new Date(groups[i - 1].ts).getTime(), next = groups[i + 1] && new Date(groups[i + 1].ts).getTime();
    // Never reach past the neighbouring change: those days belong to it.
    const to = Math.min(t, at + WINDOW * DAY, next ?? Infinity);
    const from = Math.min(at, Math.max(at - Math.max(7 * DAY, to - at), prev ?? -Infinity, start));
    const side = (a, b) => {
      const inside = ts => { const x = new Date(ts).getTime(); return x > a && x <= b; };
      const e = ev.filter(x => inside(x.ts)), r = bp.filter(x => inside(x.at));
      const count = id => new Set(e.filter(x => x.id === id).map(x => x.day)).size;
      const avg = k => Math.round(r.reduce((s, x) => s + x[k], 0) / r.length);
      return {
        days: Math.max(0, Math.round((b - a) / DAY)), logged: new Set(e.map(x => x.day)).size,
        good: count('good'), ok: count('ok'), poor: count('poor'),
        ids: [...new Set(e.map(x => x.id))].filter(x => !MOOD.includes(x)), count,
        bp: r.length >= 3 ? { n: r.length, sys: avg('sys'), dia: avg('dia') } : null,
      };
    };
    const before = side(from, at), after = side(at, to);
    const symptoms = [...new Set([...after.ids, ...before.ids])].map(id => {
      const b = before.count(id), a = after.count(id);
      return { id, label: FEEL_LABEL[id] || FEEL_LABEL.other, before: b, after: a, trend: trend(b, before.days, a, after.days, before.logged) };
    }).sort((x, y) => (y.trend === 'new') - (x.trend === 'new') || (y.after + y.before) - (x.after + x.before) || x.label.localeCompare(y.label));
    const strip = ({ count, ids, ...rest }) => rest;
    return {
      ...g, title: g.changes.map(changeShort).join(', '), words: g.changes.map(c => changeWords(c, short(c.name))).join('; '),
      before: strip(before), after: strip(after), symptoms, cut: { before: prev !== undefined && prev === from, after: next !== undefined && next === to },
      early: after.days < 7,
    };
  }).reverse();
}

// How often, as a share of the days each side. No word at all until there is
// a week on both sides, or when there is too little to tell; "new" only when
// he was logging before the change too.
function trend(b, bd, a, ad, loggedBefore) {
  if (bd < 7 || ad < 7) return '';
  if (!b) return loggedBefore ? 'new' : '';
  if (!a) return b >= 2 ? 'none since' : '';
  if (a + b < 3) return '';
  const rb = b / bd, ra = a / ad;
  return ra >= rb * 1.5 ? 'more often' : ra <= rb / 1.5 ? 'less often' : 'about the same';
}
export const TREND_WORDS = { new: 'Only noted after', 'none since': 'Not noted after', 'more often': 'More often after', 'less often': 'Less often after', 'about the same': 'About the same' };

// One line under a change in the list.
export function feelLine(g) {
  if (!g.after.days) return 'Too soon to compare';
  const s = g.symptoms[0];
  if (s) return `${s.label}: ${days(s.before)} before, ${s.after} after`;
  if (g.after.poor + g.after.good + g.after.ok || g.after.logged || g.before.logged) return 'No symptoms noted before or after';
  return 'Nothing logged yet on how you felt';
}

// Said wherever a comparison is shown.
export const CAVEAT = 'Close in time does not mean one led to the other. Your doctor can tell you more.';

// Plain lines for his doctor, Leffy and the family. whose: 'My' | 'His'.
export function feelLines(canon = {}, now = new Date(), max = 3) {
  return medFeel(canon, now).filter(g => g.after.days >= 1 && (g.symptoms.length || g.after.logged || g.before.logged)).slice(0, max).map(g => {
    const bits = g.symptoms.slice(0, 4).map(s => `${s.label.toLowerCase()} on ${days(s.before)} before and ${s.after} after`);
    const mood = g.after.good + g.after.ok + g.after.poor;
    if (mood) bits.push(`felt good on ${g.after.good}, so-so on ${g.after.ok} and not good on ${g.after.poor} of the days noted after`);
    return `${g.words} on ${fmtDate(g.day)} (${days(g.before.days)} before, ${days(g.after.days)} after): ${bits.length ? bits.join('; ') : 'no symptoms noted either side'}.`;
  });
}

// What goes with a symptom or a feeling when he saves it: what he takes that
// day and his latest change, so the match is in the data itself and does not
// have to be worked out again from the change log.
export function medStamp(canon = {}, now = new Date()) {
  const taking = currentMeds(canon).current.map(m => medLine({ ...m, name: short(m.name) }));
  const c = medChanges(canon, { all: true }).filter(x => new Date(x.ts) <= now).pop();
  const since = c ? Math.max(0, Math.round((Date.parse(`${melbDay(now)}T12:00:00Z`) - Date.parse(`${c.day}T12:00:00Z`)) / DAY)) : null;
  return { taking, ...(c ? { lastChange: { name: c.name, what: c.what, ...(c.from ? { from: c.from, to: c.to } : {}), day: c.day, daysAgo: since } } : {}) };
}

// The strip: his changes and what he noted, over the weeks since the oldest
// change shown (at least 6 weeks, at most 12). Up to `lanes` things he noted,
// the most often first.
export function feelStrip(canon = {}, now = new Date(), lanes = 4) {
  const all = medFeel(canon, now), t = now.getTime();
  const oldest = all.map(g => new Date(g.ts).getTime()).filter(x => t - x <= 77 * DAY).pop();
  const span = Math.min(84, Math.max(42, oldest ? Math.ceil((t - oldest) / DAY) + 14 : 42));
  const from = t - span * DAY;
  const ev = feelEvents(canon).filter(e => new Date(e.ts).getTime() >= from && !MOOD.includes(e.id));
  const byId = new Map();
  for (const e of ev) { if (!byId.has(e.id)) byId.set(e.id, new Set()); byId.get(e.id).add(e.day); }
  const pos = day => Math.min(1, Math.max(0, (Date.parse(`${day}T12:00:00+11:00`) - from) / (t - from)));
  const rows = [...byId].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
  return {
    from: melbDay(from), span,
    marks: all.map((g, i) => ({ n: all.length - i, id: g.id, day: g.day, x: pos(g.day), title: g.title })).filter(m => Date.parse(`${m.day}T23:59:59+11:00`) >= from).reverse(),
    lanes: rows.slice(0, lanes).map(([id, set]) => ({ id, label: FEEL_LABEL[id] || FEEL_LABEL.other, days: [...set].sort().map(day => ({ day, x: pos(day) })) })),
    more: Math.max(0, rows.length - lanes),
  };
}
