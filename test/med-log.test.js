// A medicine change is saved as the change and the whole list after it, once,
// whatever happens to the network. Invented data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { medDiff, applyMed, medLog, medChanges, sheetFields, MED_STATE_TAG } from '../public/js/med-log.js';
import { medChangeNote, medState } from '../public/js/meds-model.js';
import { checkMedWrite } from '../public/js/med-catalog.js';
import { noteData, noteSummary, weeklyKimonEntries, monitor, APP_TAGS } from '../public/js/kimon-model.js';
import { historyEvents } from '../public/js/record-model.js';
import { changeWord, bpInsight } from '../public/js/metrics.js';
import { createOutbox } from '../public/js/outbox.js';
import { createSheetApi } from '../scripts/gas-emulator.mjs';

const NOW = new Date('2026-12-10T02:00:00Z'); // 10 Dec, 1pm in Melbourne
const rows = () => [
  { name: 'Rosuvastatin', dose: '10 mg', frequency: 'Night', status: 'current' },
  { name: 'Ramipril', dose: '5 mg', frequency: 'Morning', status: 'stopped' },
  { name: 'Metoprolol', dose: '', frequency: '', status: 'unconfirmed' },
];
const kinds = p => medDiff(rows(), p).map(c => c.what);
const canon = (extra = {}) => ({ medications: rows(), notes: [], changelog: [], testResults: [], profile: {}, ...extra });
const saved = (n, ts, by = 'Kimon') => ({ ...n, tsUTC: ts, by });

test('each kind of change is named for what it is', () => {
  assert.deepEqual(kinds({ name: 'Rosuvastatin', dose: '20 mg' }), ['dose']);
  assert.deepEqual(kinds({ name: 'Rosuvastatin', frequency: 'Morning' }), ['when']);
  assert.deepEqual(kinds({ name: 'Rosuvastatin', status: 'stopped' }), ['stopped']);
  assert.deepEqual(kinds({ name: 'Ramipril', status: 'current', dose: '10 mg' }), ['restarted', 'dose']);
  assert.deepEqual(kinds({ name: 'Metoprolol', status: 'current', dose: '25 mg' }), ['confirmed', 'detail']);
  assert.deepEqual(kinds({ name: 'Amlodipine', status: 'current', on: '2026-12-10' }), ['started']);
  // Taken for a while, or added by the family: the list is new, the medicine is not.
  assert.deepEqual(kinds({ name: 'Amlodipine', status: 'current', listed: true }), ['listed']);
  assert.deepEqual(kinds({ name: 'Amlodipine', status: 'current' }), ['listed']);
  assert.deepEqual(kinds({ name: 'Rosuvastatin', dose: '10 mg', frequency: 'Night', status: 'current' }), []);
});

test('the note carries the change and the whole list after it, in words and in data', () => {
  const n = medChangeNote(canon(), { name: 'Rosuvastatin', dose: '20 mg', existing: true, on: '2026-12-09' }, NOW);
  assert.equal(n.tag, MED_STATE_TAG);
  assert.equal(noteSummary(n), 'MEDICINE CHANGE: Rosuvastatin went from 10 mg to 20 mg, from 9 Dec. List now: Rosuvastatin 20 mg, night. Not sure: Metoprolol.');
  const d = noteData(n);
  assert.equal(d.on, '2026-12-09');
  assert.deepEqual(d.state, [
    { name: 'Rosuvastatin', dose: '20 mg', when: 'Night', status: 'current' },
    { name: 'Metoprolol', dose: '', when: '', status: 'unconfirmed' },
    { name: 'Ramipril', dose: '5 mg', when: 'Morning', status: 'stopped' },
  ]);
  assert.equal(medChangeNote(canon(), { name: 'Rosuvastatin', dose: '10 mg' }, NOW), null);
});

