// Construye data/lexicon.json a partir de WordNet y una lista de frecuencias.
// Sólo hace falta correrlo si se cambian las fuentes o las reglas:
//   node scripts/build-lexicon.mjs <carpeta dict de WordNet> <en_50k.txt>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dictDir, freqFile] = process.argv.slice(2);
if (!dictDir || !freqFile) {
  console.error('Uso: node scripts/build-lexicon.mjs <wordnet/dict> <en_50k.txt>');
  process.exit(1);
}
const root = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(join(root, 'data', f), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));

const MAX_RANK = 17000;      // palabras base
const MAX_RANK_FORM = 14000; // formas flexionadas
const LEN = (w) => w.length >= 3 && w.length <= 11;

const freq = new Map();
readFileSync(freqFile, 'utf8').split('\n').forEach((l, i) => {
  const w = l.split(' ')[0];
  if (/^[a-z]+$/.test(w)) freq.set(w, i + 1);
});

const BLOCK = new RegExp('^(' + [
  'fuck\\w*', 'shit\\w*', 'cunt\\w*', 'bitch\\w*', 'whore\\w*', 'slut\\w*', 'nigg\\w*', 'fag\\w*', 'rap(e|es|ed|ing|ist|ists)', 'cock\\w*', 'dick\\w*', 'puss(y|ies)',
  'penis\\w*', 'vagina\\w*', 'tit(s)?', 'boob\\w*', 'porn\\w*', 'sex\\w*', 'anal', 'anus', 'orgasm\\w*', 'erect\\w*', 'ass(es)?', 'arse\\w*', 'bastard\\w*', 'crap\\w*',
  'piss\\w*', 'spic', 'kike', 'chink\\w*', 'gook\\w*', 'jap(s)?', 'dyke\\w*', 'queer\\w*', 'homo\\w*', 'retard\\w*', 'negro\\w*', 'coon', 'tranny', 'suicid\\w*',
  'molest\\w*', 'incest\\w*', 'pimp\\w*', 'hooker\\w*', 'prostitut\\w*', 'masturbat\\w*', 'semen', 'sperm', 'condom\\w*', 'dildo\\w*', 'horny', 'cum', 'jerk\\w*', 'nazi\\w*',
  'turd\\w*', 'fart\\w*', 'wank\\w*', 'slave\\w*', 'cripple\\w*', 'genital\\w*', 'testic\\w*', 'nipple\\w*', 'breast\\w*', 'rectal', 'rectum', 'screw(ing|ed)?', 'laid', 'hump\\w*',
  'poop\\w*', 'org(y|ies)', 'grop\\w*', 'corpse\\w*', 'paw', ...readFileSync(new URL('../data/blocklist.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')), 'heroin', 'cocaine', 'crotch', 'whoring', 'gipsy', 'gypsy', 'midget\\w*', 'intercourse', 'seduc\\w*', 'lynch\\w*', 'behead\\w*', 'abort\\w*', 'foetus', 'brothel\\w*', 'erotic\\w*',
].join('|') + ')$');
const JUNK = new Set('ain bey kat lam maw nan raj meg tam tod sen sec liv bop cos hap lea lux gob mic mar tad milo ben bob ken tom rob git pap sis pas tux wen din'.split(' ')); // nombres o acepciones rarísimas
const BADCLUE = /offensive|obscen|vulgar|slur|sexual|slang|disparag|copulat|genital|prostitut|ethnic|Negro|excrement|feces|coitus|derogatory|penis|breast|rape|suicide|intercourse|trade name|genus|trademark|unit of money|monetary unit|unit of currency|stupid|contempt|despicable|urine|urinat|defecat|buttocks|Nazi|Jews|Blacks|uterus|Soviet|Yugoslavia/i;

const POS = { 1: 'noun', 2: 'verb', 3: 'adj', 4: 'adv', 5: 'adj' };

