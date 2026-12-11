// The 3 December check-up: the record works facts out so they cannot go
// stale (LDL goal, past appointment, conditions), new quick questions, his
// month in one line, the weekly check-in in Today's slot, and Kimon's own
// words when he asks Leffy. Invented data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MEASURES, ldlGoal, ldlContext, lipidMed, resultCards, extract, bpInsight, bpLines, monthLine, situation } from '../public/js/metrics.js';
import { quickChecks, todaysQuestion, quickNote, todaysSlot, checkInDue, weekStart, QUICK_TAG } from '../public/js/quick-checks.js';
import { appointment, apptLine, summaryLines, doctorSummary, conditionLines, nextQuestions } from '../public/js/for-doctor.js';
import { noteText } from '../public/js/kimon-model.js';
import { checkMedWrite } from '../public/js/med-catalog.js';
import { WHATS_NEW } from '../public/js/whats-new.js';
import { createSheetApi } from '../scripts/gas-emulator.mjs';

const DAY = 86400000;
const NOW = new Date('2026-12-03T02:00:00Z'); // Thursday 3 Dec, 1pm in Melbourne
const bp = (sys, dia, at) => ({ date: at.slice(0, 10), test: 'Blood pressure', result: `${sys}/${dia} mmHg`, notes: 'Typed in on the phone', source: 'Kimon', measuredAt: at, id: 'r-' + at });
const note = (tag, summary, data, ts, by = 'Kimon') => ({ tsUTC: ts, by, tag, text: noteText(summary, data) });
const days = (from, n, f) => Array.from({ length: n }, (_, i) => f(new Date(new Date(from).getTime() + i * DAY).toISOString(), i));

function canon() {
  return {
    profile: { next_appointment: '2026-11-16', pathway_stage: 'Treatment plan' },
    conditions: [
      { name: 'Query coronary artery disease (invented)', status: 'under_investigation', since: '2026-09-01', notes: 'Example only', source: 'test', updated: '2026-10-01' },
      { name: 'Raised cholesterol (invented)', status: 'active', since: '2026-08-01', notes: 'Example only', source: 'test', updated: '2026-10-01' },
    ],
    testResults: [
      { date: '2026-08-20', test: 'Fasting lipid studies', result: 'Total 6.9, LDL-C 4.5, HDL-C 1.4', lab: 'Example Lab', source: 'referral_scan' },
      { date: '2026-09-10', test: 'CT coronary artery calcium score', result: 'Total 800 Agatston (LM 100, LAD 500, LCx 120, RCA 80)', lab: 'Example Clinic', source: 'referral_scan' },
      { date: '2026-11-16', test: 'CT coronary angiogram: RCA', result: 'Mild stenosis (invented)', lab: 'Example Radiology', source: 'Kimon', id: 'doc-x-1' },
      { date: '2026-11-17', test: 'Cardiologist review (invented)', result: 'Non-obstructive coronary artery disease. Plan: statin dose up; targets LDL <1.4; continue BP management; no routine cardiology follow-up', lab: 'Example Cardiology', source: 'Kimon', id: 'doc-x-2' },
      // Steady about 120/78 from 5 Nov to 3 Dec.
      ...days('2026-11-04T22:00:00.000Z', 29, (at, i) => bp(118 + (i % 5), 77 + (i % 3), at)),
    ],
    medications: [
      { name: 'Rosuvastatin', dose: '20 mg', frequency: 'Night', started: '', status: 'current' },
      { name: 'Aspirin (low dose)', dose: '100 mg', frequency: 'Morning', started: '', status: 'current' },
      { name: 'Candesartan', dose: '32 mg', frequency: 'Night', started: '', status: 'stopped' },
      { name: 'Medicine T', dose: '50 mg', frequency: 'Before a test or procedure', started: '', status: 'stopped' },
    ],
    changelog: [
      { ts: '2026-11-04T00:00:00.000Z', tab: 'Medications', key: 'Rosuvastatin', old: '(none)', new: 'current', by: 'Kimon' },
      { ts: '2026-11-04T00:03:00.000Z', tab: 'Medications', key: 'Candesartan.status', old: 'current', new: 'stopped', by: 'Kimon' },
      { ts: '2026-11-16T10:00:00.000Z', tab: 'Medications', key: 'Medicine T.status', old: 'current', new: 'stopped', by: 'Kimon' },
      { ts: '2026-11-23T13:01:00.000Z', tab: 'Medications', key: 'Rosuvastatin.dose', old: '10 mg', new: '20 mg', by: 'Kimon' },
    ],
    questions: [
      { id: 'Q5', question: 'What cholesterol target should we aim for?', status: 'answered', answer: 'LDL-C:<1.8 mmol/L (from the lab report)', updated: '2026-11-04' },
      { id: 'Q7', question: 'How often should he be reviewed, and by whom (GP vs cardiologist)?', status: 'answered', answer: 'GP manages (cardiologist letter)', updated: '2026-11-23' },
    ],
    gaps: [{ id: 'G4', gap: 'Cardiology appointment date', status: 'closed' }],
    notes: [
      ...days('2026-11-04T22:01:00.000Z', 29, at => note('meds-taken', 'MEDS: taken', { meds: ['Rosuvastatin', 'Aspirin (low dose)'] }, at)),
      note('body-check', 'BODY CHECK', { answers: { breath: 'no', chest: 'no', dizzy: 'no', racing: 'no', walking: 'same' } }, '2026-11-21T22:00:00.000Z'),
    ],
    checkins: [],
  };
}
const answer = (c, check, k, ts = NOW.toISOString()) => {
  const n = quickNote(check, check.opts.find(o => o.k === k));
  c.notes.push(note(n.tag, n.summary, n.data, ts));
  return n;
};

