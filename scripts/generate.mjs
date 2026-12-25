// Genera el crucigrama de una fecha.  node scripts/generate.mjs [YYYY-MM-DD] [--force]
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { N, rng, pattern, makeFiller } from './engine.mjs';
import { freshEntries } from './news.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(root, 'public/puzzles');
const TZ = 'America/Argentina/Buenos_Aires';
export const localDate = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(Date.now() + offset * 864e5));
const dates = () => readdirSync(OUT).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map((f) => f.slice(0, 10)).sort();

export async function generate(date, { budget = 5000 } = {}) {
  mkdirSync(OUT, { recursive: true });
  const r = rng(date);
  const lex = JSON.parse(readFileSync(join(root, 'data/lexicon.json'), 'utf8'));

  // lo usado en los últimos 45 días se evita
  const recent = new Map(), usedClues = new Set();
  dates().filter((d) => d < date).slice(-45).reverse().forEach((d, i) => {
    const p = JSON.parse(readFileSync(join(OUT, d + '.json'), 'utf8'));
    for (const e of p.entries) { if (!recent.has(e.answer)) recent.set(e.answer, i); usedClues.add(e.clue); }
  });

  const fresh = (await freshEntries(date, new Set(Object.keys(lex).filter((w) => !lex[w].k)))).filter((f) => !recent.has(f.answer) && !usedClues.has(f.clue));
  const freshBy = new Map();
  for (const f of fresh.sort((a, b) => b.weight - a.weight)) if (!freshBy.has(f.answer)) freshBy.set(f.answer, f);

  const words = [];
  for (const [w, e] of Object.entries(lex)) {
    if (freshBy.has(w)) continue;
    const seen = recent.get(w);
    let s = 5 - Math.log2(Math.max(e.r, 500) / 500) * 0.6;
    if (e.k) s += e.k === 2 ? 8 : 5;
    if (e.u) s -= 2;
    if (e.c.every((c) => c[0] === 'plural' || c[1].startsWith('He, she'))) s -= 1.5;
    if (seen !== undefined) { if (w.length > 5 || (w.length > 3 && seen < 14)) continue; s -= 6 / (1 + seen / 6); }
    words.push({ w, base: e.b, s: s + r() * 1.5, e });
  }
  for (const f of freshBy.values()) words.push({ w: f.answer, base: f.base, s: 4 + f.weight * 2, f });

  const fill = makeFiller(words);
  const news = words.filter((x) => x.f), cult = words.filter((x) => x.e?.k);
  const deadline = Date.now() + budget;
  let best = null, solved = 0, tries = 0;
  while ((Date.now() < deadline && solved < 40) || (!best && Date.now() < deadline + 60000)) {
    const topNews = news.map((x) => [x.f.weight * (0.35 + r()), x]).sort((a, b) => b[0] - a[0]).slice(0, 30).map((x) => x[1]);
    const topics = new Set(); const uniq = topNews.filter((x) => !topics.has(x.base) && topics.add(x.base));
    tries++; const res = fill(pattern(r), [uniq, cult.map((x) => [r() * (x.e.k === 2 ? 1 : 0.6), x]).sort((a, b) => b[0] - a[0]).slice(0, 60).map((x) => x[1])], r);
    if (!res) continue;
    solved++;
    const nf = res.filter((s) => s.x.f).length, nc = res.filter((s) => s.x.e?.k).length;
    const score = res.reduce((a, s) => a + s.x.s, 0) / res.length + Math.min(nf, 6) * 0.6 + Math.min(nc, 14) * 0.35;
    if (!best || score > best.score) best = { score, res };
  }
  if (!best) throw new Error('No se pudo completar la grilla para ' + date);

  if (process.env.DEBUG) console.log(date, 'grillas', solved, 'de', tries);

  // pistas: se equilibra la variedad de tipos
  const base = { culture: 9, opposite: 3, verb: 2.6, phrase: 2.2, synonym: 2, definition: 2.4, grammar: 3, plural: 1 };
  const count = {}, used = new Set();
  const answers = new Set(best.res.map((s) => s.x.w));
  const clueFor = (x) => {
    if (x.f) return { kind: x.f.day ? 'anniversary' : 'news', clue: x.f.clue, url: x.f.url };
    const opts = x.e.c.map(([kind, clue]) => {
      let p = base[kind] / (1 + (count[kind] || 0) * 0.12) * (0.5 + r());
      if (usedClues.has(clue) || used.has(clue)) p *= 0.1;
      if (clue.toUpperCase().split(/[^A-Z]+/).some((t) => t.length > 3 && answers.has(t))) p *= 0.05; // no regalar otra respuesta
      if (clue.length > 65) p *= 0.6;
      return [p, kind, clue];
    }).sort((a, b) => b[0] - a[0]);
    const [, kind, clue] = opts[0];
    count[kind] = (count[kind] || 0) + 1; used.add(clue);
    return { kind, clue };
  };

  const starts = new Map(); let n = 0;
  for (let c = 0; c < N * N; c++) if (best.res.some((s) => s.cells[0] === c)) starts.set(c, ++n);
  const entries = best.res.map((s) => ({ num: starts.get(s.cells[0]), dir: s.dir, row: Math.floor(s.cells[0] / N), col: s.cells[0] % N, answer: s.x.w, ...clueFor(s.x) }))
    .sort((a, b) => a.dir.localeCompare(b.dir) || a.num - b.num);
  const puzzle = { date, size: N, entries };
  validate(puzzle);
  writeFileSync(join(OUT, date + '.json'), JSON.stringify(puzzle, null, 1) + '\n');
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(dates()) + '\n');
  return puzzle;
}

export function validate(p) {
  const g = {};
  const seen = new Set();
  for (const e of p.entries) {
    if (!e.clue || !e.num || e.answer.length < 3 || seen.has(e.answer)) throw new Error('Entrada inválida: ' + JSON.stringify(e));
    seen.add(e.answer);
    [...e.answer].forEach((ch, i) => {
      const k = (e.row + (e.dir === 'down' ? i : 0)) * p.size + e.col + (e.dir === 'across' ? i : 0);
      if (g[k] && g[k] !== ch) throw new Error(`Cruce inconsistente en ${k}`);
      g[k] = ch;
    });
  }
  for (const k in g) if (!!g[k] !== !!g[p.size * p.size - 1 - k]) throw new Error('Grilla asimétrica');
}

export async function ensure(date, force = false, budget = 8000) {
  if (!force && existsSync(join(OUT, date + '.json'))) return false;
  await generate(date, { budget });
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), force = args.includes('--force');
  const given = args.filter((a) => /^\d{4}-\d\d-\d\d$/.test(a));
  // sin fecha: hoy (si faltara) y mañana, para que esté listo a medianoche
  for (const d of given.length ? given : [localDate(), localDate(1)]) console.log(d, (await ensure(d, force, 40000)) ? 'generado' : 'ya existía');
}
