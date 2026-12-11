// The picture: one ranked list of what his record adds up to, joined from
// every model the app already has (blood pressure, medicine changes, tablets,
// symptoms, letters, the doctor's questions and the quick questions). Better,
// not more: each item says one thing, names the rows it comes from, what it
// bears on, when it matters, and how it ranks.
//
// Rules (tested in test/picture-model.test.js):
// - Arithmetic on his own readings only. A pace is "if this pace holds",
//   never a probability, a forecast or a verdict.
// - Counts before and after a change say "after", never "because".
// - No diagnosis, no dose, no medicine instruction, no reassurance.
// - Triage stays deterministic: the picture carries the red-flag level from
//   the monitor as it is and never lowers it. Red is only for an emergency.
// Pure: no DOM, no network.
import { bpSeries, medChanges, fmtDate, parseDate } from './metrics.js';
import { monitor, melbDay, noteData, tabletDays, TAGS, APP_TAGS, SYMPTOMS, BODY_CHECK } from './kimon-model.js';
import { nextQuestions, appointment, ASKED_TAG } from './for-doctor.js';
import { quickChecks } from './quick-checks.js';
import { symptomTimeline } from './knowledge-bank.js';

const DAY = 86400000;
const iso = v => { const p = parseDate(v); return p ? `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : ''; };
const short = n => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const lc = s => String(s || '').toLowerCase();
// A change in plain words, with no dose: "rosuvastatin was changed".
const changed = c => `${short(c.name).toLowerCase()} ${c.what === 'stopped' ? 'stopped' : c.what === 'restarted' ? 'started again' : 'changed'}`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const HORIZONS = ['now', 'this week', 'next appointment'];

// Words the picture must never use. The test runs every item and the AI
// write-up through this list; the server checks the write-up with it too.
export const BANNED = [
  /\bdiagnos\w*/i, /\bdisease\b/i, /\bangina\b/i, /\bheart attack\b/i, /\bstroke\b/i, /\bhypertensi\w*/i, /\bhypotensi\w*/i,
  /\brisk\w*\b/i, /\bchance\w*\b/i, /\blikel\w*\b/i, /\bunlikely\b/i, /\bprobab\w*\b/i, /\bodds\b/i, /\bpredict\w*\b/i,
  /\bbecause\b/i, /\bdue to\b/i, /\bcaused?\b/i,
  /\byou should\b/i, /\bhe should\b/i, /\bshould (take|stop|start|increase|reduce|lower|raise)\b/i, /\b(take|stop|start|increase|reduce|double|halve|skip)\s+(your|his|the|a)\s+\w*\s*(tablet|dose|medicine|pill)/i,
  /\bmg\b/i, /\bdose\b/i, /\bdon'?t worry\b/i, /\bnothing to worry\b/i, /\bnormal\b/i, /\bfine\b/i, /\breassur\w*/i,
  /—/,
];
export function wordingProblems(text) {
  return BANNED.filter(re => re.test(String(text || ''))).map(re => String(re));
}

// Daily average top number for the last `days` days, oldest first.
function dailySys(rs, now, days) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = melbDay(now.getTime() - i * DAY);
    const day = rs.filter(r => melbDay(r.at) === key);
    out.push(day.length ? Math.round(day.reduce((a, r) => a + r.sys, 0) / day.length) : null);
  }
  return out;
}

// Least-squares slope (mmHg a day) through the days that have a reading.
function slope(vals) {
  const pts = vals.map((v, i) => [i, v]).filter(p => p[1] !== null);
  if (pts.length < 2) return 0;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return den ? num / den : 0;
}

// His own home target, only when his record states one: a profile value
// ("130/80") or a letter that names a home or blood pressure target.
export function bpTarget(canon = {}) {
  const re = /(\d{2,3})\s*\/\s*(\d{2,3})/;
  const p = String(canon.profile?.bp_target || canon.profile?.['BP target'] || '').match(re);
  if (p) return { sys: +p[1], dia: +p[2], from: 'profile', id: 'profile:bp_target' };
  const rows = (canon.testResults || []).filter(r => /target|goal|aim/i.test(`${r.result} ${r.notes}`) && /(blood pressure|\bBP\b)/i.test(`${r.test} ${r.result} ${r.notes}`))
    .sort((a, b) => iso(b.date).localeCompare(iso(a.date)));
  for (const r of rows) {
    const m = String(`${r.result} ${r.notes}`).match(/(?:target|goal|aim)[^\d]{0,30}(\d{2,3})\s*\/\s*(\d{2,3})/i);
    if (m) return { sys: +m[1], dia: +m[2], from: 'letter', id: r.id || `result:${iso(r.date)}:${r.test}`, date: iso(r.date) };
  }
  return null;
}

/* ---------- 1. blood pressure: where it is heading, against his own target ---------- */
function bpPace(canon, now, w) {
  const rs = bpSeries(canon.testResults || []).readings;
  const recent = rs.filter(r => now.getTime() - new Date(r.at).getTime() <= 21 * DAY);
  const daily = dailySys(rs, now, 21);
  const have = daily.filter(v => v !== null).length;
  if (recent.length < 6 || have < 6) return null;
  const perWeek = Math.round(slope(daily) * 7 * 10) / 10;
  const avg = Math.round(recent.reduce((a, r) => a + r.sys, 0) / recent.length);
  const avgDia = Math.round(recent.reduce((a, r) => a + r.dia, 0) / recent.length);
  const target = bpTarget(canon);
  const flat = Math.abs(perWeek) < 1;
  const dir = flat ? 'steady' : perWeek < 0 ? 'down' : 'up';
  let headline, reach = null, consequence = 2, novelty = flat ? 0.6 : 1.2;
  const span = `over the last 3 weeks`;
  if (target) {
    const gap = avg - target.sys;
    if (gap <= 0) {
      headline = `${w.Poss} top number has averaged ${avg} ${span}, at or under the ${target.sys} target in ${w.poss} record.`;
      consequence = 1; novelty *= 0.8;
    } else if (perWeek < -0.9) {
      const weeks = gap / -perWeek;
      reach = melbDay(now.getTime() + Math.round(weeks * 7) * DAY);
      headline = `${w.Poss} top number is coming down about ${Math.abs(perWeek)} a week. If this pace holds, it reaches the ${target.sys} target around ${fmtDate(reach)}.`;
    } else if (perWeek > 0.9) {
      headline = `${w.Poss} top number is going up about ${perWeek} a week, ${gap} above the ${target.sys} target in ${w.poss} record. If this pace holds, the gap grows.`;
      consequence = 3; novelty = 1.4;
    } else {
      headline = `${w.Poss} top number has held about ${avg} ${span}, ${gap} above the ${target.sys} target in ${w.poss} record.`;
      consequence = 2.5;
    }
  } else {
    headline = dir === 'steady'
      ? `${w.Poss} top number has held about ${avg} ${span}. ${w.Poss} record has no home target to compare it with.`
      : `${w.Poss} top number is going ${dir} about ${Math.abs(perWeek)} a week ${span}. ${w.Poss} record has no home target to compare it with.`;
  }
  return {
    id: 'bp-pace', kind: 'pace', headline, bearsOn: 'blood pressure', horizon: target && avg > target.sys && perWeek > 0.9 ? 'this week' : 'next appointment',
    evidence: recent.map(r => r.id || `bp:${r.at}`).concat(target ? [target.id] : []),
    parts: { consequence, novelty, quality: Math.min(1, recent.length / 14) },
    figure: { value: `${avg}/${avgDia}`, label: '3-week average' },
    visual: { type: 'spark', values: daily, target: target?.sys ?? null },
    facts: { perWeek, avg, avgDia, target: target ? `${target.sys}/${target.dia}` : null, reach, n: recent.length },
    blocker: target ? null : 'No home target in the record',
  };
}

/* ---------- 2. tablets around a medicine change ---------- */
function tabletsAroundChange(canon, now, w) {
  const changes = medChanges(canon);
  const c = changes[changes.length - 1];
  if (!c) return null;
  const days = tabletDays(canon.notes || [], null);
  if (!days.size) return null;
  const at = new Date(c.ts).getTime();
  const window = Math.min(14, Math.floor((now.getTime() - at) / DAY));
  if (window < 5) return null;
  const count = (from, n) => { let k = 0; for (let i = 0; i < n; i++) if (days.has(melbDay(from + i * DAY))) k++; return k; };
  const before = count(at - window * DAY, window), after = count(at + DAY, window);
  const drop = before - after;
  const name = short(c.name).toLowerCase();
  const headline = `Tablets ticked ${before} of ${window} days before ${changed(c)} on ${fmtDate(c.day)}, and ${after} of ${window} after.`;
  return {
    id: `tablets:${c.day}`, kind: 'adherence', headline, bearsOn: 'tablets', horizon: drop >= 3 ? 'this week' : 'next appointment',
    evidence: [`change:${c.ts}`, ...[...days].filter(d => Math.abs(new Date(`${d}T12:00:00Z`).getTime() - at) <= window * DAY).map(d => `tablets:${d}`)],
    parts: { consequence: drop >= 3 ? 2.5 : 1.5, novelty: drop >= 3 ? 1.4 : drop <= -2 ? 1 : 0.7, quality: 0.9 },
    figure: { value: `${after}/${window}`, label: `days after ${name} changed` },
    visual: { type: 'bars', before, after, of: window },
    facts: { before, after, of: window, change: c },
  };
}

/* ---------- 3. symptoms that come together ---------- */
function symptomDays(canon) {
  const out = []; // { day, id, ts }
  for (const n of canon.notes || []) {
    if (APP_TAGS.includes(n.tag)) continue;
    const d = noteData(n);
    if (n.tag === TAGS.symptom && d?.symptom) out.push({ day: melbDay(n.tsUTC), id: d.symptom, ts: n.tsUTC, level: d.level || 'soon' });
    if (n.tag === TAGS.check && d?.answers) for (const q of BODY_CHECK) {
      const o = q.opts.find(x => x[0] === d.answers[q.id]);
      if (o && o[2] >= 1) out.push({ day: melbDay(n.tsUTC), id: q.id, ts: n.tsUTC, level: d.level || 'soon' });
    }
  }
  return out;
}
const LABELS = { chest: 'chest pain', breath: 'out of breath', dizzy: 'dizzy', racing: 'heart racing', tired: 'very tired', swelling: 'swollen ankles', walking: 'walking less far', other: 'something else' };
const label = id => LABELS[id] || lc(id);
function togetherSymptoms(canon, now, w) {
  const all = symptomDays(canon).filter(x => now.getTime() - new Date(x.ts).getTime() <= 60 * DAY);
  const ids = [...new Set(all.map(x => x.id))];
  let best = null;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = all.filter(x => x.id === ids[i]), b = all.filter(x => x.id === ids[j]);
    const pairs = a.filter(x => b.some(y => Math.abs(new Date(`${x.day}T12:00:00Z`) - new Date(`${y.day}T12:00:00Z`)) <= DAY));
    const k = new Set(pairs.map(x => x.day)).size;
    if (k >= 2 && (!best || k > best.k)) best = { a: ids[i], b: ids[j], k, na: new Set(a.map(x => x.day)).size, ev: [...pairs.map(x => `note:${x.ts}`), ...b.filter(y => pairs.some(x => Math.abs(new Date(`${x.day}T12:00:00Z`) - new Date(`${y.day}T12:00:00Z`)) <= DAY)).map(y => `note:${y.ts}`)] };
  }
  // Readings on the days a symptom came up, against the rest.
  const rs = bpSeries(canon.testResults || []).readings.filter(r => now.getTime() - new Date(r.at).getTime() <= 60 * DAY);
  const focus = best ? [best.a, best.b].find(id => id === 'dizzy') || best.a : all.some(x => x.id === 'dizzy') ? 'dizzy' : null;
  let bpNote = '', bpFacts = null;
  if (focus) {
    const symDays = new Set(all.filter(x => x.id === focus).map(x => x.day));
    const on = rs.filter(r => symDays.has(melbDay(r.at))), off = rs.filter(r => !symDays.has(melbDay(r.at)));
    if (on.length >= 2 && off.length >= 5) {
      const a = Math.round(on.reduce((s, r) => s + r.sys, 0) / on.length), b = Math.round(off.reduce((s, r) => s + r.sys, 0) / off.length);
      if (Math.abs(a - b) >= 5) { bpNote = ` On ${label(focus)} days ${w.poss} top number averaged ${a}, against ${b} on other days.`; bpFacts = { on: a, off: b, n: on.length }; }
    }
  }
  if (!best && !bpFacts) return null;
  const lead = best ? `${cap(label(best.a))} and ${label(best.b)} came up within a day of each other ${plural(best.k, 'time')} in 2 months.` : `${cap(label(focus))} came up on ${plural(new Set(all.filter(x => x.id === focus).map(x => x.day)).size, 'day')} in 2 months.`;
  // The knowledge bank's timeline says whether this is new this month.
  const tl = symptomTimeline(canon, now).filter(t => [best?.a, best?.b, focus].includes(t.id));
  const fresh = tl.some(t => t.trend === 'new this month' || t.trend === 'more often');
  const worst = all.reduce((m, x) => Math.max(m, { routine: 0, soon: 1, urgent: 2, emergency: 3 }[x.level] ?? 1), 0);
  return {
    id: `together:${best ? `${best.a}+${best.b}` : focus}`, kind: 'symptoms', headline: (lead + bpNote).trim(), bearsOn: 'symptoms',
    horizon: worst >= 2 ? 'now' : 'this week',
    evidence: [...new Set([...(best?.ev || []), ...(bpFacts ? rs.map(r => r.id || `bp:${r.at}`).slice(0, 10) : [])])],
    parts: { consequence: worst >= 2 ? 3 : 2, novelty: (best ? 1.2 : 1) * (fresh ? 1.25 : 1), quality: Math.min(1, ((best?.k || 0) + (bpFacts?.n || 0)) / 4) },
    figure: { value: String(best ? best.k : bpFacts.n), label: best ? 'times together' : `${label(focus)} days` },
    visual: bpFacts ? { type: 'pair', a: bpFacts.on, b: bpFacts.off } : { type: 'dots', n: best.k },
    facts: { pair: best ? [best.a, best.b] : null, times: best?.k || 0, bp: bpFacts, fresh },
  };
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- 4. what has changed since the last cardiology contact ---------- */
export function lastCardiology(canon = {}, now = new Date()) {
  const rows = (canon.testResults || []).filter(r => /cardiolog|heart specialist/i.test(`${r.test} ${r.lab} ${r.notes}`) || String(r.id || '').startsWith('doc-'));
  const fromRows = rows.map(r => ({ day: iso(r.date), id: r.id || `result:${iso(r.date)}:${r.test}`, what: /letter|review|consult/i.test(r.test) ? 'letter' : 'result' })).filter(x => x.day);
  const a = appointment(canon, now);
  const visit = a && a.status !== 'upcoming' ? [{ day: a.date, id: `appt:${a.date}`, what: 'appointment' }] : [];
  return [...fromRows, ...visit].filter(x => x.day <= melbDay(now)).sort((x, y) => y.day.localeCompare(x.day))[0] || null;
}
function sinceContact(canon, now, w) {
  const c = lastCardiology(canon, now);
  if (!c) return null;
  const from = new Date(`${c.day}T23:59:59+11:00`).getTime();
  const rs = bpSeries(canon.testResults || []).readings;
  const after = rs.filter(r => new Date(r.at).getTime() > from), before = rs.filter(r => new Date(r.at).getTime() <= from && from - new Date(r.at).getTime() <= 28 * DAY);
  const changes = medChanges(canon).filter(x => new Date(x.ts).getTime() > from);
  const syms = symptomDays(canon).filter(x => new Date(x.ts).getTime() > from);
  const results = (canon.testResults || []).filter(r => !/blood pressure|\bBP\b/i.test(r.test) && iso(r.date) > c.day);
  const bits = [];
  let avg = null, pre = null;
  if (after.length) {
    avg = Math.round(after.reduce((s, r) => s + r.sys, 0) / after.length);
    pre = before.length >= 3 ? Math.round(before.reduce((s, r) => s + r.sys, 0) / before.length) : null;
    bits.push(`${plural(after.length, 'reading')} averaging ${avg}${pre !== null ? ` (was ${pre})` : ''}`);
  }
  for (const x of changes) bits.push(changed(x));
  const symIds = [...new Set(syms.map(x => x.id))];
  if (symIds.length) bits.push(`${symIds.map(label).join(' and ')} on ${plural(new Set(syms.map(x => x.day)).size, 'day')}`);
  if (results.length) bits.push(plural(new Set(results.map(r => iso(r.date))).size, 'new result'));
  if (!bits.length) return null;
  const weeks = Math.floor((now.getTime() - from) / (7 * DAY));
  const headline = `Since the cardiology ${c.what} on ${fmtDate(c.day)}: ${bits.join('; ')}.`;
  return {
    id: `since:${c.day}`, kind: 'since', headline, bearsOn: 'since the last cardiology contact', horizon: 'next appointment',
    evidence: [c.id, ...after.map(r => r.id || `bp:${r.at}`), ...changes.map(x => `change:${x.ts}`), ...syms.map(x => `note:${x.ts}`)],
    parts: { consequence: changes.length || symIds.length ? 2.5 : 1.5, novelty: Math.min(1.5, 0.6 + bits.length * 0.25), quality: Math.min(1, after.length / 10 + 0.3) },
    figure: { value: String(weeks), label: weeks === 1 ? 'week since' : 'weeks since' },
    visual: { type: 'count', n: bits.length },
    facts: { contact: c, readings: after.length, changes: changes.length, symptoms: symIds, results: results.length, weeks, avg, pre, rest: bits.slice(after.length ? 1 : 0) },
  };
}

/* ---------- 5. what to ask next, and what is blocking it ---------- */
function askNext(canon, now, w, pace) {
  const qs = nextQuestions(canon, now);
  const a = appointment(canon, now);
  const blockers = [];
  if (!a) blockers.push('no appointment date in the record');
  else if (a.status === 'unknown' || a.status === 'waiting' || a.status === 'results-not-recorded') blockers.push(`the ${a.kind} result from ${fmtDate(a.date)} is not in the record yet`);
  else if (a.status === 'moved') blockers.push('the new appointment date is not recorded');
  else if (a.status === 'results-in') blockers.push('no next appointment is booked');
  if (pace?.blocker) blockers.push('the record has no home blood pressure target');
  const pending = quickChecks(canon, now).filter(q => /^appt:/.test(q.id));
  if (pending.length) blockers.push('a quick question about the appointment is waiting for an answer');
  const q = qs[0];
  const ask = q ? q.ask : pace?.blocker ? `What home blood pressure do you want ${w.me === 'you' ? 'me' : 'him'} to stay under?` : null;
  if (!ask) return null;
  const upcoming = a && a.status === 'upcoming' && (new Date(`${a.date}T12:00:00Z`).getTime() - now.getTime()) <= 14 * DAY;
  return {
    id: `ask:${q ? q.id : 'bp-target'}`, kind: 'ask', headline: `Ask next: ${ask}`, question: ask, bearsOn: q ? lc(q.topic) : 'blood pressure',
    horizon: upcoming ? 'this week' : 'next appointment',
    evidence: [q ? `question:${q.id}` : 'profile:bp_target', ...(a ? [`appt:${a.date}`] : [])],
    blocker: blockers.length ? cap(blockers.join('; ')) + '.' : null,
    parts: { consequence: 2.5, novelty: blockers.length ? 1.2 : 0.9, quality: 0.9 },
    figure: { value: String(qs.length || 1), label: qs.length === 1 || !qs.length ? 'question ready' : 'questions ready' },
    visual: { type: 'count', n: qs.length || 1 },
    facts: { questions: qs.map(x => x.id), blockers },
  };
}

/* ---------- monitor alerts, carried as they are ---------- */
function watching(canon, now, w) {
  const m = monitor(canon, now);
  return m.alerts.map(x => ({
    id: `alert:${x.ts}`, kind: x.level === 'emergency' ? 'emergency' : 'watching', urgency: x.level,
    headline: x.level === 'emergency'
      ? `${w.Me === 'You' ? 'You' : w.Him} logged: ${x.text.replace(/^(SYMPTOM|BODY CHECK):\s*/, '')}. Call 000 now.`
      : `Watching: ${x.text.replace(/^(SYMPTOM|BODY CHECK):\s*/, '')} (${fmtDate(melbDay(x.ts))}).`,
    bearsOn: 'symptoms', horizon: 'now', evidence: [`note:${x.ts}`],
    parts: { consequence: x.level === 'emergency' ? 10 : 3, novelty: 1.5, quality: 1 },
    figure: { value: fmtDate(melbDay(x.ts)), label: 'logged' }, visual: { type: 'dot' },
  }));
}

// whose: 'family' (his, Dad) or 'kimon' (your).
export function picture(canon = {}, now = new Date(), { whose = 'family', him = 'Kimon' } = {}) {
  const w = whose === 'kimon'
    ? { Poss: 'Your', poss: 'your', Me: 'You', me: 'you', Him: 'You' }
    : { Poss: 'His', poss: 'his', Me: him, me: 'him', Him: him };
  const pace = bpPace(canon, now, w);
  const items = [
    ...watching(canon, now, w), pace, tabletsAroundChange(canon, now, w), togetherSymptoms(canon, now, w), sinceContact(canon, now, w), askNext(canon, now, w, pace),
  ].filter(Boolean).map(x => ({ ...x, score: Math.round(x.parts.consequence * x.parts.novelty * x.parts.quality * 100) / 100 }));
  // Emergencies first, always; then by score.
  items.sort((a, b) => (b.kind === 'emergency') - (a.kind === 'emergency') || b.score - a.score);
  const urgency = items.reduce((m, x) => (x.urgency && ['routine', 'soon', 'urgent', 'emergency'].indexOf(x.urgency) > ['routine', 'soon', 'urgent', 'emergency'].indexOf(m) ? x.urgency : m), 'routine');
  return { items, top: items.slice(0, 3), urgency };
}

// The picture as text for the AI write-up and for Leffy's context.
export function pictureText(p) {
  return p.items.map((x, i) => `${i + 1}. [${x.horizon}; bears on ${x.bearsOn}; score ${x.score}] ${x.headline}${x.blocker ? ` Blocked: ${x.blocker}` : ''} (evidence: ${x.evidence.slice(0, 6).join(', ')}${x.evidence.length > 6 ? ', ...' : ''})`).join('\n');
}

export { ASKED_TAG };

// The picture's own words for one item: the question quoted from the doctor
// list (for-doctor.js) is his to ask, so it is left out of the check.
export function itemWords(x) {
  return [String(x.headline).replace(x.question || '\u0000', ''), x.blocker || ''].join(' ');
}
