// Invented demo records for local runs, screenshots and the render check.
// Not a real person's data: every number, date and word is made up, and
// dates are relative to "now" so the screens always look current.
// Scenarios: 'demo' (a lived-in month), 'empty' (a new record),
// 'watching' (an urgent log, shown calmly), 'emergency' (a red-flag log).
import { noteText, checkLevel } from '../../public/js/kimon-model.js';

const DAY = 86400000;

export function demoCanon(scenario = 'demo', now = new Date()) {
  const t = now.getTime();
  // d days ago at h o'clock in Melbourne (summer time, +11).
  const day = d => new Date(t - d * DAY).toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' });
  const at = (d, h = 8) => new Date(`${day(d)}T${String(h).padStart(2, '0')}:10:00+11:00`);
  const base = {
    meta: { schema: 'v1' },
    profile: { Age: '67', Sex: 'M', Medicare: 'MUST-NOT-LEAK' },
    conditions: [{ name: 'Coronary artery calcification', status: 'active', since: '2026-09', notes: 'Example only', source: 'demo', updated: '' }],
    testResults: [
      { date: day(95), test: 'CT coronary calcium score (Agatston)', result: 'Total 500 Agatston. LM 0, LAD 310, LCx 90, RCA 100', lab: 'Example Imaging', notes: 'demo', source: 'demo' },
      { date: day(100), test: 'Lipid studies', result: 'LDL-C 4.0 mmol/L; Non-HDL-C 5.0 mmol/L', lab: 'Example Pathology', notes: '', source: 'demo' },
    ],
    questions: [{ id: 'Q1', question: 'How often should he be reviewed?', askWhom: 'cardiologist', priority: '1', status: 'open', answer: '', updated: '' }],
    gaps: [{ id: 'G1', gap: 'Whether his brother had heart trouble', whatAnswersIt: 'Ask him on a call', stepToClose: 'Raise on a call', status: 'open', updated: '' }],
    notes: [], medications: [], changelog: [],
  };
  if (scenario === 'empty') return base;

  const notes = base.notes, results = base.testResults;
  const note = (d, by, tag, text, h = 9) => notes.push({ tsUTC: at(d, h).toISOString(), by, tag, text });

  // Blood pressure: about a month, mornings and some evenings, easing down.
  let k = 0;
  for (let d = 30; d >= 1; d--) {
    if (d % 9 === 4) continue; // a missed day now and then
    const dizzyDay = [5, 13, 20].includes(d);
    const sys = Math.round(147 - (30 - d) * 0.42 + ((d * 7) % 5) - 2 - (dizzyDay ? 11 : 0));
    const dia = Math.round(89 - (30 - d) * 0.2 + ((d * 3) % 3) - 1 - (dizzyDay ? 6 : 0));
    const id = `demo-bp-${++k}`;
    results.push({ date: day(d), test: 'Blood pressure (home)', result: `${sys}/${dia} mmHg`, lab: '', notes: '', source: 'Kimon', measuredAt: at(d, 8).toISOString(), id });
    if (d % 3 === 0) results.push({ date: day(d), test: 'Blood pressure (home)', result: `${sys - 4}/${dia - 2} mmHg`, lab: '', notes: '', source: 'Kimon', measuredAt: at(d, 19).toISOString(), id: `demo-bp-${++k}` });
  }

  // The cardiology letter, 16 days ago, with a home target in it.
  results.push({ date: day(16), test: 'Cardiology review letter', result: 'Reviewed in clinic. Home blood pressure target below 130/80. Rosuvastatin increased. Repeat lipids in 6 to 8 weeks.', lab: 'Example Heart Clinic', notes: 'demo letter', source: 'demo', id: 'doc-demo-1' });
  notes.push({ tsUTC: at(15, 10).toISOString(), by: 'Sam', tag: 'result-read', text: noteText('RESULT READ: Cardiology review letter', { summary: 'A letter from the heart clinic.', meaning: 'The clinic set a home blood pressure target and raised the cholesterol tablet.', askNext: 'When should my cholesterol be re-checked?', docId: 'doc-demo-1' }) });
  base.profile.next_appointment = day(17);
  base.profile.pathway_stage = 'Seen by cardiologist';

  // Medicines: the cholesterol tablet went up the day after the letter.
  base.medications = [
    { name: 'Rosuvastatin', dose: '20 mg', frequency: 'daily', started: day(90), status: 'current', source: 'demo', updated: day(15) },
    { name: 'Aspirin (low dose)', dose: '100 mg', frequency: 'Evening', started: day(90), status: 'current', source: 'demo', updated: day(90) },
  ];
  base.changelog.push({ ts: at(15, 11).toISOString(), tab: 'Medications', key: 'Rosuvastatin.dose', old: '10 mg', new: '20 mg', by: 'Sam' });

  // Aspirin moved to the evening a week and a half before that.
  base.changelog.push({ ts: at(26, 11).toISOString(), tab: 'Medications', key: 'Aspirin (low dose).frequency', old: 'Morning', new: 'Evening', by: 'Kimon' });
  for (const [d, feel, word] of [[24, 'good', 'good'], [19, 'good', 'good'], [9, 'ok', 'so-so'], [3, 'good', 'good']]) note(d, 'Kimon', 'feeling', noteText(`FEELING: ${word}`, { feel }), 10);

  // Tablets: nearly every day before the change, fewer after.
  for (let d = 29; d >= 1; d--) {
    const after = d < 15;
    if (after ? [13, 11, 8, 6, 3].includes(d) : d === 22) continue;
    note(d, 'Kimon', 'meds-taken', noteText('MEDS: taken', { meds: ['Rosuvastatin', 'Aspirin (low dose)'] }), 9);
  }
  // Walks.
  for (let d = 20; d >= 1; d -= 2) note(d, 'Kimon', 'habit', noteText(`HABIT: A 20 minute walk ${d % 6 ? 'done' : 'skipped'}`, { habit: 'A 20 minute walk', done: Boolean(d % 6) }), 17);

  // Dizzy on low-reading days; puffed on two of them.
  for (const d of [20, 13, 5]) note(d, 'Kimon', 'symptom-log', noteText('SYMPTOM: Dizzy or light-headed, earlier today, mild. Standing up from the couch', { symptom: 'dizzy', when: 'today', severity: 'mild', note: 'Standing up from the couch', level: 'soon' }), 12);
  for (const d of [12, 5]) note(d, 'Kimon', 'symptom-log', noteText('SYMPTOM: Short of breath, earlier today, mild. Carrying shopping up the hill', { symptom: 'breath', when: 'today', severity: 'mild', note: 'Carrying shopping up the hill', level: 'soon' }), 16);
  const answers = { breath: 'bit', chest: 'no', dizzy: 'once', racing: 'no', walking: 'same' };
  note(8, 'Kimon', 'body-check', noteText('BODY CHECK: breath: a bit more; chest: not at all; dizzy: once or twice; racing: not at all; walking: about the same', { answers, level: checkLevel(answers) }), 18);

  note(10, 'Kimon', 'kimon-says', 'KIMON SAYS: Garden looks good. A bit puffed carrying the soil');
  note(2, 'Kimon', 'kimon-says', 'KIMON SAYS: Walked to the bakery and back');
  note(1, 'Sam', 'nudge', 'NUDGE: Proud of you');

  if (scenario === 'watching') note(1, 'Kimon', 'symptom-log', noteText('SYMPTOM: Heart racing or fluttering, earlier today, mild. After coffee', { symptom: 'racing', when: 'today', severity: 'mild', note: 'After coffee', level: 'urgent' }), 15);
  if (scenario === 'emergency') notes.push({ tsUTC: new Date(t - 20 * 60000).toISOString(), by: 'Kimon', tag: 'symptom-log', text: noteText('SYMPTOM: Chest pain or pressure, right now, bad', { symptom: 'chest', when: 'now', severity: 'bad', note: '', level: 'emergency' }) });
  return base;
}
