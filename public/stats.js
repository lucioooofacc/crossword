// Estadísticas del mes: resumen, gráficos, tabla y ranking.
import { clock, long, monthResults, today } from './store.js';
import * as cloud from './cloud.js';

const $ = (s) => document.querySelector(s);
const num = (n) => n.toLocaleString('en-GB');
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const svg = (tag, at) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
const shift = (m, k) => { const [y, n] = m.split('-').map(Number); return new Date(Date.UTC(y, n - 1 + k, 1)).toISOString().slice(0, 7); };
const daysIn = (m) => { const [y, n] = m.split('-').map(Number); return new Date(Date.UTC(y, n, 0)).getUTCDate(); };

let month, days, streak;

export function openStats(list, date, run) {
  days = list; streak = run; month = date.slice(0, 7);
  $('#stats').showModal(); draw(); $('#stats').scrollTop = 0;
}
$('#month-prev').onclick = () => { month = shift(month, -1); draw(); };
$('#month-next').onclick = () => { month = shift(month, 1); draw(); };

export function draw() {
  if (!$('#stats').open) return;
  const rows = monthResults(month), total = rows.reduce((a, r) => a + r.pts, 0);
  const open = days.filter((d) => d.startsWith(month)).length;
  $('#stats-title').textContent = long(month + '-01', { month: 'long', year: 'numeric' });
  $('#month-prev').disabled = month <= days.at(-1).slice(0, 7);
  $('#month-next').disabled = month >= today().slice(0, 7);
  $('#tiles').replaceChildren(...[
    ['Points', num(total)], ['Solved', `${rows.length} of ${open}`],
    ['Average time', rows.length ? clock(Math.round(rows.reduce((a, r) => a + r.t, 0) / rows.length)) : 'None yet'],
    ['Best time', rows.length ? clock(Math.min(...rows.map((r) => r.t))) : 'None yet'], ['Current streak', `${streak} ${streak === 1 ? 'day' : 'days'}`],
  ].map(([k, v]) => { const d = el('div'); d.append(el('dt', k), el('dd', v)); return d; }));

  chart($('#chart-points'), rows, (r) => r.pts, [400, 800, 1200, 1600], (r) => `${num(r.pts)} points`, 'Points per day');
  const top = Math.max(10, ...rows.map((r) => r.t / 60)), step = [5, 10, 15, 30, 60, 120, 240, 600].find((s) => top / s <= 4) ?? Math.ceil(top / 4);
  chart($('#chart-time'), rows, (r) => r.t / 60, Array.from({ length: Math.ceil(top / step) }, (_, i) => (i + 1) * step), (r) => clock(r.t), 'Solving time per day');

  if (!rows.length) $('#table').replaceChildren(el('caption', 'No puzzles solved this month yet.'));
  else $('#table').replaceChildren(head(['Day', 'Time', 'Revealed', 'Mistakes', 'Points']), body(rows.map((r) => [long(r.date, { weekday: 'short', day: 'numeric' }), clock(r.t), r.shown, r.errs, num(r.pts)]).reverse()), foot(['Total', clock(rows.reduce((a, r) => a + r.t, 0)), rows.reduce((a, r) => a + r.shown, 0), rows.reduce((a, r) => a + r.errs, 0), num(total)]));
  ranking();
}
const line = (cells, tag = 'td') => { const tr = el('tr'); cells.forEach((c, i) => { const x = el(i ? tag : 'th', String(c)); if (!i || tag === 'th') x.scope = tag === 'th' ? 'col' : 'row'; tr.append(x); }); return tr; };
const wrap = (tag, rows) => { const e = el(tag); e.append(...rows); return e; };
const head = (c) => wrap('thead', [line(c, 'th')]);
const body = (r) => wrap('tbody', r.map((c) => line(c)));
const foot = (c) => wrap('tfoot', [line(c)]);

async function ranking() {
  const box = $('#ranking'), want = month;
  $('#ranking-title').hidden = box.hidden = !cloud.enabled;
  if (!cloud.enabled) return;
  if (!cloud.user()) { box.replaceChildren(el('p', 'Log in to save your points and see how you compare with other players.')); return; }
  try {
    const list = await cloud.ranking(want); if (want !== month) return;
    if (!list.length) { box.replaceChildren(el('p', 'Nobody has points this month yet.')); return; }
    const t = el('table'), b = body(list.map((p, i) => [`${i + 1}. ${p.name}`, p.solved, clock(p.time), num(p.pts)]));
    list.forEach((p, i) => { if (p.uid === cloud.user().uid) b.children[i].className = 'me'; });
    t.append(head(['Player', 'Solved', 'Total time', 'Points']), b); box.replaceChildren(t);
  } catch (e) { console.error(e); if (want === month) box.replaceChildren(el('p', 'The ranking did not load. Check your connection and open Stats again.')); }
}

// Columnas por día. La tabla de abajo tiene los mismos valores para quien no use el gráfico.
function chart(box, rows, value, ticks, label, name) {
  const W = Math.max(280, box.clientWidth || 640), H = 150, L = 48, R = 4, T = 16, B = 20, n = daysIn(month), max = ticks.at(-1);
  const x = (d) => L + ((d - 1) * (W - L - R)) / n, slot = (W - L - R) / n, y = (v) => T + (H - T - B) * (1 - v / max);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': name });
  const text = (tx, ty, s, anchor) => { const t = svg('text', { x: tx, y: ty, 'text-anchor': anchor }); t.textContent = s; g.append(t); return t; };
  for (const v of [0, ...ticks]) { g.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'rule' : 'base' })); text(L - 6, y(v) + 4, num(v), 'end'); }
  for (let d = 1; d <= n; d += slot < 16 ? 5 : 2) text(x(d) + slot / 2, H - 4, d, 'middle');
  const tip = el('div', undefined, 'tip'); tip.hidden = true;
  const bw = Math.min(24, Math.max(3, slot - 2));
  for (const r of rows) {
    const d = +r.date.slice(8), v = value(r), h = Math.max(1, y(0) - y(v)), rad = Math.min(4, h, bw / 2), bx = x(d) + (slot - bw) / 2, by = y(0) - h;
    const bar = svg('path', { class: 'bar', d: `M${bx} ${y(0)}V${by + rad}q0 ${-rad} ${rad} ${-rad}h${bw - 2 * rad}q${rad} 0 ${rad} ${rad}V${y(0)}z` });
    const hit = svg('rect', { x: x(d), y: T, width: slot, height: H - T - B, class: 'hit', tabindex: 0, role: 'img', 'aria-label': `${long(r.date)}: ${label(r)}` });
    const show = () => { tip.replaceChildren(el('b', label(r)), el('span', long(r.date, { weekday: 'short', day: 'numeric', month: 'short' }))); tip.hidden = false; tip.style.left = `${Math.min(W - tip.offsetWidth, Math.max(0, x(d) + slot / 2 - tip.offsetWidth / 2))}px`; tip.style.top = `${Math.max(0, by - tip.offsetHeight - 6)}px`; bar.classList.add('lit'); };
    const hide = () => { tip.hidden = true; bar.classList.remove('lit'); };
    hit.addEventListener('pointerenter', show); hit.addEventListener('pointerleave', hide); hit.addEventListener('focus', show); hit.addEventListener('blur', hide);
    g.append(bar, hit);
  }
  box.replaceChildren(g, tip);
}
