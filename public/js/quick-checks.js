// Quick questions: small loose ends in Kimon's record that only he can
// settle, each answered with one tap. Worked out from the sheet every time,
// so a question disappears as soon as it is answered by anyone, anywhere.
// Each answer says exactly which writes it makes; the app makes them, then
// saves a "quick-check" note so the question is never asked twice.
// Pure: no DOM, no network. Browser, server and tests.
import { noteData, noteSummary, melbDay, TAGS, tabletDays, liveNotes } from './kimon-model.js';
import { MED_CATALOG } from './med-catalog.js';
import { currentMeds, dailyMeds } from './meds-model.js';
import { medFeel } from './med-feel.js';
import { bpSeries, fmtDate, parseDate, lipidMed, extract } from './metrics.js';

export const QUICK_TAG = 'quick-check';
const DAY = 86400000;

// Brand names and short forms people say, mapped to the name on the list.
// Product names only; anything else matches on the first word of the name.
const ALIASES = {
  'Prednisolone': ['solone', 'prednisolone', 'panafcortelone'],
  'Vitamin D (colecalciferol)': ['vitamin d', 'vit d', 'colecalciferol', 'ostelin'],
  'Aspirin (low dose)': ['aspirin', 'cartia', 'astrix'],
  'Rosuvastatin': ['rosuvastatin', 'crestor'],
  'Atorvastatin': ['atorvastatin', 'lipitor'],
  'Metoprolol': ['metoprolol', 'betaloc', 'minax'],
  'Glyceryl trinitrate spray': ['glyceryl trinitrate', 'nitrolingual', 'gtn spray'],
  'Frusemide (furosemide)': ['frusemide', 'furosemide', 'lasix'],
};
const lower = s => String(s || '').toLowerCase();
const stem = n => lower(n).split(/[\s(]/)[0];
const termsFor = name => ALIASES[name] || [stem(name)];
const has = (text, term) => new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(lower(text));

// Which quick questions he has already answered (or the family has, for
// the same id). Answers live in Notes, tag quick-check, DATA {id, answer}.
export function answeredIds(canon = {}) {
  return new Set((canon.notes || []).filter(n => n.tag === QUICK_TAG).map(n => noteData(n)?.id).filter(Boolean));
}

const isoDay = v => { const p = parseDate(v); return p ? `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : ''; };
// The newest answer to one question id, with when it was given.
export function lastAnswer(canon, id) {
  const n = (canon.notes || []).filter(x => x.tag === QUICK_TAG && noteData(x)?.id === id).sort((a, b) => String(a.tsUTC).localeCompare(String(b.tsUTC))).pop();
  return n ? { answer: noteData(n).answer, ts: n.tsUTC } : null;
}

export function quickChecks(canon = {}, now = new Date()) {
  const done = answeredIds(canon);
  const out = [];

  // 0. An appointment date that has passed. Without this the record froze at
  // a past appointment date with no result. Asked once per date; "still waiting"
  // asks again a week later.
  const appt = isoDay(canon.profile?.next_appointment);
  // A result already in the record from that day on means the answer is in.
  const resultIn = (canon.testResults || []).some(r => !/blood pressure/i.test(r.test) && isoDay(r.date) >= appt);
  if (appt && appt < melbDay(now) && !resultIn) {
    const id = `appt:${appt}`;
    const last = lastAnswer(canon, id);
    const waitedAWeek = last?.answer === 'waiting' && now.getTime() - new Date(last.ts).getTime() >= 7 * DAY;
    if (!last || waitedAWeek) {
      const gap = (canon.gaps || []).find(g => g.status !== 'closed' && /cardiolog/i.test(g.gap) && /appointment|date/i.test(g.gap));
      out.push({
        id, kind: 'appointment', title: 'Your appointment',
        q: last ? `Have the results from ${fmtDate(appt)} come back yet?` : `Your appointment on ${fmtDate(appt)}: do you have the results?`,
        opts: [
          { k: 'results', label: 'Yes, I have them', then: 'photo', writes: gap ? [{ action: 'gap', payload: { id: gap.id, status: 'closed' } }] : [] },
          { k: 'waiting', label: 'Still waiting for them', writes: [] },
          // The deployed sheet refuses an empty value, so the answer itself is the
          // record; the family sets the new date from his record screen.
          { k: 'moved', label: 'It was moved', writes: [] },
        ],
      });
    }
  }

  const meds = currentMeds(canon);
  const listed = (canon.medications || []).filter(m => m.name);

  // 1. A medicine on the list "when needed" that he described as only for a test.
  for (const m of meds.current) {
    if (m.when !== 'When needed') continue;
    const id = `med-when:${m.name}`;
    if (done.has(id)) continue;
    const base = { name: m.name, dose: m.dose, existing: true };
    out.push({
      id, kind: 'medicine', title: m.name,
      q: `When do you take ${m.name}${m.dose ? ' ' + m.dose : ''}?`,
      opts: [
        { k: 'test', label: 'Only before a test or scan', writes: [{ action: 'medication', payload: { ...base, frequency: 'Before a test or procedure', status: 'current' } }] },
        { k: 'needed', label: 'When I need it', writes: [] },
        { k: 'stopped', label: "I don't take it now", writes: [{ action: 'medication', payload: { ...base, frequency: m.when, status: 'stopped' } }] },
      ],
    });
  }

  // 2. A medicine he named in his own words that is not on the list at all.
  const said = (canon.notes || []).filter(n => n.by === 'Kimon' && ['found-out', TAGS.talk, 'fact'].includes(n.tag));
  for (const [name] of MED_CATALOG) {
    if (listed.some(m => termsFor(name).some(t => has(m.name, t)) || stem(m.name) === stem(name))) continue;
    const from = said.find(n => termsFor(name).some(t => has(noteSummary(n), t)));
    if (!from) continue;
    // Use his word for it: "Solone (prednisolone)", not a name he didn't say.
    const generic = name.replace(/ \(.*\)$/, '');
    const word = termsFor(name).find(t => has(noteSummary(from), t));
    const spoken = word && !lower(generic).startsWith(word) ? `${word[0].toUpperCase()}${word.slice(1)} (${lower(generic)})` : generic;
    const id = `mentioned:${name}`;
    if (done.has(id)) continue;
    const add = status => ({ action: 'medication', payload: { name, dose: '', frequency: '', status } });
    out.push({
      id, kind: 'medicine', title: spoken.replace(/ \(.*\)$/, ''),
      q: `You mentioned ${spoken} on ${fmtDate(melbDay(from.tsUTC))}. Do you take it now?`,
      opts: [
        { k: 'yes', label: 'Yes, add it to my list', writes: [add('current')] },
        { k: 'finished', label: "No, I've finished it", writes: [add('stopped')] },
        { k: 'unsure', label: "I'm not sure", writes: [add('unconfirmed')] },
      ],
    });
  }

  // 3. The cardiology appointment gap, still open.
  for (const g of canon.gaps || []) {
    if (g.status === 'closed' || !/cardiolog/i.test(g.gap) || !/appointment|date/i.test(g.gap)) continue;
    const id = `gap:${g.id}`;
    if (done.has(id)) continue;
    out.push({
      id, kind: 'record', title: 'Heart specialist',
      q: 'Have you seen the heart specialist (cardiologist) yet?',
      opts: [
        { k: 'seen', label: "Yes, I've seen them", writes: [{ action: 'gap', payload: { id: g.id, status: 'closed' } }] },
        { k: 'booked', label: 'Not yet, it is booked', writes: [{ action: 'gap', payload: { id: g.id, status: 'in-progress' } }] },
        { k: 'no', label: 'Not yet', writes: [] },
      ],
    });
  }

  // 4. Two doctor questions with an answer he can give in one tap.
  const changes = (canon.changelog || []).filter(c => c.tab === 'Medications' && /\.status$/.test(c.key) && c.new === 'stopped')
    .map(c => `${String(c.key).replace(/\.status$/, '')} stopped`);
  const QS = [
    { re: /medication changes/i, q: 'Did your doctors recommend any medicine changes?', opts: [
      ...(changes.length ? [{ k: 'list', label: `Only ${changes.join(', ')}`, answer: `Only ${changes.join(', ')} (Kimon, ${fmtDate(melbDay(now))})` }] : []),
      { k: 'none', label: 'No changes', answer: `No changes (Kimon, ${fmtDate(melbDay(now))})` },
      { k: 'later', label: 'Not discussed yet', answer: null },
    ] },
    { re: /how often should he be reviewed/i, q: 'How often will you see a doctor about your heart?', opts: [
      ...['Every 3 months', 'Every 6 months', 'Once a year'].map(a => ({ k: a, label: a, answer: `${a} (Kimon, ${fmtDate(melbDay(now))})` })),
      { k: 'later', label: 'Not decided yet', answer: null },
    ] },
  ];
  for (const x of QS) {
    const qn = (canon.questions || []).find(q => q.status !== 'answered' && x.re.test(q.question));
    if (!qn) continue;
    const id = `q:${qn.id}`;
    if (done.has(id)) continue;
    out.push({
      id, kind: 'record', title: 'For your family', q: x.q,
      opts: x.opts.map(o => ({ k: o.k, label: o.label, writes: o.answer ? [{ action: 'question', payload: { id: qn.id, status: 'answered', answer: o.answer } }] : [] })),
    });
  }

  // 5. Days this week he saved a reading but did not tick his tablets.
  const daily = dailyMeds(canon);
  if (daily.length) {
    const ticked = tabletDays(canon.notes || [], 'Kimon');
    // Days he already answered about, whatever he said, are never asked again.
    const askedDays = new Set([...done].filter(id => id.startsWith('tablets:')).flatMap(id => id.slice(8).split(',')));
    const today = melbDay(now);
    const days = [...new Set(bpSeries(canon.testResults || []).readings
      .filter(r => r.by === 'Kimon' && now.getTime() - new Date(r.at).getTime() <= 7 * DAY)
      .map(r => melbDay(r.at)))].filter(d => d !== today && !ticked.has(d) && !askedDays.has(d)).sort();
    const id = `tablets:${days.join(',')}`;
    if (days.length && !done.has(id)) {
      const names = days.map(d => new Date(`${d}T12:00:00+11:00`).toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'Australia/Melbourne' }));
      out.push({
        id, kind: 'tablets', title: 'Tablets',
        q: `Your tablets were not ticked on ${names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]}. Did you take them?`,
        opts: [
          { k: 'yes', label: days.length === 1 ? 'Yes, I took them' : 'Yes, every day', writes: [{ note: { tag: TAGS.meds, summary: 'MEDS: taken (ticked later)', data: { meds: daily.map(m => m.name), days, late: true } } }] },
          { k: 'some', label: 'I missed some', writes: [] },
          { k: 'unsure', label: "I'm not sure", writes: [] },
        ],
      });
    }
  }
  // 6 to 9: his cholesterol medicine and his next check. Worked out from his
  // list and his results, so each one goes away by itself once the record
  // has the answer.
  const lm = lipidMed(canon);
  const medName = lm ? lm.name.replace(/\s*\(.*?\)\s*/g, ' ').trim() : '';
  const ago = ts => now.getTime() - new Date(ts).getTime();

  // 6. Muscle aches, for about 4 weeks after the dose went up.
  if (lm?.doseChange && ago(lm.doseChange.ts) <= 28 * DAY && parseFloat(lm.doseChange.to) > parseFloat(lm.doseChange.from)) {
    const id = `aches:${lm.name}:${lm.doseChange.to}`;
    if (!done.has(id)) out.push({
      id, kind: 'aches', title: medName,
      q: `Any muscle aches since your ${medName} went up to ${lm.doseChange.to}?`,
      opts: [
        { k: 'no', label: 'No aches', writes: [] },
        { k: 'little', label: 'A little', writes: [] },
        { k: 'bad', label: 'Yes, quite bad', writes: [], say: 'Thanks. Mention the aches to your GP this week. Your family can see your answer.' },
      ],
    });
  }

  // 6b. How he has felt since his latest medicine change, once it has had
  // some days to show: from day 4 to day 21, asked once per change. Not when
  // the aches question above already asks about the same change.
  const g = medFeel(canon, now)[0];
  if (g && g.after.days >= 4 && ago(g.ts) <= 21 * DAY) {
    const id = `felt:${g.id}`;
    const aches = lm?.doseChange && g.changes.some(c => c.name === lm.name && c.to === lm.doseChange.to) && parseFloat(lm.doseChange.to) > parseFloat(lm.doseChange.from);
    if (!aches && !done.has(id)) out.push({
      id, kind: 'felt', title: 'Since your change',
      q: `${g.words} on ${fmtDate(g.day)}. How have you felt since?`,
      opts: [
        { k: 'better', label: 'Better', writes: [] },
        { k: 'same', label: 'About the same', writes: [] },
        { k: 'worse', label: 'Not as good', writes: [], then: 'symptom' },
        { k: 'unsure', label: "I'm not sure", writes: [] },
      ],
    });
  }

  // 7. The cholesterol re-check: his last LDL came before the medicine, or
  // is more than 8 weeks old. "Booked" asks again in 4 weeks, "Not yet" in 2.
  if (lm) {
    const ldl = extract(canon.testResults || []).ldl;
    const ldlDay = ldl ? isoDay(ldl.date) : '';
    const start = lm.started || lm.listed;
    const before = ldlDay && start && ldlDay < start;
    if (!ldlDay || before || ago(`${ldlDay}T00:00:00Z`) > 56 * DAY) {
      const id = `ldl-recheck:${ldlDay || 'none'}`;
      const last = lastAnswer(canon, id);
      const again = last && ((last.answer === 'notyet' && ago(last.ts) >= 14 * DAY) || (last.answer === 'booked' && ago(last.ts) >= 28 * DAY));
      if (!last || again) out.push({
        id, kind: 'cholesterol', title: 'Cholesterol test',
        q: last?.answer === 'booked' ? 'Has your cholesterol blood test been done yet?'
          : `Have you booked your cholesterol blood test?${ldlDay ? ` Your last one was on ${fmtDate(ldlDay)}${before ? `, before ${medName.toLowerCase()}` : ''}.` : ''}`,
        opts: [
          { k: 'booked', label: last?.answer === 'booked' ? 'Booked, not done yet' : 'Yes, it is booked', writes: [] },
          { k: 'done', label: 'Done, I have the result', then: 'photo', writes: [] },
          { k: 'notyet', label: 'Not yet', writes: [] },
        ],
      });
    }
  }

  // 8. When he started the cholesterol medicine, by month, if nobody has said.
  if (lm && !lm.started) {
    const id = `started:${lm.name}`;
    if (!done.has(id)) {
      const top = new Date(`${(lm.listed || melbDay(now)).slice(0, 7)}-15T00:00:00Z`);
      // The 15th stands for the month: a time-zone shift in the sheet can never move it into another month.
      const months = [0, 1, 2, 3].map(i => new Date(Date.UTC(top.getUTCFullYear(), top.getUTCMonth() - i, 15)));
      out.push({
        id, kind: 'medicine', title: medName, grid: true,
        q: `When did you start ${medName}? The month is enough.`,
        opts: [
          ...months.map(d => ({ k: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
            writes: [{ action: 'medication', payload: { name: lm.name, started: d.toISOString().slice(0, 10), existing: true } }] })),
          { k: 'earlier', label: 'Earlier', writes: [] },
          { k: 'unsure', label: "I'm not sure", writes: [] },
        ],
      });
    }
  }

  // 9. No appointment ahead: when does he next see a doctor about his heart?
  // Only once the past appointment's own question is settled.
  const nextAppt = isoDay(canon.profile?.next_appointment);
  if (nextAppt && nextAppt < melbDay(now) && !out.some(c => c.kind === 'appointment')) {
    const id = `next-visit:${nextAppt}`;
    const last = lastAnswer(canon, id);
    if (!last || (last.answer === 'unsure' && ago(last.ts) >= 30 * DAY)) out.push({
      id, kind: 'visit', title: 'Your next check',
      q: 'When do you next see a doctor about your heart?',
      opts: [
        { k: 'month', label: 'Within a month', writes: [] },
        { k: 'months', label: 'In the next few months', writes: [] },
        { k: 'ifneeded', label: 'Only if something changes', writes: [] },
        { k: 'unsure', label: "I'm not sure", writes: [] },
      ],
    });
  }
  return out;
}

// At most one question a day, so it never feels like a form. None if he
// has already answered one today (Melbourne). Tablets come first: the days
// in question slip out of the week and out of his memory soonest.
// The appointment first: it is what the family and his doctor need most.
// Muscle aches come next: they matter most while the new dose is fresh.
const FIRST = { appointment: -1, tablets: 0, aches: 0.5, felt: 0.6, cholesterol: 0.8, medicine: 1, record: 2, visit: 3 };
export function todaysQuestion(canon = {}, now = new Date()) {
  const today = melbDay(now);
  if ((canon.notes || []).some(n => n.tag === QUICK_TAG && n.by === 'Kimon' && melbDay(n.tsUTC) === today)) return null;
  const list = quickChecks(canon, now);
  return list.map((c, i) => ({ c, i })).sort((a, b) => (FIRST[a.c.kind] ?? 9) - (FIRST[b.c.kind] ?? 9) || a.i - b.i)[0]?.c || null;
}

// The note that records his answer. Plain words first, for the family feed.
export function quickNote(check, opt) {
  return { tag: QUICK_TAG, summary: `QUICK CHECK: ${check.q} ${opt.label}`, data: { id: check.id, answer: opt.k } };
}

// The weekly check-in: due on any day of a Monday-to-Sunday week (Melbourne)
// in which Kimon has not done one himself.
export function weekStart(now = new Date()) {
  const today = melbDay(now);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function checkInDue(canon = {}, now = new Date()) {
  const from = weekStart(now);
  return !liveNotes(canon.notes || []).some(n => n.tag === TAGS.check && n.by === 'Kimon' && melbDay(n.tsUTC) >= from);
}

// Today's one extra thing, after his reading and tablets. In a week with no
// check-in, the check-in takes the quick question's place until he does it
// (or says "Not today"). A check-in done today is today's one thing.
export function todaysSlot(canon = {}, now = new Date(), { checkSkipped = false, quickSkipped = false } = {}) {
  if (!checkSkipped && checkInDue(canon, now)) return { kind: 'checkin' };
  const today = melbDay(now);
  if (liveNotes(canon.notes || []).some(n => n.tag === TAGS.check && n.by === 'Kimon' && melbDay(n.tsUTC) === today)) return null;
  if (quickSkipped) return null;
  const check = todaysQuestion(canon, now);
  return check ? { kind: 'quick', check } : null;
}