// synsets
const syn = {};
for (const pos of ['noun', 'verb', 'adj', 'adv']) {
  syn[pos] = new Map();
  for (const line of readFileSync(join(dictDir, `data.${pos}`), 'utf8').split('\n')) {
    if (!/^\d{8} /.test(line)) continue;
    const bar = line.indexOf(' | ');
    const f = line.slice(0, bar).split(' ');
    const n = parseInt(f[3], 16);
    const words = [];
    for (let i = 0; i < n; i++) words.push(f[4 + i * 2].replace(/\(.*\)$/, ''));
    const at = 4 + n * 2;
    const ptr = [];
    for (let i = 0; i < +f[at]; i++) {
      const p = f.slice(at + 1 + i * 4, at + 5 + i * 4);
      if (p[0] === '!') ptr.push({ off: p[1], src: parseInt(p[3].slice(0, 2), 16), dst: parseInt(p[3].slice(2), 16) });
    }
    syn[pos].set(f[0], { words, ant: ptr, gloss: line.slice(bar + 3).trim() });
  }
}

// sentidos por lema, ordenados por uso real
const senses = new Map();
for (const line of readFileSync(join(dictDir, 'index.sense'), 'utf8').split('\n')) {
  const m = line.match(/^([a-z]+)%(\d):\S+ (\d{8}) (\d+) (\d+)/);
  if (!m || !freq.has(m[1])) continue;
  if (!senses.has(m[1])) senses.set(m[1], []);
  senses.get(m[1]).push({ pos: POS[m[2]], off: m[3], n: +m[4], tags: +m[5] });
}

