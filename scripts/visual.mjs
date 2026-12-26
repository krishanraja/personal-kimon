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
// 300x649 and 260x563: a 390x844 phone with Android's font size (Chrome's
// page zoom) at 130% and 150%. The page lays out as if the screen were that
// much narrower (Krish, 7 Dec 2026: larger text settings were never tested).
export const SIZES = (arg('--sizes') || '320x640,390x844,412x915,844x390,1280x800,1440x900,1920x1080,300x649,260x563').split(',').map(s => s.split('x').map(Number));
// --text 1.3: older Android browsers scale only the text. Every element's
// font size and line height are raised by this factor before the check.
const TEXT = +(arg('--text') || 1);
// --dark: the phone set to dark theme. The app keeps its one light design.
const DARK = process.argv.includes('--dark');

/* ---------- the states ---------- */
// A target on a later page: try each page of the shell's pager, then turn
// any older deck with Next, until it shows.
// Ask Leffy one question (scripted model), then open the full answer.
const askLeffy = async (p, q, open = true) => {
  await p.locator('#msg').fill(q);
  await p.locator('#sendBtn').click();
  await p.locator('.cm.bot .bmeta').last().waitFor({ timeout: 20000 });
  if (open) await p.locator('[data-more="all"]').last().click();
  await p.waitForTimeout(700);
};
const tap = async (p, sel) => {
  const seen = () => p.locator(sel).first().isVisible().catch(() => false);
  // Step through the shell pager one page at a time (it may show a window of numbers).
  for (let i = 0; i < 20 && !(await seen()); i++) {
    const cur = await p.locator('.sh-pager .sh-on').first().getAttribute('data-pg').catch(() => null);
    if (cur === null) break;
    const next = p.locator(`.sh-pager [data-pg="${+cur + 1}"]:not([disabled])`).first();
    if (!(await next.isVisible().catch(() => false))) break;
    await next.click(); await p.waitForTimeout(200);
  }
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
  { app: 'me', scenario: 'demo', name: 'me-today', section: 'today', go: async () => {} },
  { app: 'me', scenario: 'empty', name: 'me-today-empty', section: 'today', go: async () => {} },
  { app: 'me', scenario: 'emergency', name: 'me-today-emergency', section: 'today', go: async () => {} },
  { app: 'me', scenario: 'demo', name: 'me-whats-new', section: 'today', whatsNew: true, go: async () => {} },
  // The loading screen: not a shell screen, so the anatomy rules do not apply.
  { app: 'me', scenario: 'demo', name: 'me-splash', splash: 4600, plain: true, go: async () => {} },
  // me-picture retired 17 Dec 2026: Today's picture tile gave way to My plan; the
  // same screen is For my doctor (me-doctor).
  { app: 'me', scenario: 'demo', name: 'me-think', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-doctor]')).then(() => tap(p, '[data-think]')).then(() => p.waitForTimeout(1500)) },
  { app: 'me', scenario: 'demo', name: 'me-bp-entry', section: 'today', go: async p => tap(p, '[data-readings]').then(() => tap(p, '[data-add],[data-primary]')) },
  // The morning flow: a reading saved, then today's tablets on the same screen.
  { app: 'me', scenario: 'demo', name: 'me-saved-flow', section: 'today', go: async p => { await tap(p, '[data-readings]'); await tap(p, '[data-add]'); for (const k of ['1', '2', '4', '7', '8']) await p.locator(`[data-k="${k}"]`).click(); await p.locator('[data-save]').click(); await p.waitForTimeout(500); } },
  { app: 'me', scenario: 'demo', name: 'me-plan', section: 'health', go: async p => tap(p, '[data-plan]') },
  { app: 'me', scenario: 'demo', name: 'me-readings', section: 'today', go: async p => tap(p, '[data-readings]') },
  { app: 'me', scenario: 'demo', name: 'me-health', section: 'health', go: async p => meTab(p, 'health') },
  { app: 'me', scenario: 'demo', name: 'me-letters', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-letters]')) },
  { app: 'me', scenario: 'demo', name: 'me-doctor', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-doctor]')) },
  { app: 'me', scenario: 'demo', name: 'me-feeling', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')) },
  { app: 'me', scenario: 'demo', name: 'me-symptom', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')).then(() => tap(p, '[data-log]')) },
  { app: 'me', scenario: 'demo', name: 'me-checkin', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-feel]')).then(() => tap(p, '[data-check]')) },
  { app: 'me', scenario: 'demo', name: 'me-meds', section: 'meds', go: async p => meTab(p, 'meds') },
  { app: 'me', scenario: 'demo', name: 'me-med-edit', section: 'meds', go: async p => meTab(p, 'meds').then(() => tap(p, '[data-m]')) },
  { app: 'me', scenario: 'demo', name: 'me-med-add', section: 'meds', go: async p => meTab(p, 'meds').then(() => tap(p, '[data-addmed]')) },
  { app: 'me', scenario: 'demo', name: 'me-med-new', section: 'meds', go: async p => { await meTab(p, 'meds'); await tap(p, '[data-addmed]'); await p.locator('#mn').selectOption('Ramipril'); } },
  { app: 'me', scenario: 'demo', name: 'me-med-saved', dry: true, section: 'meds', go: async p => { await meTab(p, 'meds'); await tap(p, '[data-m]'); await tap(p, '[data-k="dose"][data-v="40 mg"]'); await tap(p, '[data-save]'); await p.waitForTimeout(900); } },
  { app: 'me', scenario: 'demo', name: 'me-med-story', section: 'meds', go: async p => meTab(p, 'meds').then(() => tap(p, '[data-story]')) },
  { app: 'me', scenario: 'demo', name: 'me-med-one', section: 'meds', go: async p => meTab(p, 'meds').then(() => tap(p, '[data-story]')).then(() => tap(p, '[data-g]')) },
  { app: 'me', scenario: 'demo', name: 'me-talk', section: 'today', go: async p => tap(p, '[data-talk]') },
  { app: 'me', scenario: 'demo', name: 'me-doctor-numbers', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-doctor]')).then(() => tap(p, '[data-nums]')) },
  { app: 'me', scenario: 'demo', name: 'me-question', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-doctor]')).then(() => tap(p, '[data-q]')) },
  { app: 'me', scenario: 'demo', name: 'me-adddoc', section: 'health', go: async p => meTab(p, 'health').then(() => tap(p, '[data-adddoc]')) },
  { app: 'me', scenario: 'demo', name: 'me-leffy', section: 'ask', chat: true, path: '/?full=1&leffy=1', go: async () => {} },
  // Answered from his record on the phone, with a card (record-answer.js).
  { app: 'me', scenario: 'demo', name: 'me-leffy-record', section: 'ask', chat: true, path: '/?full=1&leffy=1', go: async p => askLeffy(p, 'My blood pressure', false) },
  { app: 'me', scenario: 'demo', name: 'me-leffy-answer', section: 'ask', chat: true, path: '/?full=1&leffy=1', go: async p => askLeffy(p, 'What does my calcium score mean?') },
  // The family app
  { app: 'family', scenario: 'demo', name: 'fam-record', section: 'record', go: async () => {} },
  { app: 'family', scenario: 'empty', name: 'fam-record-empty', section: 'record', go: async () => {} },
  { app: 'family', scenario: 'emergency', name: 'fam-record-emergency', section: 'record', go: async () => {} },
  { app: 'family', scenario: 'demo', name: 'fam-think', section: 'record', go: async p => { await tap(p, '#shAct'); await p.waitForTimeout(1600); } },
  { app: 'family', scenario: 'demo', name: 'fam-results', section: 'record', go: async p => tap(p, '#rec [data-go="results"]') },
  { app: 'family', scenario: 'demo', name: 'fam-todo', section: 'record', go: async p => tap(p, '#rec [data-go="todo"]') },
  { app: 'family', scenario: 'demo', name: 'fam-questions', section: 'record', go: async p => tap(p, '#rec [data-go="questions"]') },
  { app: 'family', scenario: 'demo', name: 'fam-history', section: 'record', go: async p => tap(p, '#rec [data-go="history"]') },
  { app: 'family', scenario: 'demo', name: 'fam-check', section: 'check', go: async p => tap(p, '.sh-dk[data-go="check"]') },
  { app: 'family', scenario: 'demo', name: 'fam-monitor', section: 'dad', go: async p => tap(p, '.sh-dk[data-go="dad"]') },
  { app: 'family', scenario: 'watching', name: 'fam-monitor-watching', section: 'dad', go: async p => tap(p, '.sh-dk[data-go="dad"]') },
  { app: 'family', scenario: 'demo', name: 'fam-plan', section: 'dad', go: async p => tap(p, '.sh-dk[data-go="dad"]').then(() => tap(p, '[data-plan]')) },
  { app: 'family', scenario: 'demo', name: 'fam-log', section: 'dad', go: async p => tap(p, '.sh-dk[data-go="dad"]').then(() => tap(p, '[data-log]')) },
  { app: 'family', scenario: 'demo', name: 'fam-chat', section: 'ask', chat: true, go: async p => tap(p, '.sh-dk[data-go="ask"]') },
  { app: 'family', scenario: 'demo', name: 'fam-splash', splash: 700, plain: true, go: async () => {} },
  { app: 'family', scenario: 'demo', name: 'fam-chat-answer', section: 'ask', chat: true, go: async p => tap(p, '.sh-dk[data-go="ask"]').then(() => askLeffy(p, 'What does his calcium score mean?')) },
  { app: 'family', scenario: 'demo', name: 'fam-chat-reply', section: 'ask', chat: true, go: async p => tap(p, '.sh-dk[data-go="ask"]').then(() => askLeffy(p, 'What does his calcium score mean?', false)) },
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
  const allowedScroll = el => !!el.closest('.chat-thread, .thread, [data-scroll-ok]');
  const se = document.scrollingElement;
  if (se.scrollHeight > innerHeight + 1) add('page-scroll', null, `page is ${se.scrollHeight}px tall in ${innerHeight}px`);
  if (se.scrollWidth > innerWidth + 1) add('page-scroll', null, `page is ${se.scrollWidth}px wide in ${innerWidth}px`);
  if (document.body.innerText.includes('\u2014')) add('em-dash', null, (document.body.innerText.match(/.{0,40}\u2014.{0,40}/) || [''])[0]);
  const els = [...document.body.querySelectorAll('*')].filter(visible);
  for (const el of els) {
    const s = getComputedStyle(el);
    // Element scroll: a box that scrolls, or would.
    const oy = s.overflowY, ox = s.overflowX;
    // The chat thread may scroll up and down; nothing scrolls sideways.
    // A box you type in may scroll its own text, as typing needs.
    if (!el.matches('textarea, input') && ((!allowedScroll(el) && /(auto|scroll)/.test(oy) && el.scrollHeight > el.clientHeight + 1) || (/(auto|scroll)/.test(ox) && el.scrollWidth > el.clientWidth + 1)))
      add('element-scroll', el, `${el.scrollHeight}x${el.scrollWidth} in ${el.clientHeight}x${el.clientWidth}`);
    const ownText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    // Contrast (Krish, 7 Dec 2026: "We should never have these text contrast
    // glitches"): every text meets WCAG AA against what is really behind it,
    // 4.5:1, or 3:1 for large text (24px, or 18.66px bold). Disabled controls
    // are exempt, as WCAG allows.
    if (ownText && !el.closest('svg') && !el.closest(':disabled, [aria-disabled="true"]')) {
      const rgba = v => { const m = String(v).match(/rgba?\(([^)]+)\)/); if (!m) return null; const a = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [a[0], a[1], a[2], a.length > 3 ? a[3] : 1]; };
      const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
      const layers = [];
      for (let a = el; a; a = a.parentElement) { const c = rgba(getComputedStyle(a).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
      let back = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) back = over(layers[i], back);
      const fg = over(rgba(s.color) || [0, 0, 0, 1], back);
      const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const L1 = lum(fg), L2 = lum(back), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const fs = parseFloat(s.fontSize), large = fs >= 24 || (fs >= 18.66 && +s.fontWeight >= 700);
      if (ratio < (large ? 3 : 4.5) - 0.01) add('contrast', el, `${ratio.toFixed(2)}:1 (${s.color} on rgb(${back.slice(0, 3).map(Math.round).join(', ')})): ${el.textContent.trim().slice(0, 30)}`);
    }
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
    // Text never runs past the edge of the box it sits in (any filled or
    // rounded element), even where the box lets overflow show (Krish,
    // 7 Dec 2026: text spilling past a card's edge went uncaught in another app).
    {
      const bg = s.backgroundColor.match(/rgba?\(([^)]+)\)/), a = bg ? (bg[1].split(',').map(Number)[3] ?? 1) : 0;
      if ((a > 0.05 || parseFloat(s.borderTopLeftRadius) > 0) && el !== document.body && el !== document.documentElement && el.children.length < 400) {
        const br = el.getBoundingClientRect();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.textContent.trim() || !t.parentElement || !visible(t.parentElement) || allowedScroll(t.parentElement)) continue;
          const rg = document.createRange(); rg.selectNodeContents(t);
          const out = [...rg.getClientRects()].some(r => r.width > 0 && (r.right > br.right + 1 || r.left < br.left - 1 || r.bottom > br.bottom + 1 || r.top < br.top - 1));
          if (out) { add('spill', t.parentElement, `text past the edge of ${typeof el.className === 'string' ? el.className.split(' ')[0] || el.tagName : el.tagName}: ${t.textContent.trim().slice(0, 30)}`); break; }
        }
      }
    }
    // Nothing pokes out of its tile or card: visuals included.
    if (el.matches('.tl, .pic, .jt, .j-card, .card, .tile, .sheet, .btn, .pillbtn, .deck-btn, .sh-tile, .sh-panel, .sh-act, .sh-sbtn, .sh-dk, .sh-chip, .j-row, .qitem, .task, .ev, .mcard')) {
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


/* ---------- the approved anatomy (docs/design/2026-12-05-app-shell/SYSTEM.md) ----------
   Krish, 5 Dec 2026: "Components should always be in the same place." Every
   screen of both apps must sit in the one shell: one bar title, back only at
   the bar's left, at most one primary action and only in the action slot,
   one paging control and only the shell's, the right section lit in the
   navigation, no older chrome, and only the approved colours, radii and font.
   Returns findings plus the geometry that must match across screens. */
function anatomy({ section }) {
  const out = [];
  const tag = el => el ? `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}` : 'page';
  const add = (kind, el, detail) => out.push({ kind: 'anatomy-' + kind, el: tag(el), detail: String(detail).slice(0, 140) });
  const visible = el => {
    if (el.closest('[hidden],[aria-hidden="true"],.sr')) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
  const sheetOpen = [...document.querySelectorAll('.sheet, [role="dialog"]')].some(visible);
  const titles = [...document.querySelectorAll('.sh-title')].filter(visible);
  if (titles.length !== 1) add('title', null, `${titles.length} bar titles`);
  if (titles[0] && !titles[0].textContent.trim()) add('title', titles[0], 'empty title');
  const bar = document.querySelector('.sh-bar');
  for (const h of [...document.querySelectorAll('h1, h2, .spoke-head, .j-head, .top, header')].filter(visible)) {
    if (h.closest('.sh-bar, .sheet, [role="dialog"]') || h.classList.contains('sh-title')) continue;
    if (h.matches('h2') && h.closest('.sh-tile')) continue;
    add('legacy-header', h, h.textContent.trim().slice(0, 40));
  }
  const back = [...document.querySelectorAll('.sh-back, [data-back], .back')].filter(visible).filter(b => !b.closest('.sheet, [role="dialog"]'));
  for (const b of back) if (!b.closest('.sh-bar')) add('back-outside-bar', b, 'back button outside the bar');
  // Primary actions: the accent green fill, anywhere but the action slot and the chat composer.
  const ACCENT = 'rgb(47, 107, 79)';
  const acts = [...document.querySelectorAll('.sh-act, .sh-actrow')].filter(visible);
  if (acts.length > 1) add('two-actions', acts[1], 'more than one action slot');
  for (const el of [...document.querySelectorAll('button, a, [role="button"]')].filter(visible)) {
    if (el.closest('.sh-act, .sh-actrow, .sheet, [role="dialog"], #composer, .composer') || el.classList.contains('sh-dk')) continue;
    if (getComputedStyle(el).backgroundColor === ACCENT) add('stray-primary', el, `green action outside the action slot: ${el.textContent.trim().slice(0, 30)}`);
  }
  // One paging control, the shell's.
  for (const pg of [...document.querySelectorAll('.deck-pager, .j-foot, .pg-foot, .pager, [data-pic-prev], [data-pic-next]')].filter(visible)) {
    if (pg.closest('.sheet, [role="dialog"]')) continue;
    add('stray-pager', pg, 'paging control outside the shell pager');
  }
  // Nothing in the bar sits on top of anything else in it.
  if (titles[0]) {
    const tr = titles[0].getBoundingClientRect();
    for (const o of [...document.querySelectorAll('.sh-bar .sh-chip, .sh-bar .sh-barr > *, .sh-bar .sh-pager, .sh-act')].filter(visible)) {
      if (getComputedStyle(o).visibility === 'hidden' || o.contains(titles[0])) continue;
      const r = o.getBoundingClientRect();
      if (r.left < tr.right - 1 && r.right > tr.left + 1 && r.top < tr.bottom - 1 && r.bottom > tr.top + 1) add('bar-overlap', o, `overlaps the title "${titles[0].textContent.trim()}"`);
    }
  }
  // The pager and the action never cover each other.
  const pgEl = [...document.querySelectorAll('.sh-pager')].find(visible);
  if (pgEl && pgEl.children.length) for (const a of [...document.querySelectorAll('.sh-act, .sh-actrow > *')].filter(visible)) {
    const r1 = pgEl.getBoundingClientRect(), r2 = a.getBoundingClientRect();
    if (r2.left < r1.right - 1 && r2.right > r1.left + 1 && r2.top < r1.bottom - 1 && r2.bottom > r1.top + 1) add('bar-overlap', a, 'the action covers the pager');
  }
  // The section lit in the navigation.
  const lit = [...document.querySelectorAll('.sh-dk[aria-current]')].filter(visible);
  const id = lit[0] ? (lit[0].dataset.nav || lit[0].dataset.go || '') : '';
  if (lit.length !== 1) add('nav', null, `${lit.length} sections lit`);
  else if (section && id !== section) add('nav', lit[0], `"${id}" lit, expected "${section}"`);
  // Colours, radii and the font, on everything showing outside open sheets.
  const PAL = ['#e9ebe4', '#fcfcfb', '#14202a', '#4c5a65', '#2f6b4f', '#dcede3', '#bfe0c4', '#a9dcc6', '#ece2a8', '#e9c9a7', '#85580a', '#f5ead2', '#c4321f', '#ffffff'].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
  const near = (c, a) => PAL.some(p => Math.abs(p[0] - c[0]) + Math.abs(p[1] - c[1]) + Math.abs(p[2] - c[2]) <= 9);
  const seenBg = new Set();
  for (const el of [...document.body.querySelectorAll('*')].filter(visible)) {
    if (!sheetOpen && el.closest('.sheet')) continue;
    if (el.closest('svg')) continue;
    const st = getComputedStyle(el);
    const m = st.backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const v = m[1].split(',').map(Number), a = v.length > 3 ? v[3] : 1;
      if (a >= 0.7 && !near(v)) { const k = st.backgroundColor; if (!seenBg.has(k)) { seenBg.add(k); add('colour', el, `background ${k} is not in the palette`); } }
      if (a > 0.05) {
        const r = el.getBoundingClientRect(), rad = parseFloat(st.borderTopLeftRadius) || 0;
        const ok = rad === 0 || [12, 22].includes(rad) || rad >= Math.min(r.width, r.height) / 2 - 1;
        if (!ok && !el.matches('input, textarea, select')) add('radius', el, `radius ${rad}px`);
      }
    }
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (own && !/Avenir Next/.test(st.fontFamily) && !el.closest('code, pre')) add('font', el, `font ${st.fontFamily.slice(0, 40)}`);
  }
  return { out, geo: { title: rect(titles[0]), back: rect(back.find(b => b.closest('.sh-bar'))), act: rect(document.querySelector('.sh-act:not([hidden])') && visible(document.querySelector('.sh-act')) ? document.querySelector('.sh-act') : null), dock: rect(document.querySelector('.sh-dock')), pager: rect([...document.querySelectorAll('.sh-pager')].find(visible)) } };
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
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: DARK ? 'dark' : 'light' });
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
  // The loading screen itself: the record never answers.
  if (st.splash) await ctx.route('**/api/canon', () => {});
  // What's new: the stand-in record is shared by every screen, and the others
  // save what they have seen. This one reads the record without that list and
  // saves nothing, so every size starts as someone who has not seen it.
  if (st.whatsNew) {
    await ctx.route('**/api/write', r => /"key":"app_/.test(r.request().postData() || '') ? r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }) : r.continue());
    await ctx.route('**/api/canon', async r => { const res = await r.fetch(); const j = await res.json(); if (j.profile) delete j.profile.app_whats_new_seen; await r.fulfill({ response: res, json: j }); });
  }
  // A screen that saves: answer for the server, so the shared record stays
  // the same for every size.
  if (st.dry) await ctx.route('**/api/write', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await p.goto(base + (st.path || (st.app === 'me' ? '/me' : '/')), { waitUntil: st.splash ? 'domcontentloaded' : 'networkidle' });
  if (st.splash) { await p.waitForTimeout(st.splash); return { ctx, p, errors }; }
  // Every other screen: the loading screen must have gone (stuck = a failure).
  await p.locator('#splash').waitFor({ state: 'hidden', timeout: 20000 });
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
  ['contrast', () => { const d = document.createElement('p'); d.style.cssText = 'position:fixed;top:0;left:0;font-size:16px;color:#1c2420;background:#18211c;z-index:9'; d.textContent = 'Dark text on a dark card'; document.body.appendChild(d); }],
  ['console-error', () => { console.error('planted console error'); }],
];

async function main() {
  const browser = await chromium.launch();
  const failures = [];
  let checked = 0;
  const geos = [];
  const states = STATES.filter(s => !ONLY || s.name === ONLY || s.name.startsWith(ONLY));
  const byScenario = [...new Set((PLANT ? STATES.slice(0, 1) : states).map(s => s.scenario))];
  let port = +(arg('--port') || 4300 + Math.floor(Math.random() * 300));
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
        if (TEXT !== 1) {
          await p.evaluate(k => {
            const els = [...document.querySelectorAll('body *')];
            const was = els.map(e => { const c = getComputedStyle(e); return [parseFloat(c.fontSize), c.lineHeight]; });
            els.forEach((e, i) => { e.style.fontSize = `${was[i][0] * k}px`; if (was[i][1].endsWith('px')) e.style.lineHeight = `${parseFloat(was[i][1]) * k}px`; });
            dispatchEvent(new Event('resize'));
          }, TEXT);
          await p.waitForTimeout(500);
        }
        const found = await p.evaluate(audit, { minTap: st.app === 'me' ? 48 : 44 });
        const an = st.plain ? { out: [], geo: {} } : await p.evaluate(anatomy, { section: st.section || null });
        found.push(...an.out);
        geos.push({ state: st.name, app: st.app, size: size.join('x'), ...an.geo });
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
  // Same place on every screen: the title, back, action, navigation and pager
  // sit at one position per app and size.
  for (const key of ['title', 'back', 'act', 'dock', 'pager']) {
    const groups = {};
    for (const g of geos) if (g[key]) (groups[`${g.app}|${g.size}`] ||= []).push(g);
    for (const [k, list] of Object.entries(groups)) {
      const at = g => key === 'title' ? `${g.title[1]}` : key === 'act' ? `${g.act[1] + g.act[3]}|${g.act[3]}` : key === 'pager' ? `${g.pager[0]},${g.pager[1]}` : g[key].join(',');
      const count = {}; for (const g of list) count[at(g)] = (count[at(g)] || 0) + 1;
      const main = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
      for (const g of list) if (at(g) !== main) failures.push({ state: g.state, size: g.size, kind: 'anatomy-moved', el: key, detail: `${key} at ${at(g)}, elsewhere ${main}` });
    }
  }
  const bad = new Set(failures.map(f => f.state));
  console.log(`Anatomy: ${states.length - [...bad].filter(n => states.some(s => s.name === n)).length} of ${states.length} states fully conform`);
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
