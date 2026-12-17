// My plan, the daily line after a save, and the family's week card.
// Invented data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { myPlan, planLineFor } from '../public/js/plan-model.js';
import { dailyLine, dailyLines } from '../public/js/daily-line.js';
import { dadsWeek, weekLines, shortQuote } from '../public/js/week-model.js';
import { wordingProblems } from '../public/js/picture-model.js';
import { noteText } from '../public/js/kimon-model.js';

const NOW = new Date('2026-12-17T00:00:00Z'); // Thursday 17 Dec, 11am Melbourne
const DAY = 86400000;
// A typed reading d days ago at 8am Melbourne.
const bp = (d, sys, dia = 78) => {
  const at = new Date(NOW.getTime() - d * DAY - 3 * 3600000).toISOString();
  return { date: at.slice(0, 10), test: 'Blood pressure', result: `${sys}/${dia} mmHg`, notes: 'Typed in on the phone', source: 'Kimon', measuredAt: at, id: `r-${d}` };
};
function record({ readings = 40, ldlAfter = null, answer = null, sysOf = d => 120 + (d % 3) } = {}) {
  const testResults = [
    { date: '2026-08-20', test: 'Fasting lipid studies', result: 'Total 7.0, LDL-C 4.5 mmol/L', lab: 'Example Pathology', source: 'referral_scan' },
    { date: '2026-11-10', test: 'Cardiologist review (Example)', result: 'Plan: tablet up; targets LDL <1.5; continue BP management', lab: 'Example Cardiology', source: 'Kimon', id: 'doc-20261110-1' },
  ];
  if (ldlAfter) testResults.push({ date: '2026-12-10', test: 'Lipid studies', result: `LDL-C ${ldlAfter} mmol/L`, lab: 'Example Pathology', source: 'Kimon' });
  for (let d = readings - 1; d >= 0; d--) testResults.push(bp(d, sysOf(d)));
  const notes = [];
  if (answer) notes.push({ tsUTC: '2026-12-15T22:00:00Z', by: 'Kimon', tag: 'quick-check', text: noteText('QUICK CHECK: Have you booked your cholesterol blood test?', { id: 'ldl-recheck:2026-08-20', answer }) });
  return {
    testResults, notes,
    medications: [{ name: 'Rosuvastatin', dose: '20 mg', frequency: 'Daily', started: '2026-10-01', status: 'current' }],
    changelog: [{ ts: '2026-11-04T00:00:00Z', tab: 'Medications', key: 'Candesartan.status', old: 'current', new: 'stopped', by: 'Kimon' }],
    profile: {},
  };
}

test('my plan: the cholesterol goal comes from the letter, and the last test before the tablet says so', () => {
  const p = myPlan(record(), NOW);
  const c = p.items.find(x => x.key === 'cholesterol');
  assert.equal(c.goal, 'LDL under 1.5');
  assert.equal(c.source.goal, 'cardiologist');
  assert.equal(c.status, 'before');
  assert.match(c.now, /^Last 4\.5 on 20 Aug, before rosuvastatin$/);
  assert.equal(c.next, 'Next: a blood test with your GP');
  assert.equal(p.letter.id, 'doc-20261110');
});

test('my plan: his re-check answer moves the next step on', () => {
  assert.equal(myPlan(record({ answer: 'booked' }), NOW).items[0].next, 'Blood test booked');
  assert.equal(myPlan(record({ answer: 'done' }), NOW).items[0].next, 'Add your new result');
});

test('my plan: a result after the tablet reads as on target or not', () => {
  const on = myPlan(record({ ldlAfter: 1.3 }), NOW).items[0];
  assert.equal(on.status, 'on'); assert.equal(on.fig, 'On target'); assert.equal(on.next, '');
  const above = myPlan(record({ ldlAfter: 2.1 }), NOW).items[0];
  assert.equal(above.status, 'above'); assert.match(above.next, /GP/);
});

test('my plan: cited or silent: no cholesterol line without a test or a tablet', () => {
  const c = record(); c.testResults = c.testResults.filter(r => !/lipid/i.test(r.test)); c.medications = [];
  assert.equal(myPlan(c, NOW).items.find(x => x.key === 'cholesterol'), undefined);
  assert.deepEqual(myPlan({}, NOW).items, []);
});

test('my plan: a test before the dose went up says so, with no dose in the words', () => {
  const r = record();
  r.testResults.push({ date: '2026-10-20', test: 'Lipid studies', result: 'LDL-C 2.4 mmol/L', lab: 'Example Pathology', source: 'Kimon' });
  r.changelog.push({ ts: '2026-11-10T00:00:00Z', tab: 'Medications', key: 'Rosuvastatin.dose', old: '10 mg', new: '20 mg', by: 'Kimon' });
  const c = myPlan(r, NOW).items[0];
  assert.equal(c.status, 'before');
  assert.equal(c.now, 'Last 2.4 on 20 Oct, before rosuvastatin went up');
  assert.equal(c.short, 'Last 2.4, before rosuvastatin went up. Blood test next.');
  for (const t of [c.now, c.short, c.next]) assert.deepEqual(wordingProblems(t), [], t);
});

