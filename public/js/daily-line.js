// The one line after he saves a reading: the most informative thing that is
// true today, and not the line he saw last time when another one is true.
// Facts from his own readings and plan only. Wording follows the picture's
// BANNED list (picture-model.js). Pure: no DOM, no network.
import { bpSeries, bpInsight, monthLine } from './metrics.js';
import { melbDay } from './kimon-model.js';
import { myPlan } from './plan-model.js';

const DAY = 86400000;
export const MILESTONES = [7, 14, 21, 30, 50, 60, 75, 100, 150, 200, 250, 300, 365];
const avg = rs => rs.length ? { sys: Math.round(rs.reduce((a, r) => a + r.sys, 0) / rs.length), dia: Math.round(rs.reduce((a, r) => a + r.dia, 0) / rs.length), n: rs.length } : null;

// Every line that is true now, most informative first.
export function dailyLines(canon = {}, now = new Date()) {
  const rs = bpSeries(canon.testResults || []).readings; // newest first
  const b = bpInsight(canon, now);
  if (!b || !rs.length) return [];
  const t = now.getTime(), out = [];
  const latest = rs[0];
  const isToday = melbDay(latest.at) === melbDay(now);

  // 1. A milestone in days in a row.
  if (MILESTONES.includes(b.streak)) out.push({ id: `streak:${b.streak}`, text: `${b.streak} days in a row. Every one of them is in your record for your doctor.` });

  // 2. Today's reading is the lowest or highest top number in 30 days.
  const month = rs.filter(r => t - new Date(r.at).getTime() <= 30 * DAY);
  if (isToday && month.length >= 10) {
    const others = month.filter(r => r !== latest);
    if (latest.sys < Math.min(...others.map(r => r.sys))) out.push({ id: `low:${melbDay(now)}`, text: `Your lowest top number in 30 days.` });
    else if (latest.sys > Math.max(...others.map(r => r.sys))) {
      const w = b.week;
      out.push({ id: `high:${melbDay(now)}`, text: `Your highest top number in 30 days.${w && w.n >= 3 ? ` Your 7-day average is ${w.sys}/${w.dia}.` : ''}` });
    }
  }

  // 3. This week against last week, when the top number moved 3 or more.
  const wk = avg(rs.filter(r => { const a = t - new Date(r.at).getTime(); return a >= 0 && a < 7 * DAY; }));
  const prev = avg(rs.filter(r => { const a = t - new Date(r.at).getTime(); return a >= 7 * DAY && a < 14 * DAY; }));
  if (wk && prev && wk.n >= 3 && prev.n >= 3 && Math.abs(wk.sys - prev.sys) >= 3) {
    const d = wk.sys - prev.sys;
    out.push({ id: `week:${d < 0 ? 'down' : 'up'}`, text: `This week averages ${wk.sys}/${wk.dia}, ${Math.abs(d)} ${d < 0 ? 'lower' : 'higher'} on top than last week.` });
  }

  // 4. His month: steady since the medicine change.
  if (b.month) out.push({ id: 'month', text: monthLine(b.month, 'Your') });

  // 5. The next step on his plan.
  const chol = myPlan(canon, now).items.find(x => x.key === 'cholesterol');
  if (chol?.next) out.push({ id: `plan:${chol.next}`, text: `On your plan: ${chol.next.replace(/^Next: /, '').replace(/^./, c => c.toLowerCase())}, ${chol.goal.replace(/^LDL/, 'for LDL')}.` });

  // 6. Always true: days in a row, or how many readings so far.
  out.push(b.streak >= 2 ? { id: 'streak', text: `${b.streak} days in a row.` } : { id: 'count', text: `${b.count} reading${b.count === 1 ? '' : 's'} so far.` });
  return out;
}

// The line to show: the first true one he has not just seen. recent: the
// ids of the last few lines shown on this phone, newest first.
export function dailyLine(canon = {}, now = new Date(), recent = []) {
  const all = dailyLines(canon, now);
  if (!all.length) return null;
  const seen = new Set(recent.slice(0, 2));
  return all.find(l => !seen.has(l.id)) || all[0];
}
