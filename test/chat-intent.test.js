// What a chat message is, and the answers his record gives on the phone.
// The messages are the kinds Kimon actually sent (Dec 2026 audit), reworded
// where personal; the records are invented. This repo is public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { intentOf, needsWeb } from '../public/js/chat-intent.js';
import { recordAnswer, greetingLine } from '../public/js/record-answer.js';
import { wordingProblems } from '../public/js/picture-model.js';
import { noteText, chatFailedNote, weeklyKimonEntries, APP_TAGS } from '../public/js/kimon-model.js';
import { person } from '../public/js/people.js';

const self = { patient: true };

test('his own numbers are answered from his record, never sent to the web', () => {
  for (const [m, topic] of [
    ['How is my bp trending', 'bp'], ['how is my blood pressure?', 'bp'], ['Show me my readings this week', 'bp'],
    ['What is my cholesterol?', 'cholesterol'], ['Did I take my tablets this week?', 'tablets'],
    ['What is next?', 'next'], ['What did the cardiologist say?', 'letter'], ['My blood pressure', 'bp'], ['my cholesterol', 'cholesterol'],
  ]) {
    assert.deepEqual(intentOf(m, self), { kind: 'record', topic }, m);
    assert.equal(needsWeb(m, self), false, m);
  }
});

test('asking why or what to do is a question for Leffy, with the web when it is about health', () => {
  for (const m of ['Why is my blood pressure high?', 'What does my calcium score mean?', 'Can I still go for my walks?', 'Is rosuvastatin safe with grapefruit?']) {
    assert.equal(intentOf(m, self).kind, 'question', m);
    assert.equal(needsWeb(m, self), true, m);
  }
  // A statement, or how he is doing, needs his record and the care guide only.
  for (const m of ['Gout is starting to settle.', 'How is Dad doing?', 'Should I be concerned immediately']) assert.equal(needsWeb(m, self), false, m);
  assert.equal(needsWeb('What does this photo show about my heart?', { patient: true, image: true }), false, 'a photo is the evidence');
});

test('commands are done, not explained', () => {
  assert.deepEqual(intentOf('Log out', self), { kind: 'command', cmd: 'logout' });
  assert.deepEqual(intentOf('show me my doctors report', self), { kind: 'command', cmd: 'letter' });
  assert.deepEqual(intentOf("Show my doctor's letter", self), { kind: 'command', cmd: 'letter' });
  assert.deepEqual(intentOf("My doctor's letter", self), { kind: 'command', cmd: 'letter' });
});

test('how he feels: well is one tap to the family; a symptom in his own words is one tap to his log', () => {
  for (const m of ["I'm feeling well.", 'All good today', 'I feel fine today']) assert.deepEqual(intentOf(m, self), { kind: 'feeling', mood: 'well' }, m);
  assert.deepEqual(intentOf('I felt dizzy standing up', self), { kind: 'feeling', mood: 'unwell', symptom: 'dizzy' });
  assert.deepEqual(intentOf('I have been a bit breathless on the stairs', self), { kind: 'feeling', mood: 'unwell', symptom: 'breath' });
  // Only he can report his own symptom; a family member's report goes to Leffy.
  assert.equal(intentOf('I felt dizzy standing up', { patient: false }).kind, 'question');
  // A question about a symptom is a question.
  assert.equal(intentOf('I get dizzy, is that my heart?', self).kind, 'question');
});

const NOW = new Date('2026-12-17T00:00:00Z');
const DAY = 86400000;
const bp = (d, sys, dia = 78) => { const at = new Date(NOW.getTime() - d * DAY - 3 * 3600000).toISOString(); return { date: at.slice(0, 10), test: 'Blood pressure', result: `${sys}/${dia} mmHg`, source: 'Kimon', measuredAt: at, id: `r-${d}` }; };
function record() {
  const notes = [];
  for (let d = 0; d < 7; d++) if (d !== 2) notes.push({ tsUTC: new Date(NOW.getTime() - d * DAY - 2 * 3600000).toISOString(), by: 'Kimon', tag: 'meds-taken', text: noteText('MEDS: taken', { meds: ['Example statin'] }) });
  return {
    testResults: [
      { date: '2026-08-20', test: 'Fasting lipid studies', result: 'LDL-C 4.5 mmol/L', lab: 'Example Pathology', source: 'referral_scan' },
      { date: '2026-11-10', test: 'Cardiologist review (Example)', result: 'Plan: tablet up; targets LDL <1.5', lab: 'Example Cardiology', source: 'Kimon', id: 'doc-20261110-1' },
      ...[...Array(40)].map((_, i) => bp(39 - i, 120 + (i % 3))),
    ],
    notes: [...notes, { tsUTC: '2026-11-11T00:00:00Z', by: 'Sam', tag: 'result-read', text: noteText('RESULT READ: letter', { summary: 'A letter from the heart clinic.', meaning: 'No artery is blocked. The plan is a stronger cholesterol tablet.', source: 'pdf' }) }],
    medications: [{ name: 'Rosuvastatin', dose: '20 mg', frequency: 'Daily', started: '2026-10-01', status: 'current' }],
    changelog: [{ ts: '2026-11-04T00:00:00Z', tab: 'Medications', key: 'Candesartan.status', old: 'current', new: 'stopped', by: 'Kimon' }],
    profile: {}, questions: [], gaps: [],
  };
}
const kimon = person({ role: 'kimon' });
const sam = person({ role: 'family', who: 'Sam', calls: 'Dad', roster: [] });

