import { store, today, long, clock, points, breakdown } from './store.js';
import { openStats } from './stats.js';
import * as cloud from './cloud.js';

const $ = (s) => document.querySelector(s);

let N, puzzle, days, solution, cells, st, cur, dir = 'across', paused = false;

async function json(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }

const blank = () => ({ v: {}, wrong: {}, shown: {}, errs: 0, t: 0, done: false });

async function start() {
  try {
    days = (await json('puzzles/index.json')).filter((d) => d <= today()).reverse();
    const asked = location.hash.slice(1);
    puzzle = await json(`puzzles/${days.includes(asked) ? asked : days[0]}.json`);
  } catch (e) {
    console.error(e);
    $('#date').textContent = 'No puzzle';
    $('#current').textContent = 'The puzzle did not load. Check your connection and reload the page.';
    return;
  }
  N = puzzle.size; solution = {};
  for (const e of puzzle.entries) {
    e.cells = [...e.answer].map((_, i) => (e.row + (e.dir === 'down' ? i : 0)) * N + e.col + (e.dir === 'across' ? i : 0));
    e.cells.forEach((c, i) => { solution[c] = e.answer[i]; });
  }
  st = store.get(puzzle.date) ?? blank();
  paused = false;
  build();
  const first = puzzle.entries.find((e) => e.dir === 'across');
  cur = first.cells[0]; dir = 'across';
  render();
  $('#grid').focus({ preventScroll: true });
}

function build() {
  $('#date').textContent = long(puzzle.date);
  const grid = $('#grid'); grid.replaceChildren(); grid.classList.remove('solved');
  const nums = Object.fromEntries(puzzle.entries.map((e) => [e.cells[0], e.num]));
  cells = Array.from({ length: N * N }, (_, c) => {
    const el = document.createElement('div');
    el.className = 'cell' + (solution[c] ? '' : ' black');
    el.style.setProperty('--d', Math.floor(c / N) + (c % N));
    if (solution[c]) {
      el.setAttribute('role', 'gridcell');
      if (nums[c]) { const i = document.createElement('i'); i.textContent = nums[c]; el.append(i); }
      el.append(document.createTextNode(''));
      el.addEventListener('click', () => { if (c === cur) turn(); else { cur = c; if (!entry()) turn(); } grid.focus({ preventScroll: true }); render(); });
    }
    grid.append(el); return el;
  });
  for (const d of ['across', 'down']) $('#' + d).replaceChildren(...puzzle.entries.filter((e) => e.dir === d).map((e) => {
    const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span');
    n.textContent = e.num; s.textContent = e.clue; b.append(n, s); li.append(b); e.li = li;
    b.addEventListener('click', () => { go(e); $('#grid').focus({ preventScroll: true }); });
    return li;
  }));
}

const entry = (c = cur, d = dir) => puzzle.entries.find((e) => e.dir === d && e.cells.includes(c));
const other = () => (dir === 'across' ? 'down' : 'across');
const turn = () => { if (entry(cur, other())) dir = other(); };
function go(e) { dir = e.dir; cur = e.cells.find((c) => !st.v[c]) ?? e.cells[0]; render(); }
function step(k) { const l = puzzle.entries, i = l.indexOf(entry()); go(l[(i + k + l.length) % l.length]); }

function render() {
  const e = entry(), x = entry(cur, other());
  cells.forEach((el, c) => {
    if (!solution[c]) return;
    el.lastChild.data = st.v[c] ?? '';
    el.classList.toggle('active', c === cur);
    el.classList.toggle('word', c !== cur && e.cells.includes(c));
    el.classList.toggle('wrong', !!st.wrong[c]);
    el.classList.toggle('shown', !!st.shown[c]);
    el.setAttribute('aria-label', `Row ${Math.floor(c / N) + 1}, column ${(c % N) + 1}, ${st.v[c] ?? 'empty'}`);
  });
  for (const q of puzzle.entries) {
    q.li.classList.toggle('on', q === e);
    q.li.classList.toggle('cross', q === x);
    q.li.classList.toggle('full', q.cells.every((c) => st.v[c] === solution[c]));
  }
  for (const q of [e, x]) { const ol = q?.li.parentElement; if (ol && ol.scrollHeight > ol.clientHeight + 2) { const t = q.li.offsetTop - ol.offsetTop, h = q.li.offsetHeight; if (t < ol.scrollTop) ol.scrollTop = t; else if (t + h > ol.scrollTop + ol.clientHeight) ol.scrollTop = t + h - ol.clientHeight; } }
  const b = document.createElement('b'); b.textContent = `${e.num} ${e.dir}`;
  $('#current').replaceChildren(b, `${e.clue} (${e.answer.length})`);
  $('#current').classList.toggle('full', e.li.classList.contains('full'));
  tick(0);
}

