// Proves the open app moves onto a newer live version, at a safe moment only
// (public/js/fresh.js). /api/version is faked in the browser: "v1" while the
// page loads, then "v2". Run: node scripts/fresh-check.mjs
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 5400 + Math.floor(Math.random() * 200);
const srv = spawn(process.execPath, ['scripts/dev-server.mjs'], { cwd: root, env: { ...process.env, MOCK_SHEET: '1', MOCK_AI: '1', MOCK_DEMO: 'demo', PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => { log += d; });
for (let i = 0; i < 100 && !log.includes('http://'); i++) await new Promise(r => setTimeout(r, 100));
const base = `http://127.0.0.1:${port}`;
const b = await chromium.launch();
const results = [];
const ok = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' (' + detail + ')' : ''}`); };

async function open(persona, pathName) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.request.post(`${base}/api/login`, { data: { code: 'local', persona } });
  await ctx.addInitScript(() => { try { localStorage.setItem('kimon.me.seenNew', JSON.stringify(Array.from({ length: 0 }))); } catch {} });
  const p = await ctx.newPage();
  let version = 'v1', loads = 0;
  await p.route('**/api/version', r => r.fulfill({ json: { ok: true, version } }));
  p.on('load', () => { loads++; });
  await p.goto(base + pathName, { waitUntil: 'networkidle' });
  await p.waitForTimeout(700);
  // Close What's new if it opened: it counts as a sheet, which blocks a reload.
  await p.evaluate(() => document.querySelectorAll('[data-wn-close]')[0]?.click());
  await p.waitForTimeout(500);
  const come = async () => { await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); };
  return { ctx, p, setVersion: v => { version = v; }, loads: () => loads, come };
}

// 1. Kimon's app on Today: a newer version reloads it.
{
  const { ctx, p, setVersion, loads, come } = await open('kimon', '/me');
  const before = loads();
  setVersion('v2'); await come(); await p.waitForTimeout(1500);
  ok("Kimon's Today reloads onto a newer version", loads() > before, `${loads() - before} reload`);
  await ctx.close();
}
// 2. Kimon mid-entry: no reload while a reading is being typed; reload once he is back on a main tab.
{
  const { ctx, p, setVersion, loads, come } = await open('kimon', '/me');
  await p.locator('[data-readings]').first().click(); await p.waitForTimeout(300);
  await p.locator('[data-add]').first().click(); await p.waitForTimeout(400);
  const before = loads();
  setVersion('v2'); await come(); await p.waitForTimeout(3000);
  ok('No reload while he is entering a reading', loads() === before);
  await p.locator('[data-nav="today"]').first().click(); await p.waitForTimeout(3000);
  ok('Reloads once he is back on Today', loads() > before);
  await ctx.close();
}
// 3. The family app: reload on His record; not during the check-in.
{
  const { ctx, p, setVersion, loads, come } = await open('family', '/');
  await p.locator('.sh-dk[data-go="check"]').click(); await p.waitForTimeout(400);
  const before = loads();
  setVersion('v2'); await come(); await p.waitForTimeout(3000);
  ok('No reload during the Ask Dad check-in', loads() === before);
  await p.locator('.sh-dk[data-go="record"]').click(); await p.waitForTimeout(3000);
  ok('Reloads once back on His record', loads() > before);
  await ctx.close();
}
// 4. The same version never reloads.
{
  const { ctx, p, loads, come } = await open('family', '/');
  const before = loads(); await come(); await p.waitForTimeout(1500);
  ok('The same version does not reload', loads() === before);
  await ctx.close();
}
await b.close(); srv.kill();
console.log(results.every(Boolean) ? `PASS: ${results.length} of ${results.length}` : `FAIL: ${results.filter(x => !x).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
