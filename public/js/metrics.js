import { NOT_DAILY } from './med-catalog.js';
// Turns the sheet's free-text test results into structured measures with
// plain-language meaning. Pure: no DOM, no network. Runs in browser and tests.
// Thresholds come only from the lab report reference ranges and the evidence
// corpus (knowledge/cac-evidence-corpus.md); `ref` is the corpus reference id.

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Accepts "Wed Aug 26 2026 00:00:00 GMT+0100 (British Summer Time)", ISO
// timestamps, "2026-08-26" and "2026-10-13 08:39". Returns {y,m,d} or null.
// The calendar date as written is kept; no timezone shifting.
export function parseDate(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return { y: +m[1], m: +m[2] - 1, d: +m[3] };
  m = t.match(/\b([A-Z][a-z]{2}) (\d{1,2}) (\d{4})\b/);
  if (m && m[1].toLowerCase() in MONTHS) return { y: +m[3], m: MONTHS[m[1].toLowerCase()], d: +m[2] };
  m = t.match(/\b(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})\b/);
  if (m && m[2].toLowerCase() in MONTHS) return { y: +m[3], m: MONTHS[m[2].toLowerCase()], d: +m[1] };
  return null;
}
export function dateKey(s) { const p = parseDate(s); return p ? p.y * 10000 + (p.m + 1) * 100 + p.d : 0; }
export function fmtDate(s, { year = false } = {}) {
  const p = parseDate(s);
  if (!p) return '';
  return `${p.d} ${MON[p.m]}${year ? ' ' + p.y : ''}`;
}
export function daysUntil(s, now = new Date()) {
  const p = parseDate(s);
  if (!p) return null;
  const a = Date.UTC(p.y, p.m, p.d), b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

export function isoDay(s) { const p = parseDate(s); return p ? `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : ''; }

// The cholesterol-lowering medicine he takes now, from his list: its start
// (only when someone recorded it; the day it was typed into the list is
// kept apart as "listed") and its latest dose change.
export const LIPID_RE = /statin|ezetimibe|evolocumab|alirocumab|inclisiran|fenofibrate|PCSK9/i;
export function lipidMed(canon = {}) {
  const m = (canon.medications || []).find(x => x.name && LIPID_RE.test(x.name) && (x.status || 'current') === 'current');
  if (!m) return null;
  const log = (canon.changelog || []).filter(c => c.tab === 'Medications' && String(c.key).replace(/\.(status|dose|frequency|started)$/, '') === m.name)
    .sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  const listed = log.find(c => c.key === m.name);
  const dose = log.filter(c => c.key === `${m.name}.dose` && c.old && c.old !== '(none)' && String(c.old) !== String(c.new)).pop();
  const day = ts => { const d = new Date(ts); return isNaN(d) ? isoDay(ts) : d.toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' }); };
  return {
    name: m.name, dose: m.dose || '', started: isoDay(m.started), listed: listed ? day(listed.ts) : isoDay(m.updated),
    doseChange: dose ? { from: String(dose.old), to: String(dose.new), ts: dose.ts, day: day(dose.ts) } : null,
  };
}

// His LDL goal: the newest "LDL < x" in a result, letter or answered
// question in his record; the lab's 2.0 when none says otherwise.
const GOAL_RE = /\bLDL(?:-C)?\b[^<\d\n]{0,12}<\s*([\d.]+)/i;
export function ldlGoal(canon = {}) {
  const found = [];
  for (const r of liveResults(canon.testResults || [])) {
    const g = `${r.result} ${r.notes || ''}`.match(GOAL_RE);
    if (g) found.push({ value: +g[1], day: isoDay(r.date), from: /cardiolog/i.test(`${r.test} ${r.lab}`) ? 'cardiologist' : 'doctor' });
  }
  for (const q of canon.questions || []) {
    const g = q.status === 'answered' && String(q.answer || '').match(GOAL_RE);
    if (g) found.push({ value: +g[1], day: isoDay(q.updated), from: /cardiolog|letter/i.test(q.answer) ? 'cardiologist' : 'doctor' });
  }
  const best = found.filter(f => f.value > 0 && f.value < 10).sort((a, b) => a.day.localeCompare(b.day)).pop();
  return best || { value: 2.0, day: '', from: 'lab' };
}

// What the LDL card needs to speak truthfully: the goal, the medicine and
// whether the last result came before it.
export function ldlContext(canon = {}, m = extract(canon.testResults || [])) {
  const goal = ldlGoal(canon), med = lipidMed(canon), day = m.ldl ? isoDay(m.ldl.date) : '';
  const start = med ? med.started || med.listed : '';
  const medName = med ? med.name.replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase() : '';
  const before = !med || !day ? '' : start && day < start ? medName : med.doseChange && day < med.doseChange.day ? `${medName} went up to ${med.doseChange.to}` : '';
  return { target: goal.value, from: goal.from, med: med ? { ...med, short: medName } : null, date: day, before };
}

const num = v => (v === undefined || v === null ? null : parseFloat(String(v).replace(',', '.')));

// Normalise tokens that would otherwise collide (non-HDL vs HDL vs Chol/HDL).
function norm(text) {
  return String(text || '')
    .replace(/non[-\s]?HDL(?:-C)?/gi, ' NONHDL ')
    .replace(/chol(?:esterol)?\s*\/\s*HDL(?:\s*ratio)?/gi, ' CHOLRATIO ')
    .replace(/\bLDL-C\b/gi, ' LDL ')
    .replace(/\bHDL-C\b/gi, ' HDL ');
}
const grab = (text, re) => { const m = text.match(re); return m ? num(m[1]) : null; };

// Rows that still stand: a correction (Supersedes) hides the row it replaces,
// and "not a real reading" hides both. The sheet keeps every row.
export function liveResults(testResults = []) {
  const gone = new Set(testResults.map(r => r.supersedes).filter(Boolean));
  return testResults.filter(r => !(r.id && gone.has(r.id)) && r.result !== 'retracted');
}

// Every blood pressure reading, newest first, with its history.
// Typed-in readings carry an exact time (measuredAt); photographed ones only a
// date. replaced: rows a correction replaced (shown struck through).
export function bpSeries(testResults = []) {
  const re = /(?:^|\b)(\d{2,3})\s*\/\s*(\d{2,3})\b/;
  const isBp = r => /blood pressure|\bBP\b/i.test(`${r.test} ${r.notes || ''}`);
  const all = testResults.filter(isBp);
  const byId = new Map(all.filter(r => r.id).map(r => [r.id, r]));
  const gone = new Set(all.map(r => r.supersedes).filter(Boolean));
  const at = r => (r.measuredAt && !isNaN(new Date(r.measuredAt)) ? new Date(r.measuredAt).toISOString() : (() => { const p = parseDate(r.date); return p ? new Date(Date.UTC(p.y, p.m, p.d)).toISOString() : ''; })());
  const read = r => { const m = String(r.result).match(re); return m ? { sys: +m[1], dia: +m[2] } : null; };
  const live = [], replaced = [];
  for (const r of all) {
    const v = read(r);
    if (r.id && gone.has(r.id)) { if (v) replaced.push({ id: r.id, ...v, at: at(r), by: r.source || '' }); continue; }
    if (r.result === 'retracted' || !v) continue;
    const prev = r.supersedes ? byId.get(r.supersedes) : null;
    live.push({ id: r.id || '', ...v, at: at(r), exactTime: !!r.measuredAt, by: r.source || '', corrected: !!prev, was: prev ? read(prev) : null, from: r.measuredAt ? 'typed' : 'photo' });
  }
  const order = (a, b) => String(b.at).localeCompare(String(a.at));
  return { readings: live.sort(order), replaced: replaced.sort(order), retracted: all.filter(r => r.result === 'retracted').length };
}

// What his readings add up to, for every reader: the family, Kimon and
// Leffy. Facts only: counts, averages, ranges, and how the
// readings since his last medicine change compare. No zones, no verdicts.
// A medicine change is a status change in the change log (stopped, or
// started again) or a dose change, never the day the list was first typed in.
const melb = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' }); };
const avgOf = (rs, k) => Math.round(rs.reduce((a, r) => a + r[k], 0) / rs.length);
const summary = rs => rs.length ? {
  n: rs.length, sys: avgOf(rs, 'sys'), dia: avgOf(rs, 'dia'),
  sysLo: Math.min(...rs.map(r => r.sys)), sysHi: Math.max(...rs.map(r => r.sys)),
  diaLo: Math.min(...rs.map(r => r.dia)), diaHi: Math.max(...rs.map(r => r.dia)),
} : null;

// Medicine changes in the change log, oldest first: stopped, started again,
// or a new dose. A medicine taken only before a test (or when needed) is
// left out: blood pressure is never compared across it.
export function medChanges(canon = {}) {
  const occasional = new Set((canon.medications || []).filter(m => NOT_DAILY.includes(m.frequency)).map(m => String(m.name).toLowerCase()));
  const out = [];
  for (const c of canon.changelog || []) {
    if (c.tab !== 'Medications') continue;
    const k = String(c.key).match(/^(.*)\.(status|dose)$/);
    if (!k || occasional.has(k[1].toLowerCase())) continue;
    const [, name, field] = k;
    if (field === 'status' && (c.new === 'stopped' || (c.new === 'current' && c.old === 'stopped'))) out.push({ name, what: c.new === 'stopped' ? 'stopped' : 'restarted', ts: c.ts, day: melb(c.ts) });
    if (field === 'dose' && c.old && c.new && c.old !== '(none)' && String(c.old) !== String(c.new)) out.push({ name, what: 'dose', from: String(c.old), to: String(c.new), ts: c.ts, day: melb(c.ts) });
  }
  return out.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
}
// "Candesartan was stopped", "Rosuvastatin went from 10 mg to 20 mg".
export function changeWords(c, name = c.name) {
  return c.what === 'dose' ? `${name} went from ${c.from} to ${c.to}` : `${name} was ${c.what}`;
}

export function bpInsight(canon = {}, now = new Date()) {
  const rs = bpSeries(canon.testResults || []).readings; // newest first
  if (!rs.length) return null;
  const t = now.getTime(), DAY = 86400000;
  const last7 = rs.filter(r => t - new Date(r.at).getTime() <= 7 * DAY);
  const days = new Set(rs.map(r => melb(r.at)));
  // Days in a row with a reading, ending today (or yesterday, so the streak
  // still shows in the morning before today's reading).
  let streak = 0;
  for (let i = days.has(melb(now)) ? 0 : 1; days.has(melb(t - i * DAY)); i++) streak++;
  const changes = medChanges(canon);
  const since = change => {
    if (!change) return null;
    const at = new Date(change.ts).getTime();
    const after = rs.filter(r => new Date(r.at).getTime() > at), before = rs.filter(r => new Date(r.at).getTime() <= at);
    return after.length ? { ...change, after: summary(after), before: before.length >= 2 ? summary(before) : null } : null;
  };
  // The latest change of any kind, and the latest stop or restart (a dose
  // change alone does not answer "since the medicine stopped").
  const sinceChange = since(changes[changes.length - 1]);
  const sinceStatus = since(changes.filter(c => c.what !== 'dose').pop());
  return {
    latest: rs[0], count: rs.length, since: rs[rs.length - 1].at,
    week: summary(last7), daysThisWeek: new Set(last7.map(r => melb(r.at))).size,
    streak, readToday: days.has(melb(now)), sinceChange, sinceStatus,
    month: bpMonth(rs, changes, now),
  };
}

// His month in one line: the weeks since his last medicine stop or restart
// (or the last 4 weeks when that was long ago, or never), and whether every
// week's average stayed within 5 mmHg of the whole. Needs 2 weeks and 8 readings.
function bpMonth(rs, changes, now) {
  const DAY = 86400000, t = now.getTime();
  const anchor = changes.filter(c => c.what !== 'dose').pop() || null;
  let start = anchor ? new Date(anchor.ts).getTime() : new Date(rs[rs.length - 1].at).getTime();
  let since = anchor;
  if ((t - start) / DAY > 8 * 7) { start = t - 28 * DAY; since = null; }
  const inWin = rs.filter(r => new Date(r.at).getTime() > start && new Date(r.at).getTime() <= t);
  const weeks = Math.floor((t - start) / (7 * DAY));
  if (weeks < 2 || inWin.length < 8) return null;
  const all = summary(inWin);
  const buckets = [];
  for (let w = 0; w < weeks; w++) {
    const b = inWin.filter(r => { const a = t - new Date(r.at).getTime(); return a >= w * 7 * DAY && a < (w + 1) * 7 * DAY; });
    if (b.length >= 2) buckets.push(summary(b));
  }
  const held = buckets.length >= 2 && buckets.every(b => Math.abs(b.sys - all.sys) <= 5 && Math.abs(b.dia - all.dia) <= 5);
  return { weeks, n: all.n, sys: all.sys, dia: all.dia, held, since: since ? { name: since.name, what: since.what, day: since.day } : null };
}

// The month line. whose: "Your" for Kimon, "My" for his doctor, "His" or
// "Dad's" for the family; '' under a card already headed Blood pressure.
export function monthLine(month, whose = 'Your') {
  if (!month) return '';
  const s = month.since ? ` since ${String(month.since.name).replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase()} ${month.since.what === 'stopped' ? 'stopped' : 'started again'}` : '';
  const line = month.held
    ? `has held about ${month.sys}/${month.dia} for ${month.weeks} weeks${s}.`
    : `averaged ${month.sys}/${month.dia} over the ${s ? `${month.weeks} weeks${s}` : `last ${month.weeks} weeks`}.`;
  if (whose) return `${whose} blood pressure ${line}`;
  const short = line.replace(/^has /, '');
  return short[0].toUpperCase() + short.slice(1);
}

// One plain line each, shared by every screen and by Leffy.
export function bpLines(b) {
  if (!b) return [];
  const L = [];
  if (b.week) L.push(`Last 7 days: ${b.week.n} reading${b.week.n === 1 ? '' : 's'} on ${b.daysThisWeek} day${b.daysThisWeek === 1 ? '' : 's'}, average ${b.week.sys}/${b.week.dia} mmHg (top number ${b.week.sysLo === b.week.sysHi ? b.week.sysLo : `${b.week.sysLo} to ${b.week.sysHi}`})`);
  if (b.streak >= 2) L.push(`${b.streak} days in a row with a reading`);
  if (b.month) L.push(monthLine(b.month, 'His').replace(/\.$/, ''));
  const c = b.sinceChange;
  if (c) L.push(`Since ${changeWords(c)} on ${fmtDate(c.day)}: ${c.after.n} reading${c.after.n === 1 ? '' : 's'}, average ${c.after.sys}/${c.after.dia} mmHg${c.before ? ` (before: ${c.before.n} readings, average ${c.before.sys}/${c.before.dia})` : ''}`);
  return L;
}

// Latest value per measure across all rows. Each value keeps its row date.
export function extract(testResults = []) {
  const rows = liveResults(testResults).sort((a, b) => dateKey(a.date) - dateKey(b.date) || String(a.measuredAt || '').localeCompare(String(b.measuredAt || '')));
  const out = {};
  const put = (key, value, row, extra = {}) => {
    if (value === null || Number.isNaN(value)) return;
    out[key] = { value, date: row.date, source: row.lab || '', ...extra };
  };
  for (const row of rows) {
    const raw = `${row.test} | ${row.result} | ${row.notes || ''}`;
    const t = norm(raw);
    // A row can also name the measure in its test name ("LDL-C" | "2.1 mmol/L"),
    // which is how a photographed report usually comes through.
    const named = norm(`${row.test}: ${row.result}`);
    const get = re => grab(t, re) ?? grab(named, re);
    if (/calcium|agatston|\bCAC\b/i.test(row.test)) {
      const total = grab(t, /Total\s*(?:score)?\s*[:=]?\s*([\d.]+)/i) ?? grab(t, /([\d.]+)\s*Agatston/i);
      const vessels = {};
      for (const [k, re] of [['LM', /\bLM\s*[:=]?\s*([\d.]+)/], ['LAD', /\bLAD\s*[:=]?\s*([\d.]+)/], ['LCx', /\bLCx\s*[:=]?\s*([\d.]+)/i], ['RCA', /\bRCA\s*[:=]?\s*([\d.]+)/]]) {
        const v = grab(t, re); if (v !== null) vessels[k] = v;
      }
      const pct = raw.match(/(\d{1,2})(?:st|nd|rd|th)?\s*[-–]\s*(\d{1,2})(?:st|nd|rd|th)?\s*(?:percentile|centile)/i)
        || raw.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:percentile|centile)/i);
      put('cac', total, row, { vessels, percentile: pct ? (pct[2] ? `${pct[1]}th to ${pct[2]}th` : `${pct[1]}th`) : '' });
      continue;
    }
    if (/lipid|chol|LDL|HDL|trig/i.test(row.test) || /\bLDL\b/i.test(t)) {
      put('ldl', get(/\bLDL\s*[:=]?\s*([\d.]+)/), row);
      put('nonhdl', get(/NONHDL\s*[:=]?\s*([\d.]+)/), row);
      put('hdl', get(/\bHDL\s*[:=]?\s*([\d.]+)/), row);
      put('trig', get(/\bTrig\w*\s*[:=]?\s*([\d.]+)/i), row);
      put('total', get(/\bTotal(?:\s*chol\w*)?\s*[:=]?\s*([\d.]+)/i) ?? (/^\s*(total\s*)?cholesterol\b/i.test(row.test) ? get(/chol\w*\s*[:=]?\s*([\d.]+)/i) : null), row);
    }
    if (/glucose/i.test(row.test)) put('glucose', grab(t, /([\d.]+)\s*mmol/i), row, { fasting: /fasting/i.test(raw) });
    put('hba1c', get(/HbA1c\s*[:=]?\s*([\d.]+)/i), row);
    put('egfr', get(/eGFR[^\d]{0,12}(\d{1,3})/i), row);
    put('creatinine', get(/creatinine\s*[:=]?\s*([\d.]+)/i), row);
    put('hb', get(/\bHb\s*[:=]?\s*([\d.]+)/), row, { fbeNormal: /within normal limits/i.test(raw) && /blood exam|FBE|full blood/i.test(raw) });
    const bp = raw.match(/(?:blood pressure|\bBP\b)[^\d]{0,15}(\d{2,3})\s*\/\s*(\d{2,3})/i);
    if (bp) put('bp', num(bp[1]), row, { dia: num(bp[2]) });
  }
  return out;
}

// tone: hot | warm | ok | none  (drives colour; never decoration)
export const MEASURES = {
  cac: {
    zones: [[0, 100, 'ok'], [100, 400, 'warm'], [400, 1200, 'hot']],
    label: 'Calcium score', short: 'Calcium', unit: '', ref: '5',
    scale: { min: 0, max: 1200, marks: [100, 400, 1000] },
    assess: v => v >= 1000 ? ['Extreme', 'hot'] : v >= 400 ? ['Severe', 'hot'] : v >= 100 ? ['Moderate', 'warm'] : v > 0 ? ['Mild', 'warm'] : ['None found', 'ok'],
    meaning: v => `Hard, chalky fat (called plaque) has built up in the walls of his heart arteries. Over 400 is severe. ${v >= 1000 ? 'His is over 1,000, the top band.' : v >= 800 ? 'His is close to 1,000.' : 'His is in the severe band.'}`,
    why: 'The score shows how much plaque there is. It does not show how narrow the arteries are. His symptoms and more tests will decide what happens next.',
    ask: v => `His calcium score is ${v}. What does that actually mean for him, and what should happen next?`,
    askMine: v => `My calcium score is ${v}. What does that actually mean for me, and what should happen next?`,
  },
  ldl: {
    zones: [[0, 2.0, 'ok'], [2.0, 4.0, 'warm'], [4.0, 6, 'hot']],
    label: 'LDL cholesterol', short: 'LDL', unit: 'mmol/L', ref: '34',
    target: 2.0, scale: { min: 0, max: 6, marks: [2.0, 4.0] },
    // c: ldlContext(). Without it, the lab's 2.0 and no medicine.
    assess: (v, c = {}) => {
      if (c.before) return ['Before treatment', 'warm'];
      if (c.target === undefined) return v <= 1.8 ? ['On target', 'ok'] : v <= 2.0 ? ['Near target', 'warm'] : v >= 4.0 ? ['High', 'hot'] : ['Above target', 'warm'];
      return v < c.target ? ['On target', 'ok'] : v <= c.target + 0.2 ? ['Near target', 'warm'] : v >= 4.0 ? ['High', 'hot'] : ['Above target', 'warm'];
    },
    meaning: (v, c = {}) => {
      const t = c.target ?? 2.0;
      const goal = c.from === 'cardiologist' ? `His cardiologist's goal is under ${t}.` : c.from === 'doctor' ? `His doctor's goal is under ${t}.` : `His lab wants it under ${t}.`;
      const base = `LDL is the "bad" cholesterol that builds plaque. ${goal}`;
      if (c.med) return `${base} His last test was ${v}${c.date ? ` on ${fmtDate(c.date)}` : ''}${c.before ? `, before ${c.before}` : ''}. He now takes ${c.med.short}${c.med.dose ? ' ' + c.med.dose : ''}. Only a new blood test shows how far it has come down.`;
      return `${base} His is ${v}${v > t ? `, about ${(v / t).toFixed(1).replace(/\.0$/, '')} times too high` : ''}.`;
    },
    why: (c = {}) => c.med
      ? 'Every 1.0 it drops cuts the risk of a heart attack by about one fifth. If it is still above the goal, doctors usually raise the dose or add a second medicine.'
      : 'Medicine can bring this number down a lot. Every 1.0 it drops cuts the risk of a heart attack by about one fifth. His doctor will set his goal.',
    ask: (v, c = {}) => c.med
      ? `His LDL was ${v}${c.before ? ` before ${c.before}` : ''}, and his goal is under ${c.target ?? 2.0}. When should it be re-checked, and what is the next step if it is still above the goal?`
      : `His LDL is ${v} and nothing is recorded as treating it yet. What target should he aim for and how is it usually reached?`,
    askMine: (v, c = {}) => c.med
      ? `My LDL was ${v}${c.before ? ` before ${c.before}` : ''}, and my goal is under ${c.target ?? 2.0}. When should I have it re-checked, and what is the next step if it is still above the goal?`
      : `My LDL is ${v} and nothing is recorded as treating it yet. What target should I aim for, and how is it usually reached?`,
  },
  glucose: {
    zones: [[3, 4, 'warm'], [4, 5.5, 'ok'], [5.5, 7, 'warm'], [7, 8, 'hot']],
    label: 'Fasting blood sugar', short: 'Sugar', unit: 'mmol/L', ref: '',
    scale: { min: 3, max: 8, marks: [5.5, 7.0] },
    assess: v => v >= 7.0 ? ['High', 'hot'] : v >= 5.5 ? ['Borderline', 'warm'] : v >= 4.0 ? ['Normal', 'ok'] : ['Low', 'warm'],
    meaning: v => v >= 5.5 && v < 7 ? `This is his blood sugar before eating. ${v} is still normal, but close to the top. The lab says one more sugar test would be wise.` : `His blood sugar before eating was ${v}.`,
    why: 'Diabetes makes heart problems more likely. A test called HbA1c shows his average sugar over 3 months. He has not had one yet.',
    ask: v => `His fasting sugar was ${v}. Should he have a HbA1c or glucose tolerance test?`,
    askMine: v => `My fasting sugar was ${v}. Should I have a HbA1c or glucose tolerance test?`,
  },
  egfr: {
    zones: [[0, 45, 'hot'], [45, 60, 'warm'], [60, 120, 'ok']],
    label: 'Kidney function (eGFR)', short: 'Kidney', unit: '', ref: '',
    scale: { min: 0, max: 120, marks: [60] },
    assess: v => v >= 60 ? ['Normal', 'ok'] : v >= 45 ? ['Mildly reduced', 'warm'] : ['Reduced', 'hot'],
    meaning: v => `This shows how well his kidneys clean his blood. Over 60 is normal. His is ${v}.`,
    why: 'His kidneys work well. So more tests and medicines are safe for him, like scans that use dye.',
    ask: v => `His eGFR is ${v}. Does that affect which heart tests or medicines suit him?`,
    askMine: v => `My eGFR is ${v}. Does that affect which heart tests or medicines suit me?`,
  },
  hb: {
    zones: [[100, 130, 'warm'], [130, 180, 'ok'], [180, 200, 'warm']],
    label: 'Blood count', short: 'Blood', unit: 'g/L', ref: '',
    scale: { min: 100, max: 200, marks: [130, 180] },
    assess: v => v >= 130 && v <= 180 ? ['Normal', 'ok'] : ['Outside range', 'warm'],
    meaning: v => `This counts the red cells that carry oxygen. His is ${v}, which is normal (130 to 180). His other blood cells were normal too.`,
    why: 'Low blood counts can make you dizzy and out of breath. His is normal, so that is not likely to be the cause.',
    ask: () => 'His blood count is normal. What else could explain breathlessness and dizziness?',
    askMine: () => 'My blood count is normal. What else could explain breathlessness and dizziness?',
  },
  bp: {
    zones: [[90, 140, 'ok'], [140, 160, 'warm'], [160, 180, 'hot']],
    label: 'Blood pressure', short: 'BP', unit: 'mmHg', ref: '37',
    scale: { min: 90, max: 180, marks: [120, 140] },
    assess: v => v >= 160 ? ['High', 'hot'] : v >= 140 ? ['Raised', 'warm'] : ['In range', 'ok'],
    meaning: v => `Top number ${v}.`,
    why: 'High blood pressure makes heart problems more likely. Low pressure when he stands up can make him dizzy.',
    ask: v => `His blood pressure is ${v}. Is that okay for him?`,
    askMine: v => `My blood pressure is ${v}. Is that okay for me?`,
    missing: {
      text: 'There is no reading yet. Blood pressure is one of the biggest causes of heart problems. Low pressure when he stands up can also make him dizzy.',
      how: 'Ask his GP to check it, or buy a home monitor from a chemist (about $60 to $100).',
      ask: 'He has never had a blood pressure reading on file. How should we get one, and what would worry you?',
      askMine: 'I have never had a blood pressure reading on file. How should I get one, and what would worry you?',
    },
  },
};
MEASURES.hba1c = {
  label: 'HbA1c (3-month sugar)', short: 'HbA1c', unit: '%', ref: '30',
  assess: v => v >= 6.5 ? ['Diabetes range', 'hot'] : v >= 5.7 ? ['Borderline', 'warm'] : ['Normal', 'ok'],
  meaning: v => `HbA1c ${v}%.`, why: '', ask: v => `His HbA1c is ${v}%. What does that mean for his heart risk?`,
  askMine: v => `My HbA1c is ${v}%. What does that mean for my heart risk?`,
};

// Lipid panel extras shown under LDL. Targets from the lab report.
export const LIPID_EXTRAS = [
  ['total', 'Total', 4.0], ['nonhdl', 'Non-HDL', 2.5], ['trig', 'Triglycerides', 2.0], ['hdl', 'HDL (good)', -1.0],
];

// Ordered result cards. Missing measures appear only where their absence matters.
// ldl: ldlContext(canon), so the LDL card speaks to his goal and his medicine.
export function resultCards(m, { ldl = null } = {}) {
  const order = ['cac', 'ldl', 'glucose', 'egfr', 'hb', 'bp'];
  return order.map(key => {
    let def = MEASURES[key];
    const hit = m[key];
    if (!hit) return def.missing ? { key, def, missing: true } : null;
    const ctx = key === 'ldl' && ldl ? ldl : undefined;
    if (ctx) def = { ...def, target: ctx.target, zones: [[0, ctx.target, 'ok'], [ctx.target, 4.0, 'warm'], [4.0, 6, 'hot']], scale: { ...def.scale, marks: [ctx.target, 4.0] } };
    const [verdict, tone] = def.assess(hit.value, ctx);
    return { key, def, hit, value: hit.value, verdict, tone, ctx };
  }).filter(Boolean);
}

export function situation({ m, medications = [], notes = [], ldl = null }) {
  const parts = [];
  if (m.cac) parts.push(`Heavy calcium build-up in his heart arteries (score ${Math.round(m.cac.value)}, ${MEASURES.cac.assess(m.cac.value)[0].toLowerCase()}).`);
  const t = ldl?.target ?? 2;
  if (m.ldl && ldl?.med) parts.push(`Cholesterol ${m.ldl.value > t ? 'high' : 'on goal'} at the last test (LDL ${m.ldl.value}${ldl.before ? `, before ${ldl.before}` : ''}); goal under ${t}, now on ${ldl.med.short}.`);
  else if (m.ldl && m.ldl.value > t) parts.push(`Cholesterol high (LDL ${m.ldl.value})${medications.length ? '' : ' with no treatment recorded'}.`);
  const sym = [...notes].filter(n => /symptom/i.test(n.tag)).sort((a, b) => dateKey(a.tsUTC) - dateKey(b.tsUTC)).pop();
  if (sym) parts.push(`Symptoms reported ${fmtDate(sym.tsUTC)}.`);
  return parts.join(' ');
}

export const STAGES = ['Scan done', 'GP review', 'Referred to cardiology', 'Seen by cardiologist', 'Further tests', 'Treatment plan'];

// Corpus references cited by result cards (knowledge/cac-evidence-corpus.md).
export const REF_URLS = {
  5: 'https://www.racgp.org.au/clinical-resources/clinical-guidelines/key-racgp-guidelines/view-all-racgp-guidelines/first-do-no-harm/gp-resources/coronary-artery-calcium-scoring',
  34: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7868100/',
  37: 'https://australianprescriber.tg.org.au/articles/assessing-communicating-and-managing-cardiovascular-disease-risk-a-practical-summary-of-the-2023-guideline.html',
};
