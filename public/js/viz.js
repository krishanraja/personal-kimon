// Small built-in visuals for the tiles, drawn as plain SVG strings: a
// sparkline, before and after bars, a ring, a half gauge and a week grid.
// Restyled from the software-qa UI library (Stat Cards, Progress Rings) and
// the Corbel dashboard Krish chose (MiniBars, Spark, MiniRing, Gauge,
// Heatmap): solid colours, no gradients, no motion beyond a short draw-in.
// Every visual is decorative (aria-hidden); the tile's words carry the meaning.
const f = n => Math.round(n * 10) / 10;

// values: oldest first, null for a day with nothing. target: a dashed line.
export function spark(values = [], { target = null, w = 120, h = 40 } = {}) {
  const pts = values.map((v, i) => [i, v]).filter(p => p[1] !== null && p[1] !== undefined);
  if (pts.length < 2) return '';
  const all = pts.map(p => p[1]).concat(target ? [target] : []);
  const lo = Math.min(...all) - 2, hi = Math.max(...all) + 2;
  const x = i => f(3 + (i / Math.max(1, values.length - 1)) * (w - 6));
  const y = v => f(h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8));
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ');
  const [ei, ev] = pts[pts.length - 1];
  return `<svg class="vz vz-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true" preserveAspectRatio="none">
    ${target ? `<line class="vz-target" x1="0" x2="${w}" y1="${y(target)}" y2="${y(target)}"/>` : ''}
    <path class="vz-line" d="${d}"/><circle class="vz-end" cx="${x(ei)}" cy="${y(ev)}" r="3.2"/></svg>`;
}

// Two bars, before and after, out of `of`.
export function bars(before, after, of) {
  const hgt = v => f(Math.max(2, (v / (of || 1)) * 36));
  return `<svg class="vz vz-bars" viewBox="0 0 44 40" aria-hidden="true">
    <rect class="vz-well" x="6" y="2" width="13" height="36" rx="5"/><rect class="vz-soft" x="6" y="${f(38 - hgt(before))}" width="13" height="${hgt(before)}" rx="5"/>
    <rect class="vz-well" x="25" y="2" width="13" height="36" rx="5"/><rect class="vz-fill" x="25" y="${f(38 - hgt(after))}" width="13" height="${hgt(after)}" rx="5"/></svg>`;
}

// Mini bars, one per value, last one strong.
export function minibars(values = []) {
  const max = Math.max(1, ...values);
  const n = values.length, bw = 9, gap = 4, w = n * bw + (n - 1) * gap;
  return `<svg class="vz vz-mini" viewBox="0 0 ${w} 40" aria-hidden="true">${values.map((v, i) => {
    const hh = f(Math.max(v ? 3 : 0, (v / max) * 36));
    return `<rect class="vz-well" x="${i * (bw + gap)}" y="2" width="${bw}" height="36" rx="4"/>${hh ? `<rect class="${i === n - 1 ? 'vz-fill' : 'vz-soft'}" x="${i * (bw + gap)}" y="${f(38 - hh)}" width="${bw}" height="${hh}" rx="4"/>` : ''}`;
  }).join('')}</svg>`;
}

// A ring: share 0..1.
export function ring(share = 0) {
  const r = 17, c = 2 * Math.PI * r, s = Math.max(0, Math.min(1, share));
  return `<svg class="vz vz-ring" viewBox="0 0 44 44" aria-hidden="true">
    <circle class="vz-track" cx="22" cy="22" r="${r}"/>
    <circle class="vz-arc" cx="22" cy="22" r="${r}" stroke-dasharray="${f(c * s)} ${f(c)}" transform="rotate(-90 22 22)"/></svg>`;
}

