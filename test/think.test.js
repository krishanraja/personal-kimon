import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thinkSystem, cleanThink, fallbackThink } from '../api/think.js';
import { picture, wordingProblems } from '../public/js/picture-model.js';
import { mockComplete } from '../scripts/mock-ai.mjs';
import { demoCanon } from '../scripts/fixtures/demo.mjs';

const NOW = new Date('2026-12-04T22:00:00Z');

test('the write-up prompt carries every rule', () => {
  const s = thinkSystem('family');
  for (const w of ['No diagnosis', 'No doses', 'No medicine instructions', 'No probabilities', '"because"', 'No reassurance', 'call 000']) assert.ok(s.includes(w), w);
});

test('a paragraph that breaks a rule is dropped, never shown', () => {
  const out = cleanThink({ paras: ['His readings have come down since the letter.', 'This is probably the tablet working.', 'He should stop the aspirin because of the bleeding.'], ask: 'Is my risk lower now?', urgency: 'routine' });
  assert.deepEqual(out.paras, ['His readings have come down since the letter.']);
  assert.equal(out.ask, '');
  assert.equal(out.dropped, 2);
});

test('the model can never lower urgency', () => {
  assert.equal(cleanThink({ paras: ['x y z'], urgency: 'routine' }, 'emergency').urgency, 'emergency');
  assert.equal(cleanThink({ paras: ['x y z'], urgency: 'urgent' }, 'soon').urgency, 'urgent');
});

test('the scripted write-up obeys the wording rules', async () => {
  const p = picture(demoCanon('demo', NOW), NOW);
  const r = await mockComplete({ system: thinkSystem('family'), user: 'picture' });
  const out = cleanThink(JSON.parse(r.text), p.urgency);
  assert.equal(out.dropped, 0);
  for (const t of [...out.paras, out.ask]) assert.deepEqual(wordingProblems(t), [], t);
});

test('without the model, the picture itself is the write-up', () => {
  const p = picture(demoCanon('emergency', NOW), NOW);
  const f = fallbackThink(p);
  assert.equal(f.urgency, 'emergency');
  assert.match(f.paras[0], /Call 000 now/);
});
