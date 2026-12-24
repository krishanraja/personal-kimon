// Pure data shaping for the record spokes: tasks from knowledge gaps, and the
// history timeline. No DOM; unit tested.
import { extract, MEASURES, dateKey, fmtDate, liveResults } from './metrics.js';
import { noteData, noteSummary } from './kimon-model.js';
import { RESULT_TAG } from './for-doctor.js';

// Plain-English titles for the sheet's standing gaps (reading age 12).
const PLAIN = {
  'degree of actual artery narrowing': 'How narrow his arteries are',
  'current medication list': 'What medicines he takes',
  'blood pressure readings': 'His blood pressure',
  'cardiology appointment date': 'When his heart specialist appointment is',
  'symptom history': 'How he has been feeling',
  'ldl target and treatment plan': 'His cholesterol goal and treatment',
  'family history detail': 'Heart problems in the family',
  'diabetes status': 'Whether he has diabetes',
};
export function plainTask(g) {
  const t = String(g.gap || '').split(/\s+-\s+|\s+\(/)[0].trim();
  return PLAIN[t.toLowerCase()] || t;
}

// Who acts on a gap: 'dad' | 'waiting' | 'gp'. Order matters: a gap the
// cardiologist decides is "waiting", even if a GP is also named.
export function taskGroup(g) {
  const t = `${g.whatAnswersIt || ''} ${g.stepToClose || ''}`;
  if (/\bhim\b|family|check-?in|on (a|next) call/i.test(t)) return 'dad';
  if (/cardiolog|referral|triage/i.test(t)) return 'waiting';
  if (/\bGP\b/.test(t)) return 'gp';
  return 'dad';
}
// him: what this person calls Kimon ("Dad", "Kim").
export const groupsFor = (him = 'Kimon') => [
  ['dad', `Ask ${him}`, 'Things only he can tell you. Add them to your next call.'],
  ['gp', 'Ask his GP', 'Quick things his GP can check or order.'],
  ['waiting', 'Waiting on', 'These get answered at cardiology. Nothing to do yet but follow up.'],
];
export const GROUPS = groupsFor('Dad');

// "Ask cardiologist Q4/Q5" -> the actual question text.
export function taskHow(g, questions = []) {
  const byId = Object.fromEntries(questions.map(q => [q.id, q.question]));
  const step = String(g.stepToClose || '').replace(/\bQ(\d+)(?:\s*\/\s*Q?(\d+))?/g, (m, a, b) => {
    const qs = [byId['Q' + a], b && byId['Q' + b]].filter(Boolean);
    return qs.length ? `"${qs[0]}"` : m;
  });
  const plain = step
    .replace(/\bAsk cardiologist\b/gi, 'Ask at cardiology:')
    .replace(/\bawait referral(?:\/triage)?\b/gi, 'wait for the cardiology referral')
    .replace(/\bConfirm referral sent\b/gi, 'Check the referral was sent')
    .replace(/\bask GP for expected timeframe\b/gi, 'ask his GP how long the wait is')
    .replace(/\bAsk GP\b/g, 'Ask his GP')
    .replace(/\bconsider home BP monitor\b/gi, 'think about a home blood pressure monitor')
    .replace(/\bRaise on a call\b/gi, 'Ask him on a call')
    .replace(/\bStart logging check-ins\b/gi, 'Do a check-in on each call')
    .replace(/\bAdd to next check-in\b/gi, 'Ask him on your next call');
  return plain.replace(/;\s*/g, '. ').replace(/:\s*"/g, ' "').replace(/\s+/g, ' ').trim()
    .replace(/(^|[.?!]"?\s)([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

export function taskStatus(g) {
  return g.status === 'closed' ? 'done' : g.status === 'in-progress' ? 'call' : 'open';
}

function summariseTest(row) {
  const m = extract([row]);
  const bits = [];
  if (m.cac) bits.push(`score ${Math.round(m.cac.value)} (${MEASURES.cac.assess(m.cac.value)[0].toLowerCase()})`);
  if (m.ldl) bits.push(`LDL ${m.ldl.value}`);
  if (m.total && !m.cac) bits.push(`total ${m.total.value}`);
  if (m.glucose) bits.push(`${m.glucose.value} mmol/L`);
  if (m.egfr) bits.push(`eGFR ${m.egfr.value}`);
  if (m.hb && m.hb.fbeNormal) bits.push('all normal');
  if (!bits.length && /within normal limits/i.test(row.result)) bits.push('within normal limits');
  return bits.join(' · ') || clip(row.result, 70);
}
function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  return s.slice(0, n).replace(/\s+\S*$/, '').replace(/[,;:.\s]+$/, '');
}
function firstSentence(s) { return clip(String(s || '').split(/(?<=[.!?])\s/)[0], 90); }
function testTitle(t) { const s = String(t).replace(/\s*\([^)]*\)\s*$/, '').replace(/^CT /, '').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }

// Timeline events, newest first. Test rows by an automated tester are hidden.
export function historyEvents(canon, { him = 'Kimon' } = {}) {
  const ev = [];
  // Corrections and removals resolved; daily typed BP readings live in their
  // own chart, so the timeline keeps labs, scans and photographed results.
  for (const r of liveResults(canon.testResults || []).filter(r => !r.measuredAt)) {
    ev.push({ key: dateKey(r.date), ts: '', kind: /calcium|CT/i.test(r.test) ? 'scan' : 'bloods', title: testTitle(r.test), detail: summariseTest(r) });
  }
  const concerns = new Map();
  for (const n of canon.notes || []) {
    if (n.by === 'claude-test') continue;
    const k = dateKey(n.tsUTC), text = String(n.text || '');
    if (/concern/i.test(n.tag)) {
      const q = (text.match(/CONCERN:\s*([\s\S]*?)(?:\nURGENCY:|$)/) || [, text])[1].trim();
      const urgency = (text.match(/URGENCY:\s*(\w+)/) || [])[1] || '';
      const answer = (text.match(/ANSWER:\s*([\s\S]*?)(?:\nRID:|$)/) || [])[1] || '';
      const prev = concerns.get(q);
      if (prev) { prev.count++; if (n.tsUTC > prev.ts) Object.assign(prev, { key: k, ts: n.tsUTC, urgency, answer: firstSentence(answer) }); }
      else concerns.set(q, { key: k, ts: n.tsUTC, kind: 'concern', title: 'You asked', detail: clip(q, 90), concern: q, urgency, answer: firstSentence(answer), count: 1 });
    } else if (/^(habit|meds-taken|nudge-seen|load-failed|chat-failed)$/.test(n.tag)) {
      continue; // routine taps (summarised on the Dad tab) and the app's own load notes
    } else if (n.tag === 'meds-state') {
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: 'Medicine change', detail: clip(noteSummary(n).replace(/^MEDICINE CHANGE:\s*/, '').replace(/\. List now:[\s\S]*$/, ''), 90) });
    } else if (n.tag === 'feeling') {
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: `How ${him} felt`, detail: clip(noteSummary(n).replace(/^FEELING:\s*/, ''), 90) });
    } else if (n.tag === 'fact') {
      if (/^FACT REMOVED:/.test(text)) continue;
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: 'Leffy learned', detail: clip(text.split('\nDATA: ')[0].replace(/^FACT:\s*/, ''), 90) });
    } else if (n.tag === 'symptom-log' || n.tag === 'body-check') {
      ev.push({ key: k, ts: n.tsUTC, kind: 'symptom', title: n.tag === 'body-check' ? `${him} did his body check` : `${him} logged a symptom`, detail: clip(text.split('\nDATA: ')[0].replace(/^(SYMPTOM|BODY CHECK):\s*/, ''), 90) });
    } else if (n.tag === 'kimon-says') {
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: `${him} said`, detail: clip(text.replace(/^KIMON SAYS:\s*/, ''), 90) });
    } else if (n.tag === 'nudge') {
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: `Nudge from ${n.by}`, detail: clip(text.replace(/^NUDGE:\s*/, ''), 90) });
    } else if (/symptom/i.test(n.tag)) {
      ev.push({ key: k, ts: n.tsUTC, kind: 'symptom', title: 'Symptoms reported', detail: firstSentence(text) });
    } else if (/found-out/i.test(n.tag)) {
      ev.push({ key: k, ts: n.tsUTC, kind: 'found', title: 'Found out', detail: clip(text.replace(/^FOUND OUT[^:]*:\s*/i, ''), 90) });
    } else {
      ev.push({ key: k, ts: n.tsUTC, kind: 'note', title: 'Note', detail: clip(text, 90) });
    }
  }
  ev.push(...concerns.values());
  for (const c of canon.checkins || []) {
    ev.push({ key: dateKey(c.tsUTC || c.tsMelb), ts: c.tsUTC || '', kind: 'checkin', title: `Check-in: ${c.verdict}`, detail: [c.chest !== 'none' && `chest ${c.chest}`, c.breath !== 'none' && `breath ${c.breath}`, c.walking !== 'same' && `walking ${c.walking}`].filter(Boolean).join(' · ') || 'nothing changed' });
  }
  for (const q of canon.questions || []) {
    if (q.status === 'answered' && q.answer) ev.push({ key: dateKey(q.updated), ts: '', kind: 'answer', title: 'Doctor answered', detail: clip(`${q.question} ${q.answer}`, 90) });
  }
  return ev.sort((a, b) => (b.key - a.key) || String(b.ts).localeCompare(String(a.ts)))
    .map(e => ({ ...e, date: e.key ? fmtDate(String(e.key).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3'), { year: true }) : '' }));
}

/* ---------- Letters and results: Kimon's own list of documents ---------- */
// Every non-blood-pressure result in his record, grouped by the document it
// was filed from, with Leffy's read of it where there is one. Newest first.
//  - Rows imported from a letter carry ids "doc-YYYYMMDD-N": one document per
//    stem, joined to the result-read note whose tests they share.
//  - A photo or an emailed document he saved: its result-read note, joined to
//    the rows it names (those rows carry no id).
//  - Anything left (results filed by hand): grouped by date and lab.
// Blood pressure rows stay out: they have their own chart.
export const READ_TAG = RESULT_TAG;
// A blood pressure reading (the chart's), not a letter's line about blood
// pressure: rows from a letter always stay, word for word.
const isBpRow = r => !/^doc-/.test(String(r.id || '')) && /blood pressure|\bBP\b/i.test(`${r.test} ${r.notes || ''}`) && /\b\d{2,3}\s*\/\s*\d{2,3}\b/.test(String(r.result));
const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const isoOf = k => (k ? String(k).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') : '');
// A date key (YYYYMMDD) as a count of days, so gaps across a month end are
// real days: 25 Nov to 2 Dec is 7, never 77.
const dayNo = k => (k ? Math.round(Date.UTC(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100) / 86400000) : 0);

// What a document is, in plain words: its title, "your ..." and "my ...".
export function docKind(text) {
  const t = String(text || '');
  const cardio = /cardiolog|heart specialist/i.test(t);
  if (cardio && /\bletter\b|review|consult/i.test(t)) return { title: 'Cardiologist letter', yours: "Your cardiologist's letter", mine: "my cardiologist's letter" };
  if (/angiogra/i.test(t)) return { title: 'Angiogram report', yours: 'Your angiogram report', mine: 'my angiogram report' };
  if (/\bCT\b|calcium score|\bscan\b|echocardio|ultrasound|x-?ray|\bMRI\b/i.test(t)) return { title: 'Scan report', yours: 'Your scan report', mine: 'my scan report' };
  if (cardio) return { title: 'Cardiologist letter', yours: "Your cardiologist's letter", mine: "my cardiologist's letter" };
  if (/\bletter\b/i.test(t)) return { title: "Doctor's letter", yours: "Your doctor's letter", mine: "my doctor's letter" };
  if (/\bECG\b|electrocardio/i.test(t)) return { title: 'ECG', yours: 'Your ECG', mine: 'my ECG' };
  if (/lipid|cholesterol|\bLDL\b|blood count|\bFBE\b|eGFR|glucose|HbA1c|kidney|liver|urea|electrolyt|haemoglobin|hemoglobin|\bblood\b/i.test(t)) return { title: 'Blood test', yours: 'Your blood test results', mine: 'my blood test results' };
  return { title: 'Report', yours: 'A new report', mine: 'this report' };
}

export function documents(canon = {}) {
  const rows = liveResults(canon.testResults || [])
    .filter(r => !r.measuredAt && !isBpRow(r) && r.result !== 'retracted' && r.source !== 'claude-test' && String(r.result || '').trim());
  const reads = (canon.notes || [])
    .filter(n => n.tag === READ_TAG && n.by !== 'claude-test')
    .map(n => ({ n, d: noteData(n) || {} }))
    .sort((a, b) => String(a.n.tsUTC).localeCompare(String(b.n.tsUTC)));
  const usedRead = new Set(), usedRow = new Set();
  const out = [];
  const readOf = ({ n, d }) => ({ summary: d.summary || '', meaning: d.meaning || '', askNext: d.askNext || '', urgency: d.urgency || '', by: n.by || '', at: n.tsUTC || '' });
  const fromOf = ({ n, d }) => (d.source === 'pdf' ? 'letter' : /^Document from email/i.test(noteSummary(n)) ? 'email' : /^Photo of a result/i.test(noteSummary(n)) ? 'photo' : 'letter');
  const make = (id, from, day, rs, r) => {
    const read = r ? readOf(r) : null;
    const kind = docKind([read?.summary, read?.meaning, ...rs.map(x => `${x.test} ${x.lab || ''}`)].join(' '));
    return { id, from, day, ...kind, read, rows: rs.map(x => ({ test: String(x.test || ''), result: String(x.result || ''), date: x.date, lab: x.lab || '' })) };
  };

  // 1. Letters imported with doc-* ids.
  const stems = new Map();
  rows.forEach((r, i) => {
    const id = String(r.id || '');
    if (!/^doc-/.test(id)) return;
    const stem = id.replace(/-\d+$/, '');
    (stems.get(stem) || stems.set(stem, []).get(stem)).push(i);
    usedRow.add(i);
  });
  for (const [stem, idx] of stems) {
    const rs = idx.map(i => rows[i]);
    const m = stem.match(/doc-(\d{4})(\d{2})(\d{2})/);
    const day = m ? `${m[1]}-${m[2]}-${m[3]}` : isoOf(Math.max(...rs.map(x => dateKey(x.date))));
    const names = new Set(rs.map(x => norm(x.test)));
    // The read whose tests overlap most, taken only when it is this letter's:
    // a letter's read (source pdf), one naming this letter, or one most of
    // whose named tests are this letter's lines. A photo or an emailed
    // document keeps its own read even when it shares a test name with the
    // letter (an HbA1c photo is not the letter with an HbA1c line).
    // Else a letter's read written within two weeks of the letter.
    let best = null, score = 0;
    reads.forEach((r, k) => {
      if (usedRead.has(k)) return;
      const tests = Array.isArray(r.d.tests) ? r.d.tests : [];
      const shared = tests.filter(t => names.has(norm(t))).length;
      const named = r.d.id === stem || r.d.doc === stem;
      const mostly = fromOf(r) === 'letter' && shared * 2 > tests.length;
      if (!(r.d.source === 'pdf' || named || mostly)) return;
      const s = shared + (named ? 100 : 0);
      if (s > score) { best = k; score = s; }
    });
    if (best === null) {
      const d0 = dayNo(dateKey(day));
      best = reads.findIndex((r, k) => {
        const gap = dayNo(dateKey(r.n.tsUTC)) - d0;
        return !usedRead.has(k) && r.d.source === 'pdf' && gap >= 0 && gap <= 14;
      });
      if (best < 0) best = null;
    }
    if (best !== null) usedRead.add(best);
    out.push(make(stem, 'letter', day, rs, best !== null ? reads[best] : null));
  }

  // 2. Photos and emailed documents: each read, with the rows it names.
  reads.forEach((r, k) => {
    if (usedRead.has(k)) return;
    usedRead.add(k);
    const readDay = dateKey(r.n.tsUTC);
    const rs = [];
    for (const t of Array.isArray(r.d.tests) ? r.d.tests : []) {
      let pick = -1;
      rows.forEach((x, i) => {
        if (usedRow.has(i) || norm(x.test) !== norm(t)) return;
        const dk = dateKey(x.date);
        if (readDay && dayNo(dk) > dayNo(readDay) + 1) return;
        if (pick < 0 || dk > dateKey(rows[pick].date)) pick = i;
      });
      if (pick >= 0) { usedRow.add(pick); rs.push(rows[pick]); }
    }
    const day = rs.length ? isoOf(Math.max(...rs.map(x => dateKey(x.date)))) : isoOf(readDay);
    out.push(make(`read-${String(r.n.tsUTC).slice(0, 19)}`, fromOf(r), day, rs, r));
  });

  // 3. Everything else, by date and lab.
  const loose = new Map();
  rows.forEach((r, i) => {
    if (usedRow.has(i)) return;
    const key = `${dateKey(r.date)}|${norm(r.lab)}`;
    (loose.get(key) || loose.set(key, []).get(key)).push(r);
  });
  for (const [key, rs] of loose) out.push(make(`rec-${key}`, 'record', isoOf(key.split('|')[0]), rs, null));

  return out.sort((a, b) => (dateKey(b.day) - dateKey(a.day)) || String(b.read?.at || '').localeCompare(String(a.read?.at || '')));
}

// The one document to tell him about on Today: someone else filed it (what
// he saved himself he has already seen), Leffy read it, it is from the last
// 60 days, and he has not opened it on this phone. Newest first.
export function newDocument(docs = [], seen = [], now = new Date()) {
  const s = new Set(seen);
  return docs.filter(d => d.read && d.read.by && d.read.by !== 'Kimon' && !s.has(d.id)
    && now.getTime() - new Date(d.read.at).getTime() <= 60 * 86400000)
    .sort((a, b) => String(b.read.at).localeCompare(String(a.read.at)))[0] || null;
}

// Leffy's read in whole sentences, for paging. A sentence ends at . ! or ?
// followed by a space or the end, so a number like 1.4 is never split.
export function sentences(text) {
  return String(text || '').split(/(?<=[.!?]+["”’)]?)\s+/).map(x => x.trim()).filter(Boolean);
}

// What Kimon sends Leffy from a document, in his own words.
export function docAsk(doc) {
  return `Can you explain ${doc.mine} from ${fmtDate(doc.day)} in plain words? What does it mean for me, and what should I ask my doctor next?`;
}

// The text he shares with a doctor: the report word for word, then Leffy's
// read, labelled as an AI helper's.
export function docShareText(doc) {
  const lines = [`${doc.title}, ${fmtDate(doc.day, { year: true })}`, '', 'What the report says:', ...doc.rows.map(r => `- ${r.test}: ${r.result}`)];
  if (doc.read && (doc.read.summary || doc.read.meaning)) lines.push('', `Leffy, an AI helper, read it as: ${[doc.read.summary, doc.read.meaning].filter(Boolean).join(' ')}`);
  return lines.join('\n');
}