// A half gauge from lo to hi, with the value's knob and the target's tick.
export function gauge(value, { lo = 100, hi = 170, target = null } = {}) {
  const t = v => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const pt = (k, r) => [f(60 + r * Math.cos(Math.PI - k * Math.PI)), f(62 - r * Math.sin(Math.PI - k * Math.PI))];
  const [kx, ky] = pt(t(value), 46);
  const arc = `M14 62 A46 46 0 0 1 106 62`;
  const len = Math.PI * 46;
  const tick = target ? (() => { const [x1, y1] = pt(t(target), 36); const [x2, y2] = pt(t(target), 56); return `<line class="vz-tick" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; })() : '';
  return `<svg class="vz vz-gauge" viewBox="0 0 120 68" aria-hidden="true">
    <path class="vz-track" d="${arc}"/><path class="vz-arc" d="${arc}" stroke-dasharray="${f(len * t(value))} ${f(len)}"/>${tick}
    <circle class="vz-knob" cx="${kx}" cy="${ky}" r="6"/></svg>`;
}

// The week as a grid: rows of 7 cells, each 0..4 (how much happened).
export function grid(rows = []) {
  const cs = 12, gap = 3;
  return `<svg class="vz vz-grid" viewBox="0 0 ${7 * (cs + gap) - gap} ${rows.length * (cs + gap) - gap}" aria-hidden="true">${rows.map((row, r) => row.map((v, i) =>
    `<rect class="vz-h${Math.max(0, Math.min(4, v))}" x="${i * (cs + gap)}" y="${r * (cs + gap)}" width="${cs}" height="${cs}" rx="3"/>`).join('')).join('')}</svg>`;
}

// Seven day wells, oldest first (the approved shell's tablets and readings
// visual): done filled, missed empty, today dashed when not yet done.
export function wells(days = []) {
  const w = 9, g = 4;
  return `<svg class="vz vz-wells" viewBox="0 0 ${days.length * (w + g) - g} 40" width="${days.length * (w + g) - g}" height="40" aria-hidden="true">${days.map((d, i) => {
    const x = i * (w + g);
    const base = `<rect x="${x}" y="0" width="${w}" height="40" rx="4" fill="#14202a" fill-opacity=".08"/>`;
    if (d === 'done') return base + `<rect x="${x}" y="0" width="${w}" height="40" rx="4" fill="#14202a" fill-opacity=".78"/>`;
    if (d === 'today') return base + `<rect x="${x + .75}" y=".75" width="${w - 1.5}" height="38.5" rx="3.5" fill="none" stroke="#14202a" stroke-opacity=".6" stroke-width="1.5" stroke-dasharray="2.5 2"/>`;
    return base;
  }).join('')}</svg>`;
}

// Two wells, before and after (heights relative to the larger).
export function pairWells(a, b) {
  const m = Math.max(a, b) || 1, h = v => Math.max(2, (v / m) * 40);
  return `<svg class="vz vz-pair" viewBox="0 0 30 40" width="30" height="40" aria-hidden="true"><rect x="0" y="0" width="13" height="40" rx="5" fill="#14202a" fill-opacity=".08"/><rect x="0" y="${40 - h(a)}" width="13" height="${h(a)}" rx="5" fill="#14202a" fill-opacity=".32"/><rect x="17" y="0" width="13" height="40" rx="5" fill="#14202a" fill-opacity=".08"/><rect x="17" y="${40 - h(b)}" width="13" height="${h(b)}" rx="5" fill="#14202a" fill-opacity=".85"/></svg>`;
}

// The shell's sparkline: solid ink line, dashed target, no text.
export function inkSpark(values = [], target = null) {
  const pts = values.map((v, i) => [i, v]).filter(p => p[1] != null);
  if (pts.length < 2) return '';
  const all = pts.map(p => p[1]).concat(target ? [target] : []);
  const lo = Math.min(...all) - 2, hi = Math.max(...all) + 2;
  const x = i => (4 + (i / Math.max(1, values.length - 1)) * 86).toFixed(1), y = v => (40 - ((v - lo) / (hi - lo || 1)) * 36).toFixed(1);
  return `<svg class="vz vz-ink" viewBox="0 0 96 44" width="96" height="44" preserveAspectRatio="none" aria-hidden="true">${target ? `<line x1="2" x2="94" y1="${y(target)}" y2="${y(target)}" stroke="#14202a" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ''}<path d="${pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ')}" fill="none" stroke="#14202a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}
