// Render check: walks every screen state of both apps (Kimon's /me and the
// family app) at seven sizes against the MOCK_SHEET=1 MOCK_AI=1 dev server,
// with invented records only, and fails on:
//   page or element scroll · cut-off text (ellipsis and clamps included) ·
//   anything spilling out of its tile or card ·
//   a tap target under 44px (48px on /me) · text under 12px · an em dash ·
//   a console error.
// The chat thread is the one place allowed to scroll.
//
// Usage: node scripts/visual.mjs [--shots DIR] [--only NAME] [--sizes 390x844,...] [--plant]
//   --plant  plants one fault of each kind and fails unless every one is caught.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = (() => { try { return require('playwright'); } catch { return require('/opt/node-tools/node_modules/playwright'); } })();

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const PLANT = process.argv.includes('--plant');
const SHOTS = arg('--shots');
const ONLY = arg('--only');
export const SIZES = (arg('--sizes') || '320x640,390x844,412x915,844x390,1280x800,1440x900,1920x1080').split(',').map(s => s.split('x').map(Number));

/* ---------- the states ---------- */
// A target on a later page: try each page of the shell's pager, then turn
// any older deck with Next, until it shows.
const tap = async (p, sel) => {
  const seen = () => p.locator(sel).first().isVisible().catch(() => false);
  const pages = await p.locator('.sh-pager button').count().catch(() => 0);
  for (let i = 0; i < pages && !(await seen()); i++) { await p.locator('.sh-pager button').nth(i).click(); await p.waitForTimeout(200); }
  for (let i = 0; i < 6 && !(await seen()); i++) {
    const next = p.locator('[data-deck-next]:not([disabled])').first();
    if (!(await next.isVisible().catch(() => false))) break;
    await next.click(); await p.waitForTimeout(150);
  }
  await p.locator(sel).first().click({ timeout: 8000 }); await p.waitForTimeout(350);
};
const meTab = async (p, id) => tap(p, `[data-nav="${id}"], [data-tab="${id}"]`);
export const STATES = [
  // Kimon's app
  { app: 'me', scenario: 'demo', name: 'me-today', go: async () => {} },
  { app: 'me', scenario: 'empty', name: 'me-today-empty', go: async () => {} },
  { app: 'me', scenario: 'emergency', name: 'me-today-emergency', go: async () => {} },
  { app: 'me', scenario: 'demo', name: 'me-whats-new', whatsNew: true, go: async () => {} },
  { app: 'me', scenario: 'demo', name: 'me-picture', go: async p => meTab(p, 'health').then(() => tap(p, '[data-picture]')) },
  { app: 'me', scenario: 'demo', name: 'me-think', go: async p => meTab(p, 'health').then(() => tap(p, '[data-picture]')).then(() => tap(p, '[data-think]')).then(() => p.waitForTimeout(1500)) },
  { app: 'me', scenario: 'demo', name: 'me-bp-entry', go: async p => tap(p, '[data-readings]').then(() => tap(p, '[data-add],[data-primary]')) },
  { app: 'me', scenario: 'demo', name: 'me-readings', go: async p => tap(p, '[data-readings]') },
  { app: 'me', scenario: 'demo', name: 'me-health', go: async p => meTab(p, 'health') },
  { app: 'me', scenario: 'demo', name: 'me-letters', go: async p => meTab(p, 'health').then(() => tap(p, '[data-letters]')) },
  { app: 'me', scenario: 'demo', name: 'me-doctor', go: async p => meTab(p, 'health').then(() => tap(p, '[data-doctor]')) },
  { app: 'me', scenario: 'demo', name: 'me-feeling', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')) },
  { app: 'me', scenario: 'demo', name: 'me-symptom', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')).then(() => tap(p, '[data-log]')) },
  { app: 'me', scenario: 'demo', name: 'me-checkin', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')).then(() => tap(p, '[data-check]')) },
  { app: 'me', scenario: 'demo', name: 'me-meds', go: async p => meTab(p, 'meds') },
  { app: 'me', scenario: 'demo', name: 'me-talk', go: async p => tap(p, '[data-talk]') },
  // The family app
  { app: 'family', scenario: 'demo', name: 'fam-record', go: async () => {} },
  { app: 'family', scenario: 'empty', name: 'fam-record-empty', go: async () => {} },
  { app: 'family', scenario: 'emergency', name: 'fam-record-emergency', go: async () => {} },
  { app: 'family', scenario: 'demo', name: 'fam-think', go: async p => { await tap(p, '[data-think]'); await p.waitForTimeout(1600); } },
  { app: 'family', scenario: 'demo', name: 'fam-results', go: async p => tap(p, '#rec [data-go="results"]') },
  { app: 'family', scenario: 'demo', name: 'fam-todo', go: async p => tap(p, '#rec [data-go="todo"]') },
  { app: 'family', scenario: 'demo', name: 'fam-questions', go: async p => tap(p, '#rec [data-go="questions"]') },
  { app: 'family', scenario: 'demo', name: 'fam-history', go: async p => tap(p, '#rec [data-go="history"]') },
  { app: 'family', scenario: 'demo', name: 'fam-check', go: async p => tap(p, '.sh-dk[data-go="check"]') },
  { app: 'family', scenario: 'demo', name: 'fam-monitor', go: async p => tap(p, '.sh-dk[data-go="dad"]') },
  { app: 'family', scenario: 'watching', name: 'fam-monitor-watching', go: async p => tap(p, '.sh-dk[data-go="dad"]') },
  { app: 'family', scenario: 'demo', name: 'fam-plan', go: async p => tap(p, '.sh-dk[data-go="dad"]').then(() => tap(p, '[data-plan]')) },
  { app: 'family', scenario: 'demo', name: 'fam-chat', chat: true, go: async p => tap(p, '.sh-dk[data-go="ask"]') },
];

/* ---------- the checks, run in the page ---------- */
function audit({ minTap }) {
  const out = [];
  const add = (kind, el, detail) => {
    const id = el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : 'page';
    out.push({ kind, el: id, detail: String(detail).slice(0, 140) });
  };
  const visible = el => {
    if (el.closest('[hidden],[aria-hidden="true"],.sr')) return false;
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const allowedScroll = el => !!el.closest('.chat-thread, [data-scroll-ok]');
  const se = document.scrollingElement;
  if (se.scrollHeight > innerHeight + 1) add('page-scroll', null, `page is ${se.scrollHeight}px tall in ${innerHeight}px`);
  if (se.scrollWidth > innerWidth + 1) add('page-scroll', null, `page is ${se.scrollWidth}px wide in ${innerWidth}px`);
  if (document.body.innerText.includes('\u2014')) add('em-dash', null, (document.body.innerText.match(/.{0,40}\u2014.{0,40}/) || [''])[0]);
  const els = [...document.body.querySelectorAll('*')].filter(visible);
  for (const el of els) {
    const s = getComputedStyle(el);
    // Element scroll: a box that scrolls, or would.
    const oy = s.overflowY, ox = s.overflowX;
    if (!allowedScroll(el) && ((/(auto|scroll)/.test(oy) && el.scrollHeight > el.clientHeight + 1) || (/(auto|scroll)/.test(ox) && el.scrollWidth > el.clientWidth + 1)))
      add('element-scroll', el, `${el.scrollHeight}x${el.scrollWidth} in ${el.clientHeight}x${el.clientWidth}`);
    const ownText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (ownText && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') {
      const fs = parseFloat(s.fontSize);
      if (fs < 12) add('tiny-text', el, `${fs}px: ${el.textContent.trim().slice(0, 40)}`);
      // Krish, 4 Dec 2026: "no cut off components". Ellipsis and line clamps
      // count as cut off when they actually cut something.
      if (!allowedScroll(el)) {
        if (el.scrollWidth > el.clientWidth + 1 && s.overflowX !== 'visible') add('clipped-text', el, `wide ${el.scrollWidth}>${el.clientWidth}: ${el.textContent.trim().slice(0, 40)}`);
        if (el.scrollHeight > el.clientHeight + 1 && s.overflowY !== 'visible') add('clipped-text', el, `tall ${el.scrollHeight}>${el.clientHeight}: ${el.textContent.trim().slice(0, 40)}`);
        // Cut off by a box above it that hides overflow, or by the screen.
        const r = el.getBoundingClientRect();
        if (r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1 || r.left < -1) add('clipped-text', el, `off screen: ${el.textContent.trim().slice(0, 40)}`);
        else for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const as = getComputedStyle(a);
          if (as.overflow === 'visible' && as.overflowY === 'visible') continue;
          if (allowedScroll(a)) break;
          const ar = a.getBoundingClientRect();
          if (r.bottom > ar.bottom + 1 || r.right > ar.right + 1 || r.top < ar.top - 1) { add('clipped-text', el, `cut by ${a.className || a.tagName}: ${el.textContent.trim().slice(0, 40)}`); break; }
        }
      }
    }
    // Nothing pokes out of its tile or card: visuals included.
    if (el.matches('.tl, .pic, .jt, .j-card, .card, .tile, .sheet, .btn, .pillbtn, .deck-btn')) {
      const br = el.getBoundingClientRect();
      for (const k of el.querySelectorAll('*')) {
        if (!visible(k)) continue;
        const kr = k.getBoundingClientRect();
        if (kr.right > br.right + 1 || kr.left < br.left - 1 || kr.bottom > br.bottom + 1 || kr.top < br.top - 1) { add('spill', k, `out of ${el.className}: ${(k.textContent || k.tagName).trim().slice(0, 30)}`); break; }
      }
    }
    // Tap targets.
    if (el.matches('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [tabindex="0"]') && !el.disabled) {
      const r = el.getBoundingClientRect();
      if (r.width < minTap - 0.5 || r.height < minTap - 0.5) add('small-target', el, `${Math.round(r.width)}x${Math.round(r.height)}: ${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30)}`);
    }
  }
  return out;
}

/* ---------- the dev server ---------- */
async function startServer(scenario, port) {
  const child = spawn(process.execPath, ['scripts/dev-server.mjs'], {
    cwd: root, env: { ...process.env, MOCK_SHEET: '1', MOCK_AI: '1', MOCK_DEMO: scenario, PORT: String(port), TZ: 'Europe/London' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 100 && !log.includes('http://'); i++) await new Promise(r => setTimeout(r, 100));
  if (!log.includes('http://')) { child.kill(); throw new Error(`dev server did not start: ${log}`); }
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill(), log: () => log };
}

async function openState(browser, base, st, [w, h]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const errors = [];
  const persona = st.app === 'me' ? 'kimon' : 'family';
  const r = await ctx.request.post(`${base}/api/login`, { data: { code: 'local', persona } });
  if (!r.ok()) throw new Error(`login failed ${r.status()}`);
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  const { WHATS_NEW } = await import('../public/js/whats-new.js');
  await p.addInitScript(({ ids, persona, whatsNew }) => {
    try {
      if (!sessionStorage.getItem('__visual')) {
        sessionStorage.setItem('__visual', '1');
        localStorage.setItem('kimon.me.seenNew', JSON.stringify(whatsNew ? [] : ids));
        localStorage.setItem('kimon.me.seenDocs', JSON.stringify(['doc-demo-1']));
        if (persona === 'family') { localStorage.setItem('kimon.who', '"Sam"'); localStorage.setItem('kimon.calls', '"Dad"'); }
      }
    } catch { /* storage blocked */ }
  }, { ids: WHATS_NEW.map(x => x.id), persona, whatsNew: !!st.whatsNew });
  await p.goto(base + (st.app === 'me' ? '/me' : '/'), { waitUntil: 'networkidle' });
  await p.waitForTimeout(500);
  if (st.whatsNew) await p.evaluate(() => localStorage.setItem('kimon.me.t', '1'));
  await st.go(p);
  await p.waitForTimeout(450);
  return { ctx, p, errors };
}

const PLANTS = [
  ['page-scroll', () => { const d = document.createElement('div'); d.style.cssText = 'height:3000px'; document.body.appendChild(d); document.documentElement.style.overflow = 'auto'; document.body.style.overflow = 'auto'; document.body.style.height = 'auto'; }],
  ['element-scroll', () => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:60px;height:60px;overflow:auto;z-index:9'; d.innerHTML = '<div style="height:400px">x</div>'; document.body.appendChild(d); }],
  ['clipped-text', () => { const d = document.createElement('p'); d.style.cssText = 'position:fixed;top:0;left:0;width:60px;height:20px;overflow:hidden;font-size:16px;z-index:9'; d.textContent = 'This sentence is far too long to fit in its little box'; document.body.appendChild(d); }],
  ['small-target', () => { const b = document.createElement('button'); b.textContent = 'x'; b.style.cssText = 'position:fixed;top:0;left:0;width:20px;height:20px;font-size:14px;z-index:9'; document.body.appendChild(b); }],
  ['tiny-text', () => { const d = document.createElement('span'); d.style.cssText = 'position:fixed;top:0;left:0;font-size:9px;z-index:9'; d.textContent = 'tiny'; document.body.appendChild(d); }],
  ['em-dash', () => { const d = document.createElement('span'); d.style.cssText = 'position:fixed;top:0;left:0;font-size:16px;z-index:9'; d.textContent = 'a \u2014 b'; document.body.appendChild(d); }],
  ['spill', () => { const d = document.createElement('div'); d.className = 'tl'; d.style.cssText = 'position:fixed;top:100px;left:10px;width:80px;height:60px;z-index:9'; d.innerHTML = '<svg style="position:absolute;left:50px;width:80px;height:20px"></svg>'; document.body.appendChild(d); }],
  ['clipped-text', () => { const d = document.createElement('p'); d.style.cssText = 'position:fixed;top:200px;left:0;width:60px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:16px;z-index:9'; d.textContent = 'An ellipsis cuts this sentence off'; document.body.appendChild(d); }],
  ['console-error', () => { console.error('planted console error'); }],
];

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  let checked = 0;
  const states = STATES.filter(s => !ONLY || s.name === ONLY || s.name.startsWith(ONLY));
  const byScenario = [...new Set((PLANT ? STATES.slice(0, 1) : states).map(s => s.scenario))];
  let port = 4300 + Math.floor(Math.random() * 300);
  for (const scenario of byScenario) {
    const srv = await startServer(scenario, port += 2);
    try {
      if (PLANT) {
        const st = STATES[0];
        for (const [kind, fn] of PLANTS) {
          const { ctx, p, errors } = await openState(browser, srv.base, st, [390, 844]);
          const count = async () => (await p.evaluate(audit, { minTap: 48 })).map(f => f.kind).concat(errors.map(() => 'console-error')).filter(k => k === kind).length;
          const before = await count();
          await p.evaluate(fn); await p.waitForTimeout(100);
          // Caught only when the planted fault adds a finding of its own kind.
          const caught = (await count()) > before;
          console.log(`${caught ? 'caught' : 'MISSED'}  planted ${kind}`);
          if (!caught) failures.push({ state: 'plant', size: '390x844', kind, detail: 'not caught' });
          await ctx.close();
        }
        continue;
      }
      for (const st of states.filter(s => s.scenario === scenario)) for (const size of SIZES) {
        let ctx, p, errors;
        try { ({ ctx, p, errors } = await openState(browser, srv.base, st, size)); }
        catch (e) { failures.push({ state: st.name, size: size.join('x'), kind: 'state', detail: String(e.message).split('\n')[0] }); continue; }
        const found = await p.evaluate(audit, { minTap: st.app === 'me' ? 48 : 44 });
        for (const e of errors) found.push({ kind: 'console-error', el: 'console', detail: e });
        if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, `${st.name}-${size.join('x')}.png`) }); }
        for (const f of found) failures.push({ state: st.name, size: size.join('x'), ...f });
        checked++;
        await ctx.close();
      }
    } finally { srv.stop(); }
  }
  await browser.close();
  if (PLANT) {
    console.log(failures.length ? `FAIL: ${failures.length} planted fault(s) missed` : `PASS: all ${PLANTS.length} planted faults caught`);
    process.exit(failures.length ? 1 : 0);
  }
  const seen = new Set();
  for (const f of failures) {
    const k = `${f.state}|${f.size}|${f.kind}|${f.el}`;
    if (seen.has(k)) continue; seen.add(k);
    console.log(`${f.state} ${f.size} ${f.kind} ${f.el} ${f.detail}`);
  }
  console.log(`${failures.length ? 'FAIL' : 'PASS'}: ${checked} renders, ${failures.length} problem(s)`);
  process.exit(failures.length ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
