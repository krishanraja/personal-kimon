// Medicine changes beside how he felt: counts with their days, honest about
// gaps, never a cause. Invented data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { medFeel, feelLine, feelLines, feelStrip, medStamp, feelEvents, CAVEAT, TREND_WORDS } from '../public/js/med-feel.js';
import { noteText, removalNote } from '../public/js/kimon-model.js';
import { quickChecks, todaysQuestion, quickNote } from '../public/js/quick-checks.js';
import { doctorText } from '../public/js/for-doctor.js';
import { bank, bankText } from '../public/js/knowledge-bank.js';
import { patientContext } from '../api/ask.js';

const NOW = new Date('2026-12-20T02:00:00Z'), DAY = 86400000;
const ago = (d, h = 0) => new Date(NOW.getTime() - d * DAY + h * 3600000).toISOString();
const sym = (d, symptom, extra = {}) => ({ tsUTC: ago(d), by: 'Kimon', tag: 'symptom-log', text: noteText(`SYMPTOM: ${symptom}`, { symptom, severity: 'mild', level: 'soon', ...extra }) });
const feel = (d, f) => ({ tsUTC: ago(d), by: 'Kimon', tag: 'feeling', text: noteText(`FEELING: ${f}`, { feel: f }) });
const dose = (d, name, from, to) => ({ ts: ago(d), tab: 'Medications', key: `${name}.dose`, old: from, new: to, by: 'Kimon' });
const base = (o = {}) => ({ medications: [{ name: 'Ramipril', dose: '10 mg', frequency: 'Morning', status: 'current' }], changelog: [dose(14, 'Ramipril', '5 mg', '10 mg')], notes: [], testResults: [], checkins: [], profile: {}, ...o });

test('days with a symptom are counted before and after, over the same number of days', () => {
  const c = base({ notes: [sym(40, 'tired'), sym(20, 'dizzy'), sym(10, 'dizzy'), sym(10, 'dizzy'), sym(6, 'dizzy'), sym(3, 'dizzy'), sym(2, 'breath')] });
  const [g] = medFeel(c, NOW);
  assert.deepEqual([g.before.days, g.after.days], [14, 14]);
  const d = g.symptoms.find(s => s.id === 'dizzy');
  assert.deepEqual([d.before, d.after, d.trend], [1, 3, 'more often']); // twice in one day is one day
  assert.equal(g.symptoms.find(s => s.id === 'breath').trend, 'new');
  assert.ok(!g.symptoms.some(s => s.id === 'tired')); // outside the window
});

test('a neighbouring change cuts the window, and too few days say nothing', () => {
  const c = base({ changelog: [dose(14, 'Ramipril', '2.5 mg', '5 mg'), dose(4, 'Ramipril', '5 mg', '10 mg')], notes: [sym(30, 'tired'), sym(8, 'dizzy'), sym(2, 'dizzy')] });
  const [late, early] = medFeel(c, NOW);
  assert.equal(late.after.days, 4); assert.equal(early.after.days, 10);
  assert.equal(early.cut.after, true);
  assert.equal(late.symptoms[0].trend, '');
  assert.equal(late.early, true);
});

test('days before he kept a record are not counted as days he felt well', () => {
  const [g] = medFeel(base({ notes: [sym(17, 'other'), sym(5, 'dizzy')] }), NOW);
  assert.equal(g.before.days, 3);
  assert.equal(g.symptoms.find(s => s.id === 'dizzy').trend, '');
});

test('nothing logged is said as nothing logged, never as feeling well', () => {
  const [g] = medFeel(base(), NOW);
  assert.equal(feelLine(g), 'Nothing logged yet on how you felt');
  assert.deepEqual(feelLines(base(), NOW), []);
  const today = base({ changelog: [dose(0, 'Ramipril', '5 mg', '10 mg')] });
  assert.equal(feelLine(medFeel(today, NOW)[0]), 'Too soon to compare');
});