test('record answers: blood pressure, with a two-week card, in his words and the family\'s', () => {
  const a = recordAnswer('bp', record(), kimon, NOW);
  assert.match(a.reply, /^Your blood pressure has held about \d+\/\d+ for \d+ weeks since candesartan stopped\./);
  assert.match(a.reply, /This week averages \d+\/\d+ over \d+ readings/);
  assert.match(a.reply, /The last reading was \d+\/\d+, today\./);
  assert.equal(a.card.kind, 'bp'); assert.equal(a.card.days.length, 14);
  assert.equal(a.urgency, 'routine'); assert.equal(a.fromRecord, 'bp');
  const f = recordAnswer('bp', record(), sam, NOW);
  assert.match(f.reply, /^Your dad's blood pressure has held/);
  assert.ok(f.replies.every(r => !/\bmy\b/.test(r)), 'the family never says "my"');
});

test('record answers: cholesterol, tablets, the letter and the next step', () => {
  const c = recordAnswer('cholesterol', record(), kimon, NOW);
  assert.equal(c.reply, "Your goal is LDL under 1.5, from your cardiologist. Last 4.5 on 20 Aug, before rosuvastatin. Next: a blood test with your GP.");
  assert.match(recordAnswer('cholesterol', record(), sam, NOW).reply, /from his cardiologist.*with his GP/);
  const t = recordAnswer('tablets', record(), kimon, NOW);
  assert.match(t.reply, /^You ticked your tablets on 6 of the last 7 days \(Rosuvastatin\)\. Today is ticked\.$/);
  assert.equal(t.card.week.length, 7);
  const l = recordAnswer('letter', record(), kimon, NOW);
  assert.match(l.reply, /A letter from the heart clinic\. No artery is blocked\./);
  assert.equal(l.card.docId, 'doc-20261110');
  const n = recordAnswer('next', record(), kimon, NOW);
  assert.match(n.reply, /^On your plan: a blood test with your GP, for LDL under 1\.5\./);
  assert.equal(recordAnswer('nonsense', record(), kimon, NOW), null);
});

test('record answers say plainly when his record has nothing', () => {
  assert.match(recordAnswer('bp', {}, kimon, NOW).reply, /no blood pressure readings in your record yet/);
  assert.match(recordAnswer('cholesterol', {}, kimon, NOW).reply, /no cholesterol test/);
  assert.match(recordAnswer('letter', {}, kimon, NOW).reply, /no letters or results/);
});

test('record answers and the greeting pass the wording rules', () => {
  for (const who of [kimon, sam]) {
    for (const topic of ['bp', 'cholesterol', 'tablets', 'letter', 'next']) {
      const a = recordAnswer(topic, record(), who, NOW);
      assert.deepEqual(wordingProblems(a.reply), [], a.reply);
    }
    assert.deepEqual(wordingProblems(greetingLine(record(), who, NOW)), []);
  }
  assert.match(greetingLine(record(), kimon, NOW), /^Your blood pressure has held about/);
});

test('a chat that got no answer is counted by kind only, and never as his entry', () => {
  const n = chatFailedNote('http-504');
  assert.equal(n.tag, 'chat-failed');
  assert.match(n.text, /^CHAT FAILED\nDATA: \{"kind":"http-504"\}$/);
  assert.match(chatFailedNote('<script>').text, /"kind":"script"/);
  assert.ok(APP_TAGS.includes('chat-failed'));
  const w = weeklyKimonEntries({ notes: [{ tsUTC: '2026-12-15T00:00:00Z', by: 'Kimon', ...n }] }, new Date('2026-12-13T13:00:00Z'));
  assert.equal(w.count, 0);
});