/* ---------- A1: the record cannot go stale ---------- */
test('the LDL goal comes from the newest result or letter, else the lab 2.0', () => {
  assert.deepEqual(ldlGoal(canon()), { value: 1.4, day: '2026-11-17', from: 'cardiologist' });
  const c = canon(); c.testResults = c.testResults.filter(r => r.id !== 'doc-x-2');
  assert.deepEqual(ldlGoal(c), { value: 1.8, day: '2026-11-04', from: 'doctor' }); // the lab range he typed in
  c.questions = [];
  assert.equal(ldlGoal(c).value, 2.0);
  assert.equal(ldlGoal(c).from, 'lab');
});

test('the LDL card names his goal and his statin, never "nothing is treating it"', () => {
  const c = canon(), m = extract(c.testResults), ldl = ldlContext(c, m);
  assert.equal(ldl.before, 'rosuvastatin');
  const card = resultCards(m, { ldl }).find(x => x.key === 'ldl');
  assert.equal(card.def.target, 1.4);
  assert.deepEqual(card.def.scale.marks, [1.4, 4.0]);
  assert.equal(card.verdict, 'Before treatment');
  const meaning = card.def.meaning(card.value, card.ctx);
  assert.match(meaning, /cardiologist's goal is under 1\.4/);
  assert.match(meaning, /before rosuvastatin/);
  assert.match(meaning, /rosuvastatin 20 mg/);
  const ask = card.def.ask(card.value, card.ctx);
  assert.doesNotMatch(ask, /nothing is recorded/);
  assert.match(ask, /under 1\.4/);
  assert.match(situation({ m, medications: c.medications, notes: c.notes, ldl }), /goal under 1\.4, now on rosuvastatin/);
  // With no cholesterol medicine on the list, the old line still stands.
  c.medications = c.medications.filter(x => x.name !== 'Rosuvastatin');
  const bare = ldlContext(c, m);
  assert.match(MEASURES.ldl.ask(4.5, bare), /nothing is recorded as treating it yet/);
});

test('an LDL taken after the statin started but before the dose went up says so', () => {
  const c = canon();
  c.medications[0].started = '2026-10-01';
  c.testResults.push({ date: '2026-11-10', test: 'Lipids', result: 'LDL-C 2.1', lab: 'Example Lab', source: 'Kimon' });
  const ldl = ldlContext(c);
  assert.equal(ldl.before, 'rosuvastatin went up to 20 mg');
  assert.equal(lipidMed(c).started, '2026-10-01');
});

test('a past appointment reads as not booked; Leffy is told so', () => {
  const c = canon();
  const a = appointment(c, NOW);
  assert.equal(a.status, 'results-in');
  assert.match(apptLine(a), /No new appointment booked\.$/);
  assert.doesNotMatch(apptLine({ date: '2026-12-20', kind: 'appointment', status: 'upcoming' }), /No new appointment/);
});

test('conditions are phrased from the newest specialist review and the pathway stage', () => {
  const [cad, chol] = conditionLines(canon());
  assert.match(cad, /investigated: Cardiologist review \(invented\) on 17 Nov 2026 found non-obstructive coronary artery disease; pathway now "Treatment plan"/);
  assert.doesNotMatch(cad, /under_investigation/);
  assert.match(chol, /\[active\]/);
  // No review yet, but the pathway has moved on: say the entry is older.
  const c = canon(); c.testResults = c.testResults.filter(r => r.id !== 'doc-x-2');
  assert.match(conditionLines(c)[0], /under_investigation, written before his pathway reached "Treatment plan"/);
});

/* ---------- A2: quick questions have something to ask again ---------- */
test('the new quick questions come from his medicine, results and appointment', () => {
  const ids = quickChecks(canon(), NOW).map(x => x.id);
  assert.deepEqual(ids, ['aches:Rosuvastatin:20 mg', 'ldl-recheck:2026-08-20', 'started:Rosuvastatin', 'next-visit:2026-11-16']);
});

test('muscle aches are asked only for about 4 weeks after the dose went up', () => {
  const later = new Date(new Date('2026-11-23T13:01:00Z').getTime() + 29 * DAY);
  assert.ok(!quickChecks(canon(), later).some(x => x.kind === 'aches'));
  const c = canon(); c.changelog[3] = { ...c.changelog[3], old: '20 mg', new: '10 mg' }; // a lower dose is not asked about
  assert.ok(!quickChecks(c, NOW).some(x => x.kind === 'aches'));
  const q = quickChecks(canon(), NOW).find(x => x.kind === 'aches');
  assert.match(q.q, /since your Rosuvastatin went up to 20 mg/);
  assert.ok(q.opts.find(o => o.k === 'bad').say);
});

test('the cholesterol re-check: done opens the photo, booked and not yet come back later', () => {
  const c = canon();
  const q = quickChecks(c, NOW).find(x => x.kind === 'cholesterol');
  assert.match(q.q, /Your last one was on 20 Aug, before rosuvastatin\./);
  assert.equal(q.opts.find(o => o.k === 'done').then, 'photo');
  answer(c, q, 'booked');
  assert.ok(!quickChecks(c, new Date(NOW.getTime() + 27 * DAY)).some(x => x.kind === 'cholesterol'));
  const again = quickChecks(c, new Date(NOW.getTime() + 28 * DAY)).find(x => x.kind === 'cholesterol');
  assert.equal(again.q, 'Has your cholesterol blood test been done yet?');
  // A new LDL after the statin closes it for good.
  c.testResults.push({ date: '2026-12-10', test: 'Lipids', result: 'LDL-C 1.6', lab: 'Example Lab', source: 'Kimon' });
  assert.ok(!quickChecks(c, new Date('2026-12-12T02:00:00Z')).some(x => x.kind === 'cholesterol'));
});

test('the statin start month writes only the start, through the real sheet script', () => {
  const q = quickChecks(canon(), NOW).find(x => x.id === 'started:Rosuvastatin');
  assert.deepEqual(q.opts.map(o => o.label), ['November 2026', 'October 2026', 'September 2026', 'August 2026', 'Earlier', "I'm not sure"]);
  const w = q.opts[1].writes[0];
  assert.deepEqual(w, { action: 'medication', payload: { name: 'Rosuvastatin', started: '2026-10-15', existing: true } });
  assert.equal(checkMedWrite(w.payload), null);
  const s = createSheetApi({ secret: 's', seed: { medications: [{ name: 'Rosuvastatin', dose: '20 mg', frequency: 'Night', started: '', status: 'current', source: 'app', updated: '' }] } });
  const { existing, ...clean } = w.payload;
  assert.equal(s.post({ secret: 's', action: 'medication', payload: clean, by: 'Kimon', opId: 'o1' }).ok, true);
  const row = s.get({ secret: 's', action: 'read' }).medications[0];
  assert.equal(row.dose, '20 mg');
  assert.equal(row.frequency, 'Night');
  assert.equal(row.status, 'current');
  const read = { ...canon(), medications: [{ ...canon().medications[0], started: row.started }] };
  assert.equal(lipidMed(read).started, '2026-10-15');
  assert.ok(!quickChecks(read, NOW).some(x => x.id === 'started:Rosuvastatin'));
});

test('next visit: asked once after the appointment has passed; "not sure" again in 30 days', () => {
  const c = canon();
  const q = quickChecks(c, NOW).find(x => x.kind === 'visit');
  assert.equal(q.q, 'When do you next see a doctor about your heart?');
  answer(c, q, 'unsure');
  assert.ok(!quickChecks(c, new Date(NOW.getTime() + 29 * DAY)).some(x => x.kind === 'visit'));
  assert.ok(quickChecks(c, new Date(NOW.getTime() + 30 * DAY)).some(x => x.kind === 'visit'));
  // While the appointment's own question is open, it waits.
  const open = canon(); open.testResults = open.testResults.filter(r => !r.id?.startsWith('doc-'));
  const kinds = quickChecks(open, NOW).map(x => x.kind);
  assert.ok(kinds.includes('appointment') && !kinds.includes('visit'));
});

test('still one quick question a day, and each answer is one quick-check note', () => {
  const c = canon();
  const q = todaysQuestion(c, NOW);
  assert.equal(q.kind, 'aches');
  const n = answer(c, q, 'no');
  assert.equal(n.tag, QUICK_TAG);
  assert.deepEqual(n.data, { id: 'aches:Rosuvastatin:20 mg', answer: 'no' });
  assert.equal(todaysQuestion(c, NOW), null);
  assert.equal(todaysQuestion(c, new Date(NOW.getTime() + DAY)).kind, 'cholesterol');
});

/* ---------- A3: his month in one line ---------- */
test('a dose change counts as a medicine change; a test-only medicine does not', () => {
  const b = bpInsight(canon(), NOW);
  assert.equal(b.sinceChange.name, 'Rosuvastatin');
  assert.equal(b.sinceChange.what, 'dose');
  assert.equal(b.sinceStatus.name, 'Candesartan');
  assert.ok(bpLines(b).some(l => l.startsWith('Since Rosuvastatin went from 10 mg to 20 mg on 24 Nov')));
  const c = canon(); c.changelog.push({ ts: '2026-11-30T00:00:00.000Z', tab: 'Medications', key: 'Medicine T.dose', old: '50 mg', new: '100 mg', by: 'Kimon' });
  assert.equal(bpInsight(c, NOW).sinceChange.name, 'Rosuvastatin');
});

test('his month: held about 120/78 for 4 weeks since candesartan stopped', () => {
  const b = bpInsight(canon(), NOW);
  assert.deepEqual({ ...b.month, n: undefined }, { weeks: 4, n: undefined, sys: 120, dia: 78, held: true, since: { name: 'Candesartan', what: 'stopped', day: '2026-11-04' } });
  assert.equal(monthLine(b.month), 'Your blood pressure has held about 120/78 for 4 weeks since candesartan stopped.');
  assert.equal(monthLine(b.month, ''), 'Held about 120/78 for 4 weeks since candesartan stopped.');
  assert.ok(summaryLines(doctorSummary(canon(), NOW)).includes('My blood pressure has held about 120/78 for 4 weeks since candesartan stopped.'));
  assert.ok(bpLines(b).includes('His blood pressure has held about 120/78 for 4 weeks since candesartan stopped'));
  // A week that moved more than 5 points is not "held".
  const c = canon();
  c.testResults.filter(r => r.measuredAt > '2026-11-26').forEach(r => { r.result = '140/88 mmHg'; });
  assert.match(monthLine(bpInsight(c, NOW).month), /^Your blood pressure averaged \d+\/\d+ over the 4 weeks since candesartan stopped\.$/);
  // Too little to say: no line.
  const few = canon(); few.testResults = few.testResults.filter(r => !r.measuredAt || r.measuredAt > '2026-11-27');
  few.changelog = [];
  assert.equal(bpInsight(few, NOW).month, null);
});

test('the BP question for his doctor still follows the stop, which the review answered', () => {
  assert.ok(!nextQuestions(canon(), NOW).some(q => q.id.startsWith('bp:')));
});

/* ---------- A4: the weekly check-in takes the slot ---------- */
test('in a week with no check-in, it takes the quick question slot until done', () => {
  const c = canon();
  assert.equal(weekStart(NOW), '2026-11-30');
  assert.equal(checkInDue(c, NOW), true);
  assert.deepEqual(todaysSlot(c, NOW), { kind: 'checkin' });
  // "Not today": today's quick question instead.
  assert.equal(todaysSlot(c, NOW, { checkSkipped: true }).check.kind, 'aches');
  // Done today: nothing more today, and nothing due for the rest of the week.
  c.notes.push(note('body-check', 'BODY CHECK', { answers: {} }, NOW.toISOString()));
  assert.equal(checkInDue(c, NOW), false);
  assert.equal(todaysSlot(c, NOW), null);
  assert.equal(todaysSlot(c, new Date(NOW.getTime() + DAY)).kind, 'quick');
  // A family member's check-in is not his.
  const f = canon(); f.notes.push(note('body-check', 'BODY CHECK', { answers: {} }, NOW.toISOString(), 'Sam'));
  assert.equal(checkInDue(f, NOW), true);
  // Next Monday it is due again.
  assert.deepEqual(todaysSlot(c, new Date('2026-12-07T02:00:00Z')), { kind: 'checkin' });
});

/* ---------- A5 and A7 ---------- */
test('every measure Kimon can ask about has his own first-person line', () => {
  const ldl = ldlContext(canon());
  for (const [key, def] of Object.entries(MEASURES)) {
    assert.equal(typeof def.askMine, 'function', key);
    const mine = def.askMine(3, ldl);
    assert.match(mine, /\b(My|my|I|me)\b/, key);
    assert.doesNotMatch(mine, /\b(His|his|he|him)\b/, key);
  }
  assert.match(MEASURES.bp.missing.askMine, /^I have never/);
});

test('one What\'s new item for the month line and the check-in, with a new id', () => {
  const ids = WHATS_NEW.map(x => x.id);
  assert.equal(new Set(ids).size, ids.length);
  const it = WHATS_NEW.find(x => x.id === '2026-12-month');
  assert.match(it.line, /blood pressure has held/);
  assert.match(it.line, /check-in/);
  assert.doesNotMatch(JSON.stringify(WHATS_NEW), /—/);
});
