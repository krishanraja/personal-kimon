// The family's view of Kimon: monitor what he logs, nudge him, and set his
// care plan (habits, tablets). Reads and writes the same sheet he uses.
import { monitor, readPlan, HABIT_IDEAS, TAGS, melbDay, removalNote, liveNotes } from './kimon-model.js';
import { fmtDate, monthLine, changeWords, bpSeries } from './metrics.js';
import { bpTarget } from './picture-model.js';
import { gauge, ring, minibars } from './viz.js';
import { fitScreen } from './fit.js';
import { setFrame } from './frame.js';
import { tile, paginate } from './shell.js';
import { wells, inkSpark } from './viz.js';
import { openSheet } from './record.js';
import { currentMeds, medLine } from './meds-model.js';
import { MED_CATALOG, MED_WHEN, strengthsOf } from './med-catalog.js';

let ctx, root, view = 'home';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LEVEL = { emergency: ['Emergency', 'hot'], urgent: ['Today', 'hot'], soon: ['This week', 'warm'], routine: ['Fine', 'ok'] };
const MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

export function mountDad(el, context) { root = el; ctx = context; render(); }
// What this person calls him: "Dad", "Kim", "Kimon".
const him = () => ctx.me?.().him || 'Kimon';
export function refreshDad() { if (root) render(); }
export function dadHome() { view = 'home'; if (root) render(); }

function render() {
  const canon = ctx.canon();
  if (!canon) { root.innerHTML = '<div class="rec-empty"><h3>Loading</h3></div>'; return; }
  root.classList.remove('sh-tiles');
  ({ plan: planView, log: logView }[view] || home)(canon);
  if (view !== 'home') requestAnimationFrame(() => { root.querySelectorAll('.fit').forEach(ctx.fit); fitScreen(root.closest('.view') || root); });
}

function ago(ts) {
  if (!ts) return 'not yet';
  const d = melbDay(ts), t = melbDay(new Date()), y = melbDay(Date.now() - 86400000);
  return d === t ? 'today' : d === y ? 'yesterday' : fmtDate(d);
}

// The month line already names this change: say it once.
const sameChange = (month, c) => !!month?.since && month.since.name === c.name && month.since.day === c.day;

function feedOf(canon) {
  const m = monitor(canon);
  // Latest few things, newest first: symptoms, what he said, the body check.
  return [
    ...m.logs.map(l => ({ ts: l.ts, tag: TAGS.symptom, nid: l.nid, kind: 'Symptom', tone: (LEVEL[l.level] || LEVEL.soon)[1], text: l.summary.replace(/^SYMPTOM:\s*/, ''), chip: LEVEL[l.level] })),
    ...m.said.map(s => ({ ts: s.ts, kind: 'He said', tone: 'accent', text: s.text })),
    ...(m.lastCheck ? [{ ts: m.lastCheck.ts, tag: TAGS.check, nid: m.lastCheck.nid, kind: 'Body check', tone: (LEVEL[m.lastCheck.level] || LEVEL.routine)[1], text: m.lastCheck.summary.replace(/^BODY CHECK:\s*/, ''), chip: LEVEL[m.lastCheck.level] }] : []),
  ].sort((a, b) => String(b.ts).localeCompare(String(a.ts))).slice(0, 6);
}