test('applying a write here gives the same list as the sheet itself', () => {
  const api = createSheetApi({ secret: 's', seed: { medications: rows() } });
  const strip = l => l.filter(m => m.name).map(m => [m.name, m.dose, m.frequency, m.status]);
  let local = rows();
  for (const p of [
    { name: 'Rosuvastatin', dose: '20 mg' }, { name: 'Rosuvastatin', status: 'stopped' }, { name: 'Ramipril', status: 'current', frequency: 'Night' },
    { name: 'Amlodipine', dose: '5 mg', frequency: 'Morning', status: 'current' }, { name: 'Bisoprolol', previousName: 'Metoprolol', dose: '', frequency: '', status: 'current' },
  ]) {
    assert.equal(api.post({ secret: 's', action: 'medication', by: 'Kimon', payload: p }).ok, true);
    local = applyMed(local, p);
    assert.deepEqual(strip(local), strip(api.get({ secret: 's', action: 'read' }).medications), JSON.stringify(p));
  }
});

test('one change, two records: counted once, dated when it took effect', () => {
  const note = saved(medChangeNote(canon(), { name: 'Rosuvastatin', dose: '20 mg', on: '2026-12-07' }, NOW), NOW.toISOString());
  const c = canon({ notes: [note], changelog: [{ ts: '2026-12-10T02:00:02Z', tab: 'Medications', key: 'Rosuvastatin.dose', old: '10 mg', new: '20 mg', by: 'Kimon' }] });
  const ch = medChanges(c);
  assert.equal(ch.length, 1);
  assert.deepEqual([ch[0].day, ch[0].from, ch[0].to], ['2026-12-07', '10 mg', '20 mg']);
  // It is his one entry this week, not two, and not a message.
  assert.equal(weeklyKimonEntries(c, new Date('2026-12-07T00:00:00Z')).count, 1);
  assert.ok(APP_TAGS.includes(MED_STATE_TAG));
  assert.equal(monitor(c, NOW).said.length, 0);
  assert.equal(historyEvents(c).find(e => e.title === 'Medicine change').detail, 'Rosuvastatin went from 10 mg to 20 mg, from 7 Dec');
});

test('older changes, from the change log alone, still count', () => {
  const c = canon({ changelog: [{ ts: '2026-11-04T00:00:00Z', tab: 'Medications', key: 'Ramipril.status', old: 'current', new: 'stopped', by: 'Kimon' }] });
  assert.deepEqual(medChanges(c).map(x => [x.name, x.what, x.day]), [['Ramipril', 'stopped', '2026-11-04']]);
});

test('a slip put back the same day is no change; a corrected list is no change', () => {
  const step = (c, p, ts) => { const n = medChangeNote(c, p, new Date(ts)); return { ...c, medications: applyMed(c.medications, p), notes: [...c.notes, saved(n, ts)], changelog: [...c.changelog, ...(p.dose ? [{ ts, tab: 'Medications', key: `${p.name}.dose`, old: c.medications.find(m => m.name === p.name).dose, new: p.dose, by: 'Kimon' }] : [])] }; };
  let c = step(canon(), { name: 'Rosuvastatin', dose: '40 mg' }, '2026-12-10T02:00:00Z');
  c = step(c, { name: 'Rosuvastatin', dose: '10 mg' }, '2026-12-10T02:00:30Z');
  assert.equal(medLog(c.notes).length, 2); // both stay in the log
  assert.deepEqual(medChanges(c), []);
  assert.deepEqual(medChanges(step(canon(), { name: 'Rosuvastatin', dose: '20 mg', fix: true }, '2026-12-10T02:00:00Z')), []);
  // Two steps up in one day read as one change.
  let two = step(canon(), { name: 'Rosuvastatin', dose: '20 mg' }, '2026-12-10T02:00:00Z');
  two = step(two, { name: 'Rosuvastatin', dose: '40 mg' }, '2026-12-10T03:00:00Z');
  assert.deepEqual(medChanges(two).map(x => [x.from, x.to]), [['10 mg', '40 mg']]);
  // Added by mistake, then undone.
  let add = step(canon(), { name: 'Amlodipine', status: 'current', on: '2026-12-10' }, '2026-12-10T02:00:00Z');
  add = step(add, { name: 'Amlodipine', status: 'removed', existing: true, on: '2026-12-10' }, '2026-12-10T02:01:00Z');
  assert.deepEqual(medChanges(add), []);
  assert.ok(!medState(add).some(m => m.name === 'Amlodipine'));
});