const stem = (w) => w.replace(/(ication|ations?|ingly|edly|ness|ment|ings?|ies|ied|ers?|est|ed|es|ly|al|ous|ive|ity|ful|less|y|e|s)$/, '');
const leaks = (clue, word) => {
  const st = stem(word).length >= 3 ? stem(word) : word;
  return clue.toLowerCase().split(/[^a-z]+/).some((t) => t && (t === word || (st.length >= 3 && t.startsWith(st)) || (t.length >= 4 && word.startsWith(t) && t.length >= word.length - 3)));
};
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function definition(gloss, word) {
  let g = gloss.split(/; (?=")/)[0].split(';')[0].replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  g = g.replace(/[:,.]$/, '').replace(/`/g, "'");
  if (g.length < 7 || g.length > 78 || /[()"]/.test(g) || BADCLUE.test(gloss) || leaks(g, word)) return null;
  if (g.split(' ').length < 2 || / (but|or|and|of|for|to|with)$/.test(g)) return null;
  g = g.replace(/^(a|an|the|to) /, '');
  return cap(g);
}
const examples = (gloss) => [...gloss.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
function blank(ex, form) {
  const re = new RegExp(`\\b${form}\\b`, 'gi');
  if ((ex.match(re) || []).length !== 1 || ex.length < 14 || ex.length > 62 || ex.split(' ').length < 4) return null;
  const out = ex.replace(re, '___');
  return leaks(out, form) || BADCLUE.test(out) ? null : `"${cap(out)}"`;
}

const lex = {};
function add(word, base, kind, clue) {
  if (!clue || clue.toLowerCase().split(/[^a-z]+/).includes(word) || !LEN(word) || BLOCK.test(word) || BLOCK.test(base)) return;
  const W = word.toUpperCase();
  const e = (lex[W] ??= { b: base, r: freq.get(word) ?? 9999, c: [] });
  if (!e.c.some((c) => c[1] === clue)) e.c.push([kind, clue]);
}

const topSenses = (w, pos) => {
  const all = (senses.get(w) || []).filter((s) => !pos || s.pos === pos);
  const total = all.reduce((a, s) => a + s.tags, 0);
  return all
    .filter((s) => (total ? s.tags / total >= 0.18 : s.n === 1))
    .filter((s) => syn[s.pos].get(s.off)?.words.includes(w)) // descarta nombres propios
    .sort((a, b) => b.tags - a.tags).slice(0, 3);
};
const common = (w, max = 9000) => /^[a-z]+$/.test(w) && freq.has(w) && freq.get(w) <= max && !BLOCK.test(w);

for (const [w, rank] of freq) {
  if (rank > MAX_RANK || !senses.has(w) || JUNK.has(w)) continue;
  const rare = !senses.get(w).some((s) => s.tags > 0);
  for (const s of topSenses(w)) {
    const ss = syn[s.pos].get(s.off);
    const def = definition(ss.gloss, w);
    if (def) add(w, w, 'definition', s.pos === 'verb' ? `To ${def[0].toLowerCase()}${def.slice(1)}` : def);
    const sy = ss.words.filter((x) => x !== w && x.length > 2 && common(x) && !leaks(x, w));
    if (sy.length && !BADCLUE.test(ss.gloss)) add(w, w, 'synonym', sy.length > 1 ? `${cap(sy[0])} or ${sy[1]}` : `Synonym of "${sy[0]}"`);
    const idx = ss.words.indexOf(w) + 1;
    for (const a of ss.ant) {
      if (a.src !== idx) continue;
      const aw = syn[s.pos].get(a.off)?.words[a.dst - 1];
      if (aw && aw.length > 1 && common(aw) && !leaks(aw, w)) add(w, w, 'opposite', `Opposite of "${aw}"`);
    }
    for (const ex of examples(ss.gloss)) if (!BADCLUE.test(ss.gloss)) add(w, w, 'phrase', blank(ex, w));
  }
  if (rare && lex[w.toUpperCase()]) lex[w.toUpperCase()].u = 1; // acepción poco usada
}

// ---- formas verbales ----
const pick = (...c) => c.filter((x) => freq.has(x)).sort((a, b) => freq.get(a) - freq.get(b))[0];
const irregular = new Map(read('irregular-verbs.txt').map((l) => { const [b, p, pp] = l.split(' '); return [b, [p, pp]]; }));
const isForm = (f) => f && freq.has(f) && freq.get(f) <= MAX_RANK_FORM;
for (const [v, list] of senses) {
  const tagsV = list.filter((s) => s.pos === 'verb').reduce((a, s) => a + s.tags, 0);
  const tagsAll = list.reduce((a, s) => a + s.tags, 0);
  if ((freq.get(v) > 7000 || tagsV < 2 || tagsV / tagsAll < 0.25) && !irregular.has(v)) continue;
  if (['be', 'have', 'do', 'go'].includes(v)) continue;
  const last = v.slice(-1);
  const cy = /[^aeiou]y$/.test(v), e = last === 'e';
  const third = cy ? v.slice(0, -1) + 'ies' : /(s|x|z|ch|sh)$/.test(v) ? v + 'es' : v + 's';
  const ing = e && !/(ee|ye|oe)$/.test(v) ? (v.endsWith('ie') ? v.slice(0, -2) + 'ying' : v.slice(0, -1) + 'ing') : pick(v + 'ing', v + last + 'ing');
  const reg = e ? v + 'd' : cy ? v.slice(0, -1) + 'ied' : pick(v + 'ed', v + last + 'ed');
  const glosses = topSenses(v, 'verb').flatMap((s) => examples(syn.verb.get(s.off).gloss));
  const put = (form, clue) => {
    if (!isForm(form)) return;
    add(form, v, 'verb', clue);
    for (const ex of glosses) { const b = blank(ex, form); if (b) add(form, v, 'verb', `${b} (${v})`); }
  };
  if (irregular.has(v)) {
    const [p, pp] = irregular.get(v);
    if (p === pp && p !== v) put(p, `Past tense and participle of "${v}"`);
    else if (p !== v) { put(p, `Past tense of "${v}"`); if (pp !== v) put(pp, `Past participle of "${v}"`); }
    else put(v, `Verb that doesn't change in the past, like "${v === 'cut' ? 'put' : 'cut'}"`);
  } else put(reg, `Past tense of "${v}"`);
  put(ing, `Present participle of "${v}"`);
  if (isForm(third)) put(third, `He, she or it ___ (${v})`);
}

// ---- plurales y comparativos ----
const irrPl = { children: 'child', men: 'man', women: 'woman', feet: 'foot', teeth: 'tooth', mice: 'mouse', geese: 'goose', people: 'person', wolves: 'wolf', knives: 'knife', wives: 'wife', lives: 'life', leaves: 'leaf', halves: 'half', shelves: 'shelf', thieves: 'thief', loaves: 'loaf', oxen: 'ox' };
for (const [p, s] of Object.entries(irrPl)) add(p, s, 'grammar', `Plural of "${s}"`);
for (const [n, list] of senses) {
  if (freq.get(n) > 7000) continue;
  const all = list.reduce((a, s) => a + s.tags, 0), nn = list.filter((s) => s.pos === 'noun').reduce((a, s) => a + s.tags, 0);
  if (nn < 2 || nn / all < 0.6 || Object.values(irrPl).includes(n)) continue;
  const pl = /[^aeiou]y$/.test(n) ? n.slice(0, -1) + 'ies' : /(s|x|z|ch|sh)$/.test(n) ? n + 'es' : n + 's';
  if (!isForm(pl) || freq.get(pl) > 9000 || topSenses(pl).length) continue;
  const top = topSenses(n, 'noun')[0]; if (!top) continue;
  const ss = syn.noun.get(top.off);
  const def = definition(ss.gloss, n);
  if (def && def.length < 60) add(pl, n, 'plural', `${def} (plural)`);
}
for (const [a, list] of senses) {
  if (freq.get(a) > 5000 || !list.some((s) => s.pos === 'adj' && s.tags > 2) || a.length > 7) continue;
  const adjShare = list.filter((s) => s.pos === 'adj').reduce((x, s) => x + s.tags, 0) / list.reduce((x, s) => x + s.tags, 0);
  if (adjShare < 0.5) continue;
  const l = a.slice(-1);
  const mk = (suf) => l === 'e' ? a + suf.slice(1) : /[^aeiou]y$/.test(a) ? a.slice(0, -1) + 'i' + suf : pick(a + suf, a + l + suf);
  const er = mk('er'), est = mk('est');
  if (!isForm(er) || !isForm(est)) continue; // exigir ambas evita falsos como "number"
  add(er, a, 'grammar', `Comparative of "${a}"`);
  add(est, a, 'grammar', `Superlative of "${a}"`);
}
for (const [f, c] of Object.entries({ better: 'Comparative of "good"', best: 'Superlative of "good"', worse: 'Comparative of "bad"', worst: 'Superlative of "bad"', less: 'Comparative of "little"', least: 'Superlative of "little"', more: 'Comparative of "much"', most: 'Superlative of "many"' })) add(f, f, 'grammar', c);

for (const l of read('shorts.txt')) {
  const [w, kind, clue] = l.split('|');
  lex[w] = { b: w.toLowerCase(), r: 500, c: [[kind, clue]] };
}
for (const l of read('culture.txt')) {
  const [w, clue] = l.split('|');
  if (!/^[A-Z]{3,11}$/.test(w) || !clue) throw new Error('Línea inválida: ' + l);
  const e = (lex[w] ??= { b: w.toLowerCase(), r: 3000, c: [] });
  e.k = 1;
  e.c.push(['culture', clue]);
}

const out = Object.keys(lex).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(lex[k])}`);
writeFileSync(join(root, 'data/lexicon.json'), `{\n${out.join(',\n')}\n}\n`);
const kinds = {}, lens = {};
for (const [w, e] of Object.entries(lex)) { lens[w.length] = (lens[w.length] || 0) + 1; for (const [k] of e.c) kinds[k] = (kinds[k] || 0) + 1; }
console.log(out.length, 'palabras', lens, kinds);
