// The loading screen and What's new once per person (Krish, 8 Dec 2026):
// What's new counts as seen the moment it shows, the ids live in his record
// so another phone knows, and that bookkeeping never counts as Kimon adding
// something, never reaches Leffy, and never shows as "seen" on Monitor.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WHATS_NEW, unseen, seenValue, seenOnServer, missingFromRecord, SEEN_KEY } from '../public/js/whats-new.js';
import { weeklyKimonEntries, monitor, isAppChange } from '../public/js/kimon-model.js';
import { patientContext } from '../api/ask.js';
import { within, WARM_MS } from '../public/js/splash.js';

const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const ids = WHATS_NEW.map(x => x.id);

test('what his record says he has seen is never shown again, on any phone', () => {
  const freshPhone = mem();
  assert.equal(unseen(freshPhone, { server: ids }).length, 0);
  const some = unseen(mem(), { server: ids.slice(1) });
  assert.deepEqual(some.map(x => x.id), [ids[0]]);
  // This phone's own memory still counts too.
  assert.equal(unseen(mem({ 'kimon.me.seenNew': JSON.stringify(ids) }), { server: [] }).length, 0);
});

test('the list saved to his record joins this phone, the record and what just showed, without retired ids', () => {
  const phone = mem({ 'kimon.me.seenNew': JSON.stringify([ids[2], 'retired-id']) });
  const v = seenValue(phone, [ids[1], 'another-retired'], [ids[0]]);
  assert.equal(v, [ids[0], ids[1], ids[2]].join(' '));
  assert.deepEqual(seenOnServer(v), [ids[0], ids[1], ids[2]]);
  assert.deepEqual(seenOnServer(''), []);
  assert.deepEqual(seenOnServer(undefined), []);
  assert.ok(SEEN_KEY.startsWith('app_'));
});

test('a phone that saw items before the record kept them gives them to the record once', () => {
  const phone = mem({ 'kimon.me.seenNew': JSON.stringify(ids.slice(2)) });
  assert.equal(missingFromRecord(phone, []), ids.slice(2).join(' '));
  assert.equal(missingFromRecord(phone, ids.slice(2)), '');
  assert.equal(missingFromRecord(mem(), ids), '');
});

test('saving what he has seen is not an entry of his, and not "last seen" on Monitor', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  const ts = '2026-12-08T09:00:00Z';
  const canon = { notes: [], checkins: [], testResults: [], changelog: [{ ts, tab: 'Profile', key: SEEN_KEY, old: '', new: ids.join(' '), by: 'Kimon' }] };
  assert.equal(isAppChange(canon.changelog[0]), true);
  assert.equal(weeklyKimonEntries(canon, new Date('2026-12-07T00:00:00+11:00')).count, 0);
  assert.equal(monitor(canon, now).lastSeen, '');
  // A real profile change of his still counts.
  canon.changelog.push({ ts, tab: 'Profile', key: 'next_appointment', old: '', new: '2027-01-10', by: 'Kimon' });
  assert.equal(weeklyKimonEntries(canon, new Date('2026-12-07T00:00:00+11:00')).count, 1);
  assert.equal(monitor(canon, now).lastSeen, ts);
});

test('Leffy never sees the app\'s bookkeeping in his profile', () => {
  const ctx = patientContext({ profile: { [SEEN_KEY]: ids.join(' '), pathway_stage: 'Seen the cardiologist' }, notes: [], testResults: [] });
  assert.ok(!ctx.includes(SEEN_KEY) && !ctx.includes(ids[0]));
  assert.ok(ctx.includes('pathway_stage'));
});

test('both pages open on the loading screen, and a warm open skips it', () => {
  for (const [file, page] of [['public/me.html', 'me'], ['public/index.html', 'fam']]) {
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /<div id="splash" class="splash" role="status" aria-live="polite">/, file);
    assert.match(html, /data-splash-cover inert/, file);
    // The <head> script and splash.js agree on the key and the window.
    assert.ok(html.includes(`sessionStorage.getItem('beside.fresh.${page}')`), file);
    assert.ok(html.includes(`<${WARM_MS})`), file);
    assert.ok(html.indexOf('beside.fresh.') < html.indexOf('<body'), `${file}: the warm check runs before the first paint`);
  }
});

test('the wait gives way to the copy on the phone, and never throws', async () => {
  assert.equal(await within(new Promise(r => setTimeout(r, 5)), 200), true);
  assert.equal(await within(new Promise(() => {}), 20), false);
  assert.equal(await within(Promise.reject(new Error('offline')), 200), true);
});

test('no stylesheet has a rule body without its selector (it silently drops the next rule)', () => {
  for (const f of ['public/app.css', 'public/me.css', 'public/shell.css']) {
    const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let depth = 0, prelude = '';
    for (const ch of src) {
      if (ch === '{') { assert.ok(depth > 0 || !/[;}]/.test(prelude), `${f}: stray text before "${prelude.trim().slice(-60)}"`); depth++; prelude = ''; }
      else if (ch === '}') { if (depth === 0) prelude += ch; else depth--; }
      else if (depth === 0) prelude += ch;
    }
    assert.equal(depth, 0, f);
  }
});
