// Letters and results on Kimon's own Health tab, the once-per-document card
// on Today, and the stale-copy line with its load-failed note.
// Invented data only: this repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { documents, newDocument, docAsk, docShareText, docKind, historyEvents } from '../public/js/record-model.js';
import { noteText, noteData, loadFailedNote, loadFailure, staleCopy, weeklyKimonEntries, LOAD_FAILED } from '../public/js/kimon-model.js';
import { WHATS_NEW } from '../public/js/whats-new.js';

const NOW = new Date('2026-12-04T02:00:00Z');
const note = (tag, summary, data, ts, by = 'Kimon') => ({ tsUTC: ts, by, tag, text: noteText(summary, data) });
const bp = (sys, dia, at) => ({ date: at.slice(0, 10), test: 'Blood pressure', result: `${sys}/${dia} mmHg`, notes: 'Typed in on the phone', source: 'Kimon', measuredAt: at, id: 'r-' + at });
const LETTER_TESTS = [...Array.from({ length: 9 }, (_, i) => `Invented finding ${i + 1}`), 'Plan: blood pressure'];

// Shaped like his record: a letter imported as ten doc-* rows and its read,
// older lab rows, a photographed result, and plenty of blood pressure.
function canon() {
  return {
    testResults: [
      { date: '2026-08-20', test: 'Fasting lipid studies', result: 'Total 6.9, LDL-C 4.5 (invented)', lab: 'Example Lab', source: 'referral_scan' },
      { date: '2026-08-20', test: 'Full blood examination', result: 'Within normal limits (invented)', lab: 'Example Lab', source: 'referral_scan' },
      { date: '2026-09-10', test: 'CT coronary artery calcium score', result: 'Total 800 Agatston (invented)', lab: 'Example Clinic', source: 'referral_scan' },
      ...LETTER_TESTS.map((t, i) => ({ date: '2026-11-17', test: t, result: `Invented wording ${i + 1}, kept exactly as written; with a semicolon.`, lab: 'Example Cardiology', source: 'Krish', id: `doc-20261117-${i + 1}` })),
      { date: '2026-11-28', test: 'HbA1c', result: '5.4% (invented)', lab: 'Example Lab', notes: 'From a photo, read by AI', source: 'Kimon' },
      { date: '2026-11-30', test: 'Blood pressure', result: '131/82 mmHg', notes: 'From a photo, read by AI', source: 'Kimon' },
      bp(122, 78, '2026-12-01T21:00:00.000Z'), bp(120, 77, '2026-12-02T21:00:00.000Z'),
    ],
    notes: [
      note('result-read', 'Letter from the cardiologist, read by Leffy', {
        summary: 'A letter from your cardiologist after your scan.',
        meaning: 'It says the arteries have some build-up but nothing blocked. The plan is a higher statin dose and keeping your blood pressure where it is. Your GP looks after you from here.',
        askNext: 'When should my cholesterol be checked again?', tests: LETTER_TESTS, source: 'pdf',
      }, '2026-11-23T13:00:00.000Z', 'Krish'),
      note('result-read', 'Photo of a result: An HbA1c test. Leffy: Normal.', { summary: 'An HbA1c test.', meaning: 'Normal.', askNext: '', urgency: 'routine', tests: ['HbA1c'] }, '2026-11-29T00:00:00.000Z'),
    ],
  };
}

test('the letter is one document: ten rows word for word, joined to its read', () => {
  const docs = documents(canon());
  const letter = docs.find(d => d.id === 'doc-20261117');
  assert.ok(letter);
  assert.equal(letter.title, 'Cardiologist letter');
  assert.equal(letter.day, '2026-11-17');
  assert.equal(letter.rows.length, 10);
  assert.equal(letter.rows[0].result, 'Invented wording 1, kept exactly as written; with a semicolon.');
  assert.equal(letter.read.summary, 'A letter from your cardiologist after your scan.');
  assert.equal(letter.read.by, 'Krish');
  assert.equal(letter.from, 'letter');
});

test('blood pressure readings stay out; photos and older results get their own documents, newest first', () => {
  const docs = documents(canon());
  assert.ok(docs.filter(d => d.from !== 'letter').every(d => d.rows.every(r => !/blood pressure/i.test(r.test))));
  assert.equal(docs.find(d => d.from === 'letter').rows.length, 10);
  assert.deepEqual(docs.map(d => [d.title, d.day]), [
    ['Blood test', '2026-11-28'], ['Cardiologist letter', '2026-11-17'], ['Scan report', '2026-09-10'], ['Blood test', '2026-08-20'],
  ]);
  const photo = docs[0];
  assert.equal(photo.from, 'photo');
  assert.deepEqual(photo.rows.map(r => r.test), ['HbA1c']);
  assert.equal(docs[3].rows.length, 2, 'the two August rows from one lab are one document');
  assert.equal(docs[3].read, null);
});