test('a new time of day counts for how he feels, not for blood pressure', () => {
  const c = canon({ notes: [saved(medChangeNote(canon(), { name: 'Rosuvastatin', frequency: 'Morning' }, NOW), NOW.toISOString())] });
  assert.deepEqual(medChanges(c), []);
  assert.deepEqual(medChanges(c, { all: true }).map(x => [x.what, x.from, x.to]), [['when', 'Night', 'Morning']]);
});

test('a medicine started is never called "started again"', () => {
  assert.equal(changeWord({ what: 'started' }), 'started');
  const c = canon({ notes: [saved(medChangeNote(canon(), { name: 'Amlodipine', status: 'current', on: '2026-12-08' }, NOW), NOW.toISOString())],
    testResults: [{ date: '2026-12-09', test: 'Blood pressure', result: '120/80 mmHg', source: 'Kimon', measuredAt: '2026-12-09T00:00:00Z', id: 'r1' }] });
  assert.equal(bpInsight(c, NOW).sinceChange.what, 'started');
});

test('the gate checks the day, and the extra fields never reach the sheet', () => {
  const ok = on => checkMedWrite({ name: 'Rosuvastatin', existing: true, on });
  assert.equal(ok('2020-01-01'), 'bad day');
  assert.equal(ok('2999-01-01'), 'bad day');
  assert.equal(ok('yesterday'), 'bad day');
  assert.equal(ok('2026-02-31'), 'bad day');
  assert.equal(ok(new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' })), null);
  assert.deepEqual(sheetFields({ name: 'A', dose: '1 mg', existing: true, on: 'x', listed: true, fix: true }), { name: 'A', dose: '1 mg' });
});

/* ---------- the phone's queue: medicine changes stay in order ---------- */
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
test('a change made while an older one is waiting never overtakes it', async () => {
  let online = false; const got = [];
  const fetchFn = async (u, o) => { if (!online) throw new Error('offline'); const b = JSON.parse(o.body); got.push(b.payload.dose); return { ok: true, status: 200, json: async () => ({ ok: true }) }; };
  const box = createOutbox({ storage: mem(), fetchFn });
  assert.equal((await box.send('medication', { name: 'Rosuvastatin', dose: '20 mg' })).status, 'queued');
  assert.equal((await box.send('medication', { name: 'Rosuvastatin', dose: '30 mg' })).status, 'queued');
  online = true;
  assert.equal((await box.send('medication', { name: 'Rosuvastatin', dose: '40 mg' })).status, 'saved');
  assert.deepEqual(got, ['20 mg', '30 mg', '40 mg']);
  assert.equal(box.count(), 0);
});
test('two quick changes go one after the other, and a refused one says so', async () => {
  const got = []; let open = 0, most = 0;
  const fetchFn = async (u, o) => { open++; most = Math.max(most, open); await new Promise(r => setTimeout(r, 15)); open--; const b = JSON.parse(o.body); got.push(b.payload.dose); return b.payload.dose === 'bad' ? { ok: false, status: 400, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ ok: true }) }; };
  const box = createOutbox({ storage: mem(), fetchFn });
  const r = await Promise.all(['a', 'bad', 'c'].map(dose => box.send('medication', { name: 'X', dose })));
  assert.deepEqual(r.map(x => x.status), ['saved', 'rejected', 'saved']);
  assert.deepEqual(got.filter((x, i) => got.indexOf(x) === i), ['a', 'bad', 'c']);
  assert.equal(most, 1);
  assert.equal(box.count(), 0);
});