function type(ch) {
  if (st.done) return;
  const e = entry(), i = e.cells.indexOf(cur), had = st.v[cur];
  if (!st.shown[cur]) { st.v[cur] = ch; delete st.wrong[cur]; }
  resume();
  const rest = e.cells.slice(i + 1);
  const nxt = had ? rest[0] : rest.find((c) => !st.v[c]) ?? e.cells.find((c) => !st.v[c]);
  if (nxt !== undefined) cur = nxt;
  save(); finish(); render();
}
function erase() {
  if (st.done) return;
  const e = entry();
  if (!st.v[cur] || st.shown[cur]) { const p = e.cells[e.cells.indexOf(cur) - 1]; if (p !== undefined) cur = p; }
  if (!st.shown[cur]) { delete st.v[cur]; delete st.wrong[cur]; }
  save(); render();
}
function move(dx, dy) {
  const want = dx ? 'across' : 'down';
  if (dir !== want && entry(cur, want)) { dir = want; return render(); }
  let x = cur % N, y = Math.floor(cur / N);
  for (;;) { x += dx; y += dy; if (x < 0 || y < 0 || x >= N || y >= N) return; if (solution[y * N + x]) break; }
  cur = y * N + x; if (!entry()) turn(); render();
}

const save = () => { st.u = Date.now(); store.set(puzzle.date, st); cloud.changed(puzzle.date); };
const scope = (k) => (k === 'letter' ? [cur] : k === 'word' ? entry().cells : Object.keys(solution).map(Number));