test('a letter whose read names no tests still finds it by date', () => {
  const c = canon();
  const n = c.notes[0], d = noteData(n); delete d.tests;
  c.notes[0] = note('result-read', 'Letter', d, n.tsUTC, 'Krish');
  assert.equal(documents(c).find(x => x.id === 'doc-20261117').read.summary, 'A letter from your cardiologist after your scan.');
});

test('an empty record has no documents', () => {
  assert.deepEqual(documents({}), []);
  assert.deepEqual(documents({ testResults: [bp(120, 80, '2026-12-01T21:00:00.000Z')] }), []);
});

test('Today tells him about the letter once: until he opens it on this phone', () => {
  const docs = documents(canon());
  const first = newDocument(docs, [], NOW);
  assert.equal(first.id, 'doc-20261117', 'the 23 Nov letter shows, since he never opened it');
  assert.equal(first.yours, "Your cardiologist's letter");
  // Opening it marks it seen: the card never comes back.
  assert.equal(newDocument(docs, [first.id], NOW), null, 'his own photo never shows: he saw it when he saved it');
  // Something filed more than 60 days ago is not news.
  assert.equal(newDocument(docs, [], new Date('2027-02-01T00:00:00Z')), null);
});

test('Ask Leffy is in his own words; Share keeps the report word for word', () => {
  const letter = documents(canon()).find(d => d.id === 'doc-20261117');
  assert.match(docAsk(letter), /^Can you explain my cardiologist's letter from 17 Nov in plain words\?/);
  assert.match(docAsk(letter), /\bme\b/);
  const share = docShareText(letter);
  assert.match(share, /^Cardiologist letter, 17 Nov 2026\n/);
  for (let i = 1; i <= 9; i++) assert.ok(share.includes(`- Invented finding ${i}: Invented wording ${i}, kept exactly as written; with a semicolon.`));
  assert.ok(share.includes('- Plan: blood pressure: Invented wording 10'), "a letter's line about blood pressure is part of the letter");
  assert.match(share, /Leffy, an AI helper, read it as:/);
});

test('plain titles', () => {
  assert.equal(docKind('Lipid studies').title, 'Blood test');
  assert.equal(docKind('CT coronary angiogram').title, 'Angiogram report');
  assert.equal(docKind('Letter from the cardiologist').title, 'Cardiologist letter');
  assert.equal(docKind('Something').mine, 'this report');
});

test('the stale line shows only for a copy more than a day old', () => {
  const now = NOW;
  assert.equal(staleCopy({ fresh: true, loadedAt: '2026-11-01T00:00:00Z' }, now), false, 'loaded now');
  assert.equal(staleCopy({ fresh: false, loadedAt: '' }, now), false, 'nothing on the phone: a different message');
  assert.equal(staleCopy({ fresh: false, loadedAt: new Date(now - 23 * 3600000).toISOString() }, now), false);
  assert.equal(staleCopy({ fresh: false, loadedAt: new Date(now - 25 * 3600000).toISOString() }, now), true);
});

test('load-failed: once per failure, the kind of error only, never text', () => {
  const at = '2026-12-01T00:00:00.000Z';
  const a = loadFailure('', at, 'timeout');
  assert.equal(a.note.tag, LOAD_FAILED);
  assert.deepEqual(noteData(a.note), { kind: 'timeout' });
  assert.equal(a.note.text, 'LOAD FAILED\nDATA: {"kind":"timeout"}');
  assert.equal(loadFailure(a.key, at, 'timeout').note, null, 'the same failure is noted once');
  assert.ok(loadFailure(a.key, at, 'http-502').note, 'a different error is a new failure');
  assert.ok(loadFailure(a.key, '2026-12-02T00:00:00.000Z', 'timeout').note, 'a new copy, a new failure');
  // Anything that is not a short error kind is never written as text.
  assert.deepEqual(noteData(loadFailedNote('Error: secret stuff at line 4')), { kind: 'other' });
});

test('load-failed notes are not his entries and stay out of the family history', () => {
  const c = { notes: [note(LOAD_FAILED, 'LOAD FAILED', { kind: 'timeout' }, '2026-12-03T00:00:00.000Z')] };
  assert.equal(weeklyKimonEntries(c, new Date('2026-11-30T00:00:00Z')).count, 0);
  assert.equal(historyEvents(c).length, 0);
});

test("What's new: one item for letters and results, plain, no em dashes", () => {
  const it = WHATS_NEW.find(x => x.id === '2026-12-letters');
  assert.ok(it);
  assert.equal(it.action, 'letters');
  assert.equal(WHATS_NEW[0].id, '2026-12-letters');
  assert.doesNotMatch(JSON.stringify(it), /—/);
});