test('every way he says how he feels counts; a removed entry does not', () => {
  const slip = sym(3, 'swelling', { nid: 'n1' });
  const c = base({
    notes: [slip, { ...removalNote(slip), tsUTC: ago(2), by: 'Kimon' }, feel(5, 'good'), feel(4, 'poor'),
      { tsUTC: ago(6), by: 'Kimon', tag: 'body-check', text: noteText('BODY CHECK', { answers: { dizzy: 'once', chest: 'no' } }) }],
    checkins: [{ tsUTC: ago(7), by: 'Sam', chest: 'none', breath: 'none', walking: 'same', energy: 'lower', mood: 'ok' }],
  });
  const ids = feelEvents(c).map(e => e.id);
  for (const id of ['good', 'poor', 'dizzy', 'tired']) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes('swelling') && !ids.includes('chest'));
});

test('changes on the same day are one entry', () => {
  const c = base({ changelog: [dose(14, 'Ramipril', '5 mg', '10 mg'), { ts: ago(14, 1), tab: 'Medications', key: 'Amlodipine.status', old: 'current', new: 'stopped', by: 'Kimon' }] });
  const all = medFeel(c, NOW);
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'Ramipril 5 mg to 10 mg, Amlodipine stopped');
});

test('no wording ever claims a cause or tells him what to take', () => {
  const c = base({ notes: [sym(40, 'tired'), sym(10, 'dizzy'), sym(6, 'dizzy'), feel(3, 'poor')] });
  const said = [...feelLines(c, NOW), ...medFeel(c, NOW).map(feelLine), CAVEAT, ...Object.values(TREND_WORDS)].join('\n');
  assert.doesNotMatch(said, /because|caused?\b|due to|side effect|should|—/i);
  assert.match(doctorText(c, NOW), /How I felt around my medicine changes[\s\S]*dizzy on 0 days before and 2 after[\s\S]*Close in time does not mean/);
  assert.match(bankText(bank(c, NOW)), /Around his medicine changes[\s\S]*dizzy on 0 days/);
  assert.match(patientContext(c), /close in time does not show one led to the other/);
});

test('a symptom is saved with what he takes and his latest change', () => {
  assert.deepEqual(medStamp(base(), NOW), { taking: ['Ramipril · 10 mg · Morning'], lastChange: { name: 'Ramipril', what: 'dose', from: '5 mg', to: '10 mg', day: '2026-12-06', daysAgo: 14 } });
  assert.deepEqual(medStamp({}, NOW), { taking: [] });
});

test('the strip places changes and symptoms on one line of days', () => {
  const s = feelStrip(base({ notes: [sym(20, 'dizzy'), sym(6, 'dizzy'), sym(2, 'breath')] }), NOW);
  assert.equal(s.marks.length, 1);
  assert.deepEqual(s.lanes.map(l => [l.label, l.days.length]), [['Dizzy', 2], ['Breathless', 1]]);
  const [a, b] = s.lanes[0].days;
  assert.ok(a.x < s.marks[0].x && b.x > s.marks[0].x);
});

test('some days after a change he is asked once how he has felt since', () => {
  const c = base();
  const q = quickChecks(c, NOW).find(x => x.kind === 'felt');
  assert.equal(q.q, 'Ramipril went from 5 mg to 10 mg on 6 Dec. How have you felt since?');
  assert.equal(q.opts.find(o => o.k === 'worse').then, 'symptom');
  assert.equal(todaysQuestion(c, NOW).kind, 'felt');
  const n = quickNote(q, q.opts.find(o => o.k === 'worse'));
  c.notes.push({ ...n, text: noteText(n.summary, n.data), tsUTC: ago(1), by: 'Kimon' });
  assert.ok(!quickChecks(c, NOW).some(x => x.kind === 'felt'));
  assert.equal(medFeel(c, NOW)[0].after.poor, 1);
  assert.ok(!quickChecks(base({ changelog: [dose(2, 'Ramipril', '5 mg', '10 mg')] }), NOW).some(x => x.kind === 'felt'));
});