function home(canon) {
  const m = monitor(canon);
  const plan = readPlan(canon.profile);
  const hasMeds = !currentMeds(canon).empty;
  const feed = feedOf(canon);
  // Red only for a true emergency; any other alert is something to watch.
  const top = m.alerts[0] || null;
  const em = top && top.level === 'emergency';
  const rs = bpSeries(canon.testResults || []).readings;
  const days7 = [...Array(7)].map((_, i) => { const k = melbDay(Date.now() - (6 - i) * 86400000); return rs.filter(r => melbDay(r.at) === k).length; });
  const target = bpTarget(canon);
  const clean = t => t.replace(/^(SYMPTOM|BODY CHECK):\s*/, '');
  const days14 = [...Array(14)].map((_, i) => { const k = melbDay(Date.now() - (13 - i) * 86400000); const d = rs.filter(r => melbDay(r.at) === k); return d.length ? Math.round(d.reduce((a, r) => a + r.sys, 0) / d.length) : null; });
  const days7w = [...Array(7)].map((_, i) => days7[i] ? 'done' : i === 6 ? 'today' : 'missed');
  const plan7 = { label: 'Care plan', attrs: 'data-plan' };
  // The hero: a true emergency in red; anything else to watch in amber;
  // otherwise his latest blood pressure.
  const hero = em ? tile({ hero: true, tone: 'watch', label: 'Emergency', when: cap(ago(top.ts)), fig: 'Call 000', sub: clean(top.text), action: { label: 'He calls 000 now', attrs: 'data-call000' } }).replace('sh-tile sh-watch', 'sh-tile sh-em')
    : top ? tile({ hero: true, tone: 'watch', label: 'Watching', when: cap(ago(top.ts)), fig: cap(top.levelWord || (/mild/i.test(top.text) ? 'mild' : 'to watch')), sub: clean(top.text), action: plan7 })
    : m.bp ? tile({ hero: true, tone: 'sky', label: 'Blood pressure', when: cap(m.bp.readToday ? 'today' : ago(m.bp.latest.at)), fig: `${m.bp.latest.sys}/${m.bp.latest.dia}`, viz: inkSpark(days14, target?.sys ?? null), sub: m.bp.week ? `7-day average ${m.bp.week.sys}/${m.bp.week.dia}` : 'latest reading', action: plan7 })
    : tile({ hero: true, tone: 'sky', label: `${him()} this week`, fig: m.lastSeen ? `Seen ${ago(m.lastSeen)}` : 'Nothing yet', sub: 'what he logs shows up here', action: plan7 });
  const tiles = [
    m.bp ? tile({ tone: 'sky', label: 'Readings', fig: `${m.bp.daysThisWeek} of 7`, viz: wells(days7w), sub: 'days this week' }) : '',
    tile({ tone: 'lemon', label: 'Body check', fig: m.checkDue ? 'Due' : m.lastCheck ? cap(ago(m.lastCheck.ts)) : 'Not yet', sub: m.lastCheck ? `last ${ago(m.lastCheck.ts)}` : 'not done yet' }),
    tile({ tone: 'coral', label: 'His log', fig: String(feed.length), sub: feed.length ? 'recent entries' : 'nothing this week', tap: feed.length ? 'data-log' : null }),
    hasMeds ? tile({ tone: 'mint', label: 'Tablets', fig: `${m.medsDays} of 7`, sub: 'days ticked' }) : '',
    m.habitDays ? tile({ tone: 'mint', label: plan.habits?.[0]?.text || 'His one thing', fig: `${m.habitDays} of 7`, sub: 'days done' }) : '',
  ].filter(Boolean);
  setFrame({ el: root, title: 'Monitor', chip: em ? { text: 'Emergency', kind: 'em' } : top ? { text: `${m.alerts.length} to watch`, kind: 'watch' } : null, act: { label: 'Send a nudge', onClick: () => nudgeSheet(canon) } });
  root.innerHTML = hero + `<div class="sh-grid">${tiles.join('')}</div>`;
  root.classList.add('sh-tiles');
  root.querySelector('[data-plan]')?.addEventListener('click', () => { view = 'plan'; render(); });
  root.querySelector('[data-call000]')?.addEventListener('click', () => { location.href = 'tel:000'; });
  root.querySelector('[data-log]')?.addEventListener('click', () => { view = 'log'; render(); });
  requestAnimationFrame(() => paginate(root, 0, root));
}

// His log: the latest entries, one screen, with remove for a mistake.
function logView(canon) {
  const feed = feedOf(canon);
  setFrame({ el: root, title: 'His log', back: () => { view = 'home'; render(); } });
  root.innerHTML = `<section class="dad-feed" data-deck>${feed.map((f, i) => `<div class="ev"><span class="ev-kind">${esc(f.kind)}</span><span class="ev-body"><b>${esc(ago(f.ts))}</b><span>${esc(f.text)}</span></span>${f.tag ? `<button class="x" data-rm-ev="${i}" aria-label="Remove this entry">×</button>` : ''}</div>`).join('')}</section>`;
  // An entry logged by mistake: a "removed" marker hides it everywhere; the sheet keeps both.
  root.querySelectorAll('[data-rm-ev]').forEach(btn => btn.onclick = async () => {
    const f = feed[+btn.dataset.rmEv];
    if (!confirm(`Remove this ${f.kind.toLowerCase()}? Only if it was logged by mistake. It stays in the sheet's history.`)) return;
    const r = removalNote({ tsUTC: f.ts, tag: f.tag, nid: f.nid });
    canon.notes = liveNotes([...(canon.notes || []), { ...r, tsUTC: new Date().toISOString(), by: ctx.who() }]);
    render();
    const res = await ctx.save('note', r);
    ctx.toast(res.ok ? 'Removed' : 'Removed here. It will save when you are online.');
  });
}
const cap = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);

