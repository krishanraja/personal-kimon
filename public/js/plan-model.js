// "My plan": where Kimon stands against what his doctors set, in plain
// words, worked out from his rows every time (cited or silent: an item with
// nothing in his record behind it is left out). Shared by his Today screen,
// the Saved screen's daily line and the family's week card.
// Pure: no DOM, no network. Browser, server and tests.
import { extract, ldlContext, ldlGoal, bpInsight, fmtDate, isoDay } from './metrics.js';
import { lastAnswer } from './quick-checks.js';
import { documents } from './record-model.js';

const shortName = n => String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const fmtNum = v => (Math.round(v * 10) / 10).toFixed(1); // LDL reads 4.0, not 4

// The next step in a few words, for the Today card (it must fit a small
// phone with large text).
const NEXT_SHORT = { 'Next: a blood test with your GP': 'Blood test next.', 'Next: ask your GP about the next step': 'Ask your GP what next.' };

// Cholesterol: his goal, his last test, and the one next step.
// status: 'before' (last test came before his tablet or its rise),
// 'on' (under the goal), 'above' (over it).
function cholesterol(canon) {
  const m = extract(canon.testResults || []);
  const c = ldlContext(canon, m);
  const goal = ldlGoal(canon);
  // Nothing to say without a test or a cholesterol tablet in his record.
  if (!m.ldl && !c.med) return null;
  const goalWho = goal.from === 'cardiologist' ? "your cardiologist's goal" : goal.from === 'doctor' ? "your doctor's goal" : "your lab's goal";
  const day = m.ldl ? isoDay(m.ldl.date) : '';
  const status = !m.ldl || c.before ? 'before' : m.ldl.value < c.target ? 'on' : 'above';
  // The re-check, as he last answered it (the same question id as Today's).
  const ans = lastAnswer(canon, `ldl-recheck:${day || 'none'}`)?.answer || '';
  const next = status === 'on' ? ''
    : ans === 'booked' ? 'Blood test booked'
      : ans === 'done' ? 'Add your new result'
        : status === 'before' ? 'Next: a blood test with your GP'
          : 'Next: ask your GP about the next step';
  // "rosuvastatin went up to 20 mg" reads "rosuvastatin went up": no doses in plain lines.
  const before = c.before ? c.before.replace(/ to .*$/, '') : '';
  const now = !m.ldl ? 'No test in your record yet'
    : `Last ${fmtNum(m.ldl.value)} on ${fmtDate(m.ldl.date)}${before ? `, before ${before}` : ''}`;
  const short = !m.ldl ? next || now
    : status === 'on' ? `Last ${fmtNum(m.ldl.value)} on ${fmtDate(m.ldl.date)}`
      : `Last ${fmtNum(m.ldl.value)}${before ? `, before ${before}` : ''}. ${NEXT_SHORT[next] || next}`.trim();
  return {
    key: 'cholesterol', label: 'Cholesterol', status, short,
    goal: `LDL under ${fmtNum(c.target)}`, goalWho,
    now, next,
    fig: status === 'on' ? 'On target' : `Under ${fmtNum(c.target)}`,
    source: { goal: goal.from, goalDay: goal.day, test: day, med: c.med ? shortName(c.med.name) : '' },
  };
}

// Blood pressure: how it has held, in his own readings.
function bloodPressure(canon, now) {
  const b = bpInsight(canon, now);
  if (!b) return null;
  const mo = b.month;
  if (mo) {
    const since = mo.since ? ` since ${shortName(mo.since.name).toLowerCase()} ${mo.since.what === 'stopped' ? 'stopped' : 'started again'}` : '';
    return {
      key: 'bp', label: 'Blood pressure', status: mo.held ? 'steady' : 'moving',
      fig: `${mo.sys}/${mo.dia}`,
      now: mo.held ? `Steady for ${mo.weeks} weeks${since}` : `Average over ${mo.weeks} weeks${since}`,
      next: '', source: { readings: mo.n, weeks: mo.weeks },
    };
  }
  if (b.week && b.week.n >= 3) {
    return { key: 'bp', label: 'Blood pressure', status: 'early', fig: `${b.week.sys}/${b.week.dia}`, now: '7-day average', next: '', source: { readings: b.week.n, weeks: 1 } };
  }
  return null;
}

// The newest letter from his cardiologist, for "see the whole plan".
function planLetter(canon) {
  return documents(canon).find(d => /cardiolog/i.test(`${d.title} ${d.rows.map(r => `${r.test} ${r.lab}`).join(' ')}`)) || null;
}

export function myPlan(canon = {}, now = new Date()) {
  const items = [cholesterol(canon), bloodPressure(canon, now)].filter(Boolean);
  const letter = planLetter(canon);
  return { items, letter: letter ? { id: letter.id, day: letter.day, title: letter.title } : null };
}

// One line for the family: the plan in their words.
export function planLineFor(item, him = 'Kimon') {
  if (!item) return '';
  if (item.key === 'cholesterol') {
    return item.status === 'on' ? `Cholesterol on target (${item.goal})`
      : `Cholesterol goal ${item.goal}; ${item.now.replace(/^Last/, 'last').replace(/your /g, 'his ')}${item.next ? `. ${item.next.replace(/^Next: /, 'Next: ').replace(/your /g, 'his ')}` : ''}`;
  }
  if (item.key === 'bp') return `Blood pressure ${item.fig}, ${item.now.charAt(0).toLowerCase()}${item.now.slice(1)}`;
  return '';
}
