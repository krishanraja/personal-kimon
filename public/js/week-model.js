// "Dad's week": one card for the family, so anyone can see where things
// stand without a phone call. Monday-to-Sunday weeks in Melbourne, the same
// weeks as the North Star count. Facts from his rows only.
// Pure: no DOM, no network.
import { bpSeries } from './metrics.js';
import { melbDay, tabletDays, liveNotes, noteSummary, TAGS, APP_TAGS } from './kimon-model.js';
import { weekStart } from './quick-checks.js';
import { currentMeds } from './meds-model.js';
import { nextQuestions } from './for-doctor.js';
import { myPlan } from './plan-model.js';

const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const avg = rs => rs.length ? { sys: Math.round(rs.reduce((a, r) => a + r.sys, 0) / rs.length), dia: Math.round(rs.reduce((a, r) => a + r.dia, 0) / rs.length), n: rs.length } : null;

// What he said himself this week: messages, symptoms and what he asked Leffy.
const SAID = { [TAGS.talk]: 'said', [TAGS.symptom]: 'symptom', concern: 'asked' };

export function dadsWeek(canon = {}, now = new Date()) {
  const from = weekStart(now), to = addDays(from, 7);
  const today = melbDay(now);
  const inWeek = d => d >= from && d < to;
  // Days of this week so far, today included.
  const days = Math.min(7, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1);

  const rs = bpSeries(canon.testResults || []).readings.filter(r => r.exactTime !== false);
  const thisWeek = rs.filter(r => inWeek(melbDay(r.at)));
  const lastWeek = rs.filter(r => { const d = melbDay(r.at); return d >= addDays(from, -7) && d < from; });
  const readingDays = new Set(thisWeek.map(r => melbDay(r.at))).size;

  const hasMeds = !currentMeds(canon).empty;
  const tabs = [...tabletDays(canon.notes || [], 'Kimon')].filter(inWeek).length;

  const notes = liveNotes(canon.notes || []).filter(n => n.by === 'Kimon' && !APP_TAGS.includes(n.tag) && inWeek(melbDay(n.tsUTC)));
  const said = notes.filter(n => SAID[n.tag]).map(n => {
    const s = noteSummary(n);
    const text = n.tag === 'concern' ? (s.match(/CONCERN:\s*([^\n]*)/) || [, s])[1] : s.replace(/^(KIMON SAYS|SYMPTOM):\s*/i, '');
    return { ts: n.tsUTC, kind: SAID[n.tag], text: text.split('\n')[0].trim() };
  }).filter(x => x.text).sort((a, b) => String(b.ts).localeCompare(String(a.ts)));

  const plan = myPlan(canon, now);
  const q = nextQuestions(canon, now)[0] || null;
  return {
    from, days,
    readings: { days: readingDays, week: avg(thisWeek), last: avg(lastWeek) },
    tablets: hasMeds ? { days: tabs } : null,
    said,
    plan: plan.items,
    ask: q ? { topic: q.topic, id: q.id } : null,
  };
}

// What he said, short enough for the card on a small phone: the first
// clause, cut at a whole word with "…" to show it goes on (His log has it all).
export function shortQuote(text, max = 30) {
  const first = String(text || '').split(/[,.;!?\n]/)[0].trim();
  if (first.length <= max) return first;
  return first.slice(0, max + 1).replace(/\s+\S*$/, '').trim() + '…';
}

// The card's words, for the family. him: what this person calls Kimon.
export function weekLines(w, him = 'Kimon') {
  const L = [];
  const r = w.readings;
  if (r.week) {
    const move = r.last ? r.week.sys - r.last.sys : null;
    L.push(`Average ${r.week.sys}/${r.week.dia}${move === null ? '' : Math.abs(move) < 3 ? ', same as last week' : `, ${Math.abs(move)} ${move < 0 ? 'lower' : 'higher'} than last week`}.`);
  } else L.push(`No blood pressure readings yet this week.`);
  if (w.tablets) L.push(`Tablets ticked on ${w.tablets.days} of ${w.days} day${w.days === 1 ? '' : 's'}.`);
  return L;
}
