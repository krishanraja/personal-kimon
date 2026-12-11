import { test } from 'node:test';
import assert from 'node:assert/strict';
import { picture, pictureText, wordingProblems, itemWords, bpTarget, lastCardiology, HORIZONS } from '../public/js/picture-model.js';
import { demoCanon } from '../scripts/fixtures/demo.mjs';

const NOW = new Date('2026-12-04T22:00:00Z'); // 5 Dec, 9am in Melbourne
const canon = s => demoCanon(s, NOW);

test('every item has a headline, evidence, what it bears on, a horizon and a score', () => {
  const p = picture(canon('demo'), NOW);
  assert.ok(p.items.length >= 4, `items: ${p.items.map(x => x.id)}`);
  for (const x of p.items) {
    assert.ok(x.headline.length > 10, x.id);
    assert.ok(Array.isArray(x.evidence) && x.evidence.length, `${x.id} evidence`);
    assert.ok(x.bearsOn, `${x.id} bearsOn`);
    assert.ok(HORIZONS.includes(x.horizon), `${x.id} horizon ${x.horizon}`);
    assert.equal(x.score, Math.round(x.parts.consequence * x.parts.novelty * x.parts.quality * 100) / 100);
  }
  // Ranked by score.
  for (let i = 1; i < p.items.length; i++) assert.ok(p.items[i - 1].score >= p.items[i].score);
  assert.equal(p.top.length, 3);
});

test('blood pressure pace is arithmetic on his own readings, against the target in his record', () => {
  const c = canon('demo');
  assert.deepEqual({ sys: bpTarget(c).sys, dia: bpTarget(c).dia, from: bpTarget(c).from }, { sys: 130, dia: 80, from: 'letter' });
  const x = picture(c, NOW).items.find(i => i.id === 'bp-pace');
  assert.ok(x.facts.perWeek < 0, `slope ${x.facts.perWeek}`);
  assert.match(x.headline, /If this pace holds, it reaches the 130 target around \d+ \w{3}\./);
  assert.ok(x.facts.reach > '2026-12-05');
  // No target in the record: says so, and asking for one becomes the blocker.
  delete c.testResults.find(r => r.id === 'doc-demo-1').result;
  c.testResults.find(r => r.id === 'doc-demo-1').result = 'Reviewed in clinic. Rosuvastatin increased.';
  const y = picture(c, NOW).items.find(i => i.id === 'bp-pace');
  assert.match(y.headline, /no home target/);
  assert.equal(y.blocker, 'No home target in the record');
});

test('tablets around a medicine change: counts before and after, never "because"', () => {
  const x = picture(canon('demo'), NOW).items.find(i => i.kind === 'adherence');
  assert.ok(x, 'adherence item');
  assert.equal(x.facts.of, 14);
  assert.ok(x.facts.before > x.facts.after, `${x.facts.before} > ${x.facts.after}`);
  assert.match(x.headline, /^Tablets ticked \d+ of 14 days before rosuvastatin changed on \d+ \w{3}, and \d+ of 14 after\.$/);
  assert.doesNotMatch(x.headline, /because|mg|dose/i);
});

test('symptoms that come together, and the readings on those days', () => {
  const x = picture(canon('demo'), NOW).items.find(i => i.kind === 'symptoms');
  assert.ok(x, 'symptoms item');
  assert.deepEqual(x.facts.pair.slice().sort(), ['breath', 'dizzy']);
  assert.equal(x.facts.times, 3); // two logs a day apart, and one body check with both
  assert.ok(x.facts.bp && x.facts.bp.on < x.facts.bp.off, JSON.stringify(x.facts.bp));
  assert.match(x.headline, /within a day of each other 3 times/);
});

test('what has changed since the last cardiology contact', () => {
  const c = canon('demo');
  assert.equal(lastCardiology(c, NOW).id, 'doc-demo-1');
  const x = picture(c, NOW).items.find(i => i.kind === 'since');
  assert.match(x.headline, /^Since the cardiology letter on \d+ \w{3}: \d+ readings averaging \d+ \(was \d+\); rosuvastatin changed; /);
  assert.ok(x.evidence.includes('doc-demo-1'));
});

test('what to ask next carries what is blocking it', () => {
  const x = picture(canon('demo'), NOW).items.find(i => i.kind === 'ask');
  assert.ok(x.question.length > 10);
  assert.match(x.blocker, /no next appointment is booked/i);
});

test('triage stays deterministic: an emergency leads, and is never lowered', () => {
  const p = picture(canon('emergency'), NOW);
  assert.equal(p.items[0].kind, 'emergency');
  assert.equal(p.urgency, 'emergency');
  assert.match(p.items[0].headline, /Call 000 now/);
  // An urgent log is carried as a calm "watching" item, with its level kept.
  const w = picture(canon('watching'), NOW);
  const watch = w.items.find(i => i.kind === 'watching');
  assert.equal(watch.urgency, 'urgent');
  assert.equal(w.urgency, 'urgent');
  assert.match(watch.headline, /^Watching: /);
  assert.equal(picture(canon('demo'), NOW).urgency, 'routine');
});

test('an empty record gives an empty picture, not invented items', () => {
  assert.deepEqual(picture(canon('empty'), NOW).items.filter(x => x.kind !== 'ask'), []);
});

test('wording: no diagnosis, risk, chance, likely, probably, because or instruction', () => {
  for (const s of ['demo', 'watching', 'emergency']) for (const whose of ['family', 'kimon']) {
    for (const x of picture(canon(s), NOW, { whose }).items) {
      if (x.kind === 'emergency') continue; // the red-flag rule's own words
      assert.deepEqual(wordingProblems(itemWords(x)), [], `${s}/${whose}/${x.id}: ${itemWords(x)}`);
    }
  }
  // The check itself catches each kind of slip.
  for (const bad of ['This is likely angina', 'His risk is lower', 'a 20% chance', 'probably fine', 'dizzy because of the tablet', 'He should stop the aspirin', 'Take your tablet at night', 'Increase the dose', 'Nothing to worry about', 'He has heart disease', 'a dash — here'])
    assert.ok(wordingProblems(bad).length, bad);
});

test('the picture as text names evidence and blockers', () => {
  const t = pictureText(picture(canon('demo'), NOW));
  assert.match(t, /evidence: /);
  assert.match(t, /Blocked: /);
});