function finish() {
  if (st.done || !Object.keys(solution).every((c) => st.v[c] === solution[c])) return;
  st.done = true; st.wrong = {};
  const helped = Object.keys({ ...st.peeked, ...st.shown }).length;
  const now = { n: Object.keys(solution).length, shown: helped, errs: st.errs ?? 0, t: st.t, day: today() };
  const again = !!st.res; // sólo cuenta la primera vez
  st.res ??= now;
  save(); cloud.flush();
  $('#points').replaceChildren(...(again ? [['Points from your first solve', points(puzzle.date, st.res)]] : breakdown(puzzle.date, now)).flatMap(([k, v]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v.toLocaleString('en-GB'); return [dt, dd];
  }));
  $('#result').textContent = `${long(puzzle.date)}, in ${clock(st.t)}${helped ? `, with ${helped} revealed ${helped === 1 ? 'letter' : 'letters'}` : ' and with no letters revealed'}.`;
  const links = puzzle.entries.filter((e) => e.url?.startsWith('https://en.wikipedia.org/'));
  $('#readmore').replaceChildren();
  if (links.length) {
    const p = document.createElement('p'), ul = document.createElement('ul'); p.textContent = 'Read more about today’s names';
    links.forEach((e) => { const li = document.createElement('li'), a = document.createElement('a'); a.href = e.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = decodeURIComponent(e.url.split('/wiki/')[1]).replaceAll('_', ' '); li.append(a); ul.append(li); });
    $('#readmore').append(p, ul);
  }
  $('#grid').classList.add('solved');
  setTimeout(() => $('#done').showModal(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1300);
}

const solvedDay = (d) => !!store.get(d)?.res;
function streak() {
  let n = 0, i = days[0] === today() && !solvedDay(days[0]) ? 1 : 0;
  while (days[i] && solvedDay(days[i])) { n++; i++; }
  return n;
}
function archive() {
  const n = streak();
  $('#streak').textContent = n ? `You have solved ${n} in a row.` : 'Solve today’s puzzle to start a streak.';
  $('#days').replaceChildren(...days.slice(0, 60).map((d) => {
    const li = document.createElement('li'), a = document.createElement('a'), s = document.createElement('span'), p = store.get(d);
    a.href = '#' + d; a.textContent = long(d);
    if (d === puzzle.date) a.setAttribute('aria-current', 'true');
    s.textContent = p?.res ? `${clock(p.res.t)}, ${points(d, p.res).toLocaleString('en-GB')} points` : p && Object.keys(p.v).length ? 'In progress' : '';
    a.append(s); li.append(a); a.addEventListener('click', () => $('#archive').close()); return li;
  }));
  $('#archive').showModal();
}

function tick(k = 1) {
  if (!st) return;
  if (k && !paused && !st.done && !document.hidden && !document.querySelector('dialog[open]')) { st.t += k; if (st.t % 5 === 0) store.set(puzzle.date, st); }
  $('#timer').textContent = clock(st.t);
  $('#timer').classList.toggle('paused', paused);
  $('#timer').setAttribute('aria-label', `${paused ? 'Resume' : 'Pause'} timer, ${clock(st.t)}`);
}
const resume = () => { paused = false; };
setInterval(tick, 1000);

$('#grid').addEventListener('keydown', (ev) => {
  if (!puzzle || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const k = ev.key;
  if (/^[a-z]$/i.test(k)) type(k.toUpperCase());
  else if (k === 'Backspace' || k === 'Delete') erase();
  else if (k === ' ') { turn(); render(); }
  else if (k === 'Tab') {
    // en el primer y último casillero de la lista, Tab sale de la grilla
    const l = puzzle.entries, i = l.indexOf(entry());
    if ((ev.shiftKey && i === 0) || (!ev.shiftKey && i === l.length - 1)) return;
    step(ev.shiftKey ? -1 : 1);
  } else if (k === 'Enter') step(1);
  else if (k.startsWith('Arrow')) move(...{ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k]);
  else return;
  ev.preventDefault();
});
$('#prev').onclick = () => step(-1);
$('#next').onclick = () => step(1);
$('#timer').onclick = () => { paused = !paused; tick(0); };
$('#open-stats').onclick = () => puzzle && openStats(days, puzzle.date, streak());
$('#open-archive').onclick = () => puzzle && archive();
document.querySelectorAll('[data-check]').forEach((b) => { b.onclick = () => {
  for (const c of scope(b.dataset.check)) if (st.v[c] && st.v[c] !== solution[c] && !st.wrong[c]) { st.wrong[c] = 1; st.errs = (st.errs ?? 0) + 1; }
  save(); render(); shut();
}; });
document.querySelectorAll('[data-reveal]').forEach((b) => { b.onclick = () => {
  if (!st.done) for (const c of scope(b.dataset.reveal)) if (st.v[c] !== solution[c]) { st.v[c] = solution[c]; st.shown[c] = 1; delete st.wrong[c]; }
  save(); finish(); render(); shut();
}; });
let armed;
$('#clear').onclick = (ev) => { // dos toques, para no borrar sin querer
  const b = ev.currentTarget;
  if (!armed) { b.textContent = 'Clear all?'; armed = setTimeout(() => { armed = 0; b.textContent = 'Clear'; }, 3000); return; }
  clearTimeout(armed); armed = 0; b.textContent = 'Clear';
  // lo revelado, los errores y el tiempo siguen contando hasta resolverlo por primera vez
  st = st.res ? { ...blank(), res: st.res } : { ...blank(), shown: {}, errs: st.errs ?? 0, t: st.t, peeked: { ...st.peeked, ...st.shown } }; $('#grid').classList.remove('solved'); save(); render();
};
const shut = () => { document.querySelectorAll('.menu[open]').forEach((d) => { d.open = false; }); $('#grid').focus({ preventScroll: true }); };
document.addEventListener('click', (ev) => document.querySelectorAll('.menu[open]').forEach((d) => { if (!d.contains(ev.target)) d.open = false; }));
window.addEventListener('hashchange', start);
// pestaña abierta de un día para otro
let loaded = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== loaded) { loaded = today(); if (!location.hash) start(); } });

for (const row of ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM<']) {
  const div = document.createElement('div');
  for (const ch of row) {
    const b = document.createElement('button');
    if (ch === '<') { b.className = 'wide'; b.setAttribute('aria-label', 'Delete'); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-6-7zM12 9l6 6m0-6-6 6"/></svg>'; } else b.textContent = ch;
    b.onclick = () => puzzle && (ch === '<' ? erase() : type(ch));
    div.append(b);
  }
  $('#keys').append(div);
}
// partidas resueltas antes de que hubiera puntos
async function migrate() {
  for (const d of days ?? []) {
    const p = store.get(d);
    if (!p?.done || p.res) continue;
    const q = await json(`puzzles/${d}.json`).catch(() => null); if (!q) continue;
    const seen = new Set(q.entries.flatMap((e) => [...e.answer].map((_, i) => (e.row + (e.dir === 'down' ? i : 0)) * q.size + e.col + (e.dir === 'across' ? i : 0))));
    p.res = { n: seen.size, shown: Object.keys(p.shown).length, errs: 0, t: p.t, day: null };
    p.u ??= 1; store.set(d, p); if (d === puzzle.date) st.res = p.res; cloud.changed(d);
  }
}
await start();
await migrate();
// al entrar, salir o recibir partidas de otro dispositivo se vuelve a cargar la grilla
cloud.init(async (dates) => { if (!dates || dates.includes(puzzle?.date)) await start(); });