test('my plan: blood pressure says how it has held since the medicine stopped', () => {
  const b = myPlan(record(), NOW).items.find(x => x.key === 'bp');
  assert.match(b.now, /^Steady for \d+ weeks since candesartan stopped$/);
  assert.match(b.fig, /^\d+\/\d+$/);
});

test('every plan and daily line passes the wording rules', () => {
  for (const r of [record(), record({ ldlAfter: 1.3 }), record({ ldlAfter: 2.1 }), record({ answer: 'booked' })]) {
    for (const x of myPlan(r, NOW).items) for (const t of [x.goal, x.now, x.next, x.fig, planLineFor(x, 'Dad')]) assert.deepEqual(wordingProblems(t), [], t);
    for (const l of dailyLines(r, NOW)) assert.deepEqual(wordingProblems(l.text), [], l.text);
  }
});

test('daily line: a milestone first, and never the same line twice running when another is true', () => {
  const r = record({ readings: 30 });
  const all = dailyLines(r, NOW);
  assert.equal(all[0].id, 'streak:30');
  assert.equal(dailyLine(r, NOW).id, 'streak:30');
  const next = dailyLine(r, NOW, ['streak:30']);
  assert.notEqual(next.id, 'streak:30');
  assert.equal(dailyLine(r, NOW, [next.id, 'streak:30']).id === next.id, false);
});

test('daily line: lowest in 30 days, a week that moved, and the plan step', () => {
  const low = record({ readings: 20, sysOf: d => (d === 0 ? 108 : 122) });
  assert.ok(dailyLines(low, NOW).some(l => l.id.startsWith('low:')));
  const down = record({ readings: 20, sysOf: d => (d < 7 ? 116 : 124) });
  const w = dailyLines(down, NOW).find(l => l.id === 'week:down');
  assert.match(w.text, /lower on top than last week/);
  assert.ok(dailyLines(record({ readings: 20 }), NOW).some(l => l.text === 'On your plan: a blood test with your GP, for LDL under 1.5.'));
});

test('daily line: nothing without a reading', () => {
  assert.equal(dailyLine({}, NOW), null);
});

test("Dad's week: Monday-to-Sunday in Melbourne, readings and tablets so far, what he said", () => {
  const r = record({ readings: 14 });
  r.notes.push(
    { tsUTC: '2026-12-15T21:00:00Z', by: 'Kimon', tag: 'meds-taken', text: 'MEDS: taken' },
    { tsUTC: '2026-12-13T21:00:00Z', by: 'Kimon', tag: 'meds-taken', text: 'MEDS: taken' }, // Monday 14th in Melbourne
    { tsUTC: '2026-12-13T12:00:00Z', by: 'Kimon', tag: 'meds-taken', text: 'MEDS: taken' }, // Sunday 13th: last week
    { tsUTC: '2026-12-16T01:00:00Z', by: 'Kimon', tag: 'kimon-says', text: 'KIMON SAYS: All good today' },
    { tsUTC: '2026-12-16T02:00:00Z', by: 'Kimon', tag: 'load-failed', text: 'LOAD FAILED: timeout' },
    { tsUTC: '2026-12-16T03:00:00Z', by: 'Kimon', tag: 'concern', text: 'CONCERN: I felt dizzy standing up\nURGENCY: soon\nANSWER: ...' },
  );
  const w = dadsWeek(r, NOW);
  assert.equal(w.from, '2026-12-14');
  assert.equal(w.days, 4); // Mon to Thu
  assert.equal(w.readings.days, 4);
  assert.equal(w.tablets.days, 2);
  assert.deepEqual(w.said.map(s => [s.kind, s.text]), [['asked', 'I felt dizzy standing up'], ['said', 'All good today']]);
  const L = weekLines(w, 'Dad');
  assert.match(L[0], /^Average \d+\/\d+, /);
  assert.equal(L[1], 'Tablets ticked on 2 of 4 days.');
  for (const t of L) assert.deepEqual(wordingProblems(t), [], t);
});

test("Dad's week: what he said fits the card: the first clause, whole words, … when cut", () => {
  assert.equal(shortQuote('All good today'), 'All good today');
  assert.equal(shortQuote('Chest pain or pressure, right now, bad'), 'Chest pain or pressure');
  assert.equal(shortQuote('What does my calcium score actually mean for me?'), 'What does my calcium score…');
});