const NUDGES = ['Proud of you ♥', 'Time for your walk?', 'Did you take your tablets?', 'Can you do your body check?', 'How are you feeling today?'];
function nudgeSheet(canon) {
  // One tap sends a ready nudge; or speak one. No typing.
  openSheet(`<p class="kicker">Nudge ${esc(him())}</p>
    <div class="nudge-picks">${NUDGES.map(n => `<button class="pill" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    <p class="said" hidden></p>
    <div class="row"><button class="micbtn" data-mic aria-pressed="false">${MIC}<span>Speak</span></button><button class="btn primary grow" data-send hidden>Send</button></div>
    <p class="meta">Tap one to send it. It shows at the top of his Today screen.</p>`, (sheet, close) => {
    let said = '', sent = false;
    const send = async text => {
      if (sent || !text) return; sent = true;
      (canon.notes || (canon.notes = [])).push({ tsUTC: new Date().toISOString(), by: ctx.who(), tag: TAGS.nudge, text: `NUDGE: ${text}` });
      close();
      const r = await ctx.save('note', { text: `NUDGE: ${text}`, tag: TAGS.nudge });
      ctx.toast(r.ok ? `Sent. ${him()} sees it on his Today screen.` : 'Saved on this phone, will send');
    };
    sheet.querySelectorAll('[data-n]').forEach(b => b.onclick = () => send(b.dataset.n));
    const mic = sheet.querySelector('[data-mic]'), out = sheet.querySelector('.said'), go = sheet.querySelector('[data-send]');
    let stop = null;
    mic.onclick = () => {
      if (stop) { stop(); return; }
      stop = ctx.listen(t => { said = t.trim(); out.textContent = `“${said}”`; out.hidden = !said; go.hidden = !said; }, on => { mic.setAttribute('aria-pressed', String(on === true)); mic.disabled = on === 'busy'; mic.querySelector('span').textContent = on === true ? 'Stop' : on === 'busy' ? 'Writing…' : 'Speak'; if (on === false) stop = null; });
    };
    go.onclick = () => send(said);
  });
}

/* ---------- care plan ---------- */
function planView(canon) {
  const plan = readPlan(canon.profile);
  const draw = () => {
    const meds = currentMeds(canon);
    setFrame({ el: root, title: 'Care plan', back: () => { view = 'home'; render(); }, act: { label: 'Save care plan', onClick: () => root.querySelector('[data-save]')?.click() } });
    root.innerHTML = `
    <article class="card"><div class="fit plan" data-deck>
      <p class="kicker">Habits · he sees one a day</p>
      ${plan.habits.map((h, i) => `<div class="plan-row"><button class="toggle ${h.on !== false ? 'on' : ''}" data-tog="${i}" aria-pressed="${h.on !== false}" aria-label="Turn ${esc(h.text)} ${h.on !== false ? 'off' : 'on'}"><i></i></button><span>${esc(h.text)}</span><button class="x" data-rm="${i}" aria-label="Remove">×</button></div>`).join('') || '<p class="soft">No habits yet.</p>'}
      <button class="pill" data-addh>+ Add a habit</button>
      <p class="kicker">Medicines · the same list ${esc(him())} sees and corrects</p>
      ${meds.current.map(m => `<div class="plan-row"><span><b>${esc(medLine(m))}</b></span><button class="x" data-stop="${esc(m.name)}" aria-label="Mark ${esc(m.name)} as stopped">×</button></div>`).join('')}${meds.unconfirmed.map(m => `<div class="plan-row"><span><b>${esc(medLine(m))}</b> · not confirmed</span></div>`).join('') || (meds.current.length ? '' : '<p class="soft">None recorded yet. Add one once his doctor prescribes it.</p>')}
      <button class="pill" data-addm>+ Add a medicine</button>
    </div></article>
    <button type="button" data-save hidden></button>`;
    root.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => { const h = plan.habits[+b.dataset.tog]; h.on = h.on === false; draw(); });
    root.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { plan.habits.splice(+b.dataset.rm, 1); draw(); });
    // Medicines save straight to the shared list (with a change log), not the care plan.
    const saveMed = async (p, done) => {
      const row = (canon.medications || (canon.medications = [])).find(m => m.name === p.name);
      if (row) Object.assign(row, { dose: p.dose ?? row.dose, frequency: p.frequency ?? row.frequency, status: p.status ?? row.status });
      else canon.medications.push({ name: p.name, dose: p.dose || '', frequency: p.frequency || '', status: p.status || 'current' });
      draw();
      const r = await ctx.save('medication', p);
      ctx.toast(r.ok ? done : 'Kept on this phone. It will save when you are online.');
    };
    root.querySelectorAll('[data-stop]').forEach(b => b.onclick = () => {
      if (confirm(`Mark ${b.dataset.stop} as stopped? It stays in his history.`)) saveMed({ name: b.dataset.stop, status: 'stopped', existing: true }, 'Marked as stopped');
    });
    root.querySelector('[data-addh]').onclick = () => openSheet(`<p class="kicker">Add a habit</p>
      <div class="nudge-picks">${HABIT_IDEAS.filter(x => !plan.habits.some(h => h.text === x)).map(x => `<button class="pill" data-h="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <input id="habitText" maxlength="60" placeholder="Or write your own, short and specific">
      <button class="btn primary" data-ok>Add</button>`, (sheet, close) => {
      const inp = sheet.querySelector('#habitText');
      sheet.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { inp.value = b.dataset.h; });
      sheet.querySelector('[data-ok]').onclick = () => { const t = inp.value.trim(); if (t) { plan.habits.push({ text: t, on: true }); close(); draw(); } };
    });
    // Family adds what they know; by default he confirms it himself on his phone,
    // so the list only says "taking" once he has said so.
    root.querySelector('[data-addm]').onclick = () => openSheet(`<p class="kicker">Add a medicine</p>
      <select id="medName" class="msel"><option value="">Choose a medicine</option>${MED_CATALOG.map(([n]) => `<option>${esc(n)}</option>`).join('')}</select>
      <select id="medDose" class="msel" disabled><option value="">Strength: not sure</option></select>
      <select id="medWhen" class="msel"><option value="">When: not sure</option>${MED_WHEN.map(w => `<option>${esc(w)}</option>`).join('')}</select>
      <div class="nudge-picks"><button class="pill on" data-st="unconfirmed">Ask ${esc(him())} to confirm</button><button class="pill" data-st="current">I know he takes it</button></div>
      <button class="btn primary" data-ok disabled>Add</button>`, (sheet, close) => {
      let status = 'unconfirmed';
      const nameSel = sheet.querySelector('#medName'), doseSel = sheet.querySelector('#medDose'), ok = sheet.querySelector('[data-ok]');
      nameSel.onchange = () => {
        doseSel.innerHTML = '<option value="">Strength: not sure</option>' + strengthsOf(nameSel.value).map(d => `<option>${esc(d)}</option>`).join('');
        doseSel.disabled = !nameSel.value; ok.disabled = !nameSel.value;
      };
      sheet.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { status = b.dataset.st; sheet.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b)); });
      ok.onclick = () => {
        const n = nameSel.value; if (!n) return;
        close();
        saveMed({ name: n, dose: doseSel.value, frequency: sheet.querySelector('#medWhen').value, status }, status === 'unconfirmed' ? `Added. ${him()} will be asked to confirm it.` : 'Added to his medicines');
      };
    });
    root.querySelector('[data-save]').onclick = async () => {
      const value = JSON.stringify(plan);
      (canon.profile || (canon.profile = {})).care_plan = value;
      view = 'home'; render();
      const r = await ctx.save('profile', { key: 'care_plan', value });
      ctx.toast(r.ok ? `Care plan saved. ${him()} sees it from today.` : 'Saved on this phone, will sync');
    };
    requestAnimationFrame(() => { root.querySelectorAll('.fit').forEach(ctx.fit); fitScreen(root.closest('.view') || root); });
  };
  draw();
}
