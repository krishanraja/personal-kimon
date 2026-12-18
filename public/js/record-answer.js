// Answers his record already holds, on the phone, in under a second: his
// blood pressure, cholesterol, tablets, his letter and his next step. Each
// answer is a short reply plus a card the chat draws (show, don't type).
// Facts from his rows only, worked out by the same code as his own screens.
// Pure: no DOM, no network. Browser and tests.
import { bpSeries, bpInsight, monthLine, fmtDate } from './metrics.js';
import { melbDay, tabletDays } from './kimon-model.js';
import { dailyMeds, currentMeds } from './meds-model.js';
import { myPlan } from './plan-model.js';
import { documents } from './record-model.js';
import { nextQuestions } from './for-doctor.js';

const DAY = 86400000;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const shortName = n => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const andList = n => (n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0] || '');
const avg = rs => rs.length ? { sys: Math.round(rs.reduce((a, r) => a + r.sys, 0) / rs.length), dia: Math.round(rs.reduce((a, r) => a + r.dia, 0) / rs.length), n: rs.length } : null;

// me: person() from people.js. Words for Kimon himself ("your") or for the
// family ("your dad's", "Kim's").
function words(me = {}) {
  const self = !!me.kimon;
  return {
    self,
    poss: self ? 'your' : me.leffyPoss || "Kimon's",
    he: self ? 'you' : me.leffy || 'Kimon',
    subj: self ? 'you' : 'he',
    has: self ? 'have' : 'has',
  };
}

function bp(canon, me, now) {
  const W = words(me);
  const b = bpInsight(canon, now);
  if (!b) return { reply: `There are no blood pressure readings in ${W.poss} record yet.`, card: null };
  const rs = bpSeries(canon.testResults || []).readings;
  const t = now.getTime();
  const wk = avg(rs.filter(r => { const a = t - new Date(r.at).getTime(); return a >= 0 && a < 7 * DAY; }));
  const prev = avg(rs.filter(r => { const a = t - new Date(r.at).getTime(); return a >= 7 * DAY && a < 14 * DAY; }));
  const L = [];
  if (b.month) L.push(monthLine(b.month, cap(W.poss)));
  if (wk) L.push(`This week averages ${wk.sys}/${wk.dia} over ${wk.n} reading${wk.n === 1 ? '' : 's'}${prev && prev.n >= 3 ? (Math.abs(wk.sys - prev.sys) < 3 ? ', about the same as last week' : `, ${Math.abs(wk.sys - prev.sys)} ${wk.sys < prev.sys ? 'lower' : 'higher'} on top than last week`) : ''}.`);
  const day = melbDay(b.latest.at), today = melbDay(now), yest = melbDay(t - DAY);
  L.push(`The last reading was ${b.latest.sys}/${b.latest.dia}, ${day === today ? 'today' : day === yest ? 'yesterday' : 'on ' + fmtDate(day)}.`);
  // The card: each day's top number for two weeks, oldest first.
  const days = [...Array(14)].map((_, i) => { const k = melbDay(t - (13 - i) * DAY); const d = rs.filter(r => melbDay(r.at) === k); return d.length ? Math.round(d.reduce((a, r) => a + r.sys, 0) / d.length) : null; });
  const fig = b.month ? `${b.month.sys}/${b.month.dia}` : wk ? `${wk.sys}/${wk.dia}` : `${b.latest.sys}/${b.latest.dia}`;
  const label = b.month ? (b.month.held ? `Steady for ${b.month.weeks} weeks` : `Average, ${b.month.weeks} weeks`) : wk ? '7-day average' : 'Last reading';
  return { reply: L.join(' '), card: { kind: 'bp', title: 'Blood pressure', fig, label, days, last: `${b.latest.sys}/${b.latest.dia}` } };
}

function cholesterol(canon, me, now) {
  const W = words(me);
  const c = myPlan(canon, now).items.find(x => x.key === 'cholesterol');
  if (!c) return { reply: `There is no cholesterol test or cholesterol tablet in ${W.poss} record yet.`, card: null };
  // His doctors' words, for the family: "your GP" becomes "his GP".
  const own = s => (W.self ? s : String(s).replace(/\byour\b/g, 'his'));
  const L = [`${cap(W.poss)} goal is ${c.goal}${c.source.goal !== 'lab' ? `, from ${own(c.goalWho).replace(/ goal$/, '').replace(/'s$/, '')}` : ''}.`, own(c.now) + '.'];
  if (c.next) L.push(own(c.next) + '.');
  return { reply: L.join(' ').replace(/\.\./g, '.'), card: { kind: 'chol', title: 'Cholesterol', fig: c.status === 'on' ? 'On target' : c.goal, label: own(c.now), next: own(c.next || '') } };
}

function tablets(canon, me, now) {
  const W = words(me);
  if (currentMeds(canon).empty) return { reply: `No medicines are listed in ${W.poss} record yet.`, card: null };
  const daily = dailyMeds(canon);
  if (!daily.length) return { reply: `None of ${W.poss} medicines are taken every day, so there is nothing to tick.`, card: null };
  const set = tabletDays(canon.notes || [], 'Kimon');
  const t = now.getTime();
  const week = [...Array(7)].map((_, i) => set.has(melbDay(t - (6 - i) * DAY)));
  const n = week.filter(Boolean).length;
  const today = week[6];
  const names = andList(daily.map(m => shortName(m.name)));
  const reply = `${W.self ? 'You ticked your' : `${cap(W.he)} ticked his`} tablets on ${n} of the last 7 days (${names}). ${today ? 'Today is ticked.' : "Today isn't ticked yet."}`;
  return { reply, card: { kind: 'tablets', title: 'Tablets', fig: `${n} of 7`, label: 'days ticked', week: week.map((d, i) => (d ? 'done' : i === 6 ? 'today' : 'missed')) } };
}

// The newest letter from a specialist, else the newest document.
function letterDoc(canon) {
  const docs = documents(canon);
  return docs.find(d => /cardiolog|letter/i.test(`${d.title} ${d.rows.map(r => `${r.test} ${r.lab}`).join(' ')}`)) || docs[0] || null;
}

function letter(canon, me) {
  const W = words(me);
  const d = letterDoc(canon);
  if (!d) return { reply: `There are no letters or results in ${W.poss} record yet.`, card: null };
  const read = [d.read?.summary, d.read?.meaning].filter(Boolean).join(' ');
  const first = read ? read.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') : `${d.rows.length} line${d.rows.length === 1 ? '' : 's'} from it are in ${W.poss} record.`;
  return { reply: `${W.self ? d.yours : d.title}, ${fmtDate(d.day)}. ${first}`, card: { kind: 'letter', title: d.title, fig: fmtDate(d.day, { year: true }), label: read ? "Leffy's read" : '', docId: d.id } };
}

function next(canon, me, now) {
  const W = words(me);
  const plan = myPlan(canon, now);
  const chol = plan.items.find(x => x.key === 'cholesterol');
  const q = nextQuestions(canon, now)[0];
  const L = [];
  if (chol?.next) L.push(`On ${W.poss} plan: ${chol.next.replace(/^Next: /, '').replace(/^./, c => c.toLowerCase())}, for ${chol.goal}.`);
  const b = plan.items.find(x => x.key === 'bp');
  if (b) L.push(`Blood pressure: ${b.fig}, ${b.now.charAt(0).toLowerCase()}${b.now.slice(1)}.`);
  // The question's topic, not its words: the full question (with doses) is
  // in For my doctor, where he can tick "I asked this".
  if (q) L.push(`Worth asking ${W.self ? 'your' : 'his'} doctor about: ${q.topic.toLowerCase()}. ${W.self ? 'The exact question is under Health, For my doctor.' : 'The exact question is in his For my doctor page.'}`);
  if (!L.length) return { reply: `Nothing is open in ${W.poss} plan right now.`, card: null };
  return { reply: L.join(' '), card: chol ? { kind: 'chol', title: 'Cholesterol', fig: chol.status === 'on' ? 'On target' : chol.goal, label: W.self ? chol.now : chol.now.replace(/\byour\b/g, 'his'), next: W.self ? chol.next : chol.next.replace(/\byour\b/g, 'his') } : null };
}

const BY = { bp, cholesterol, tablets, letter, next };
// The suggested replies after each kind of answer: the next things people ask.
const REPLIES = {
  bp: self => [self ? 'What does that mean for me?' : 'What does that mean for him?', 'Show my cholesterol', 'What is next?'],
  cholesterol: self => [self ? 'When should I get the test?' : 'When should he get the test?', 'How is my blood pressure?', 'What is next?'],
  tablets: self => ['How is my blood pressure?', 'Show my cholesterol', 'What is next?'],
  letter: self => [self ? 'What does it mean for me?' : 'What does it mean for him?', 'What is next?', 'How is my blood pressure?'],
  next: self => [self ? 'When should I get the test?' : 'When should he get the test?', 'How is my blood pressure?', 'Show my doctor\'s letter'],
};

// An answer in the same shape the model's answers have, so the chat draws,
// saves and recovers it the same way. null when the topic is unknown.
export function recordAnswer(topic, canon = {}, me = {}, now = new Date()) {
  const fn = BY[topic];
  if (!fn) return null;
  const { reply, card } = fn(canon, me, now);
  const self = !!me.kimon;
  const replies = REPLIES[topic](self).map(r => (self ? r : r.replace(/\bmy\b/g, me.himPoss || "Kimon's")));
  return {
    reply, urgency: 'routine', card, replies,
    doNow: [], watchFor: [], askTheDoctor: [], alsoKnow: [], evidence: [], detail: '',
    usedFromRecord: [], learned: [], results: [], limits: '', fromRecord: topic,
  };
}

// For the greeting: one line his record makes true today, or ''.
export function greetingLine(canon = {}, me = {}, now = new Date()) {
  const b = bpInsight(canon, now);
  if (!b?.month) return '';
  return monthLine(b.month, me.kimon ? 'Your' : cap(me.leffyPoss || "Kimon's"));
}
