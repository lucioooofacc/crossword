// Motor: genera el patrón de casillas negras y lo rellena con búsqueda por restricciones.
export const N = 11;

export function rng(seed) { // mulberry32 sembrado con la fecha
  let a = 2166136261; for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function slotsOf(black) {
  const out = [];
  for (const dir of ['across', 'down']) for (let i = 0; i < N; i++) for (let j = 0; j < N;) {
    const at = (k) => (dir === 'across' ? i * N + k : k * N + i);
    if (black[at(j)]) { j++; continue; }
    const cells = []; while (j < N && !black[at(j)]) cells.push(at(j++));
    out.push({ dir, cells });
  }
  return out;
}

export function pattern(r) {
  for (;;) {
    const black = Array(N * N).fill(false);
    let count = 0; const goal = 24 + 2 * Math.floor(r() * 3);
    for (const c of shuffle([...Array(N * N).keys()], r)) {
      if (count >= goal) break;
      const m = N * N - 1 - c; if (black[c]) continue;
      black[c] = black[m] = true;
      const ok = slotsOf(black).every((s) => s.cells.length >= 3);
      if (!ok) black[c] = black[m] = false; else count += c === m ? 1 : 2;
    }
    const slots = slotsOf(black);
    if (count < 22 || slots.some((s) => s.cells.length > 9) || slots.filter((s) => s.cells.length >= 8).length > 6) continue;
    const start = black.indexOf(false), seen = new Set([start]), q = [start];
    while (q.length) { const c = q.pop(); for (const d of [c % N ? c - 1 : -1, c % N < N - 1 ? c + 1 : -1, c - N, c + N]) if (d >= 0 && d < N * N && !black[d] && !seen.has(d)) { seen.add(d); q.push(d); } }
    if (seen.size === N * N - count) return { black, slots };
  }
}

/** words: [{ w, base, s }] — s es el puntaje; `themed` son las que se intentan ubicar primero. */
export function makeFiller(words) {
  const byLen = {};
  for (const x of words) (byLen[x.w.length] ??= []).push(x);
  const idx = {};
  for (const [L, list] of Object.entries(byLen)) {
    list.sort((a, b) => b.s - a.s);
    const size = Math.ceil(list.length / 32);
    const m = Array.from({ length: +L }, () => Array.from({ length: 26 }, () => new Uint32Array(size)));
    list.forEach((x, i) => { for (let p = 0; p < x.w.length; p++) m[p][x.w.charCodeAt(p) - 65][i >> 5] |= 1 << (i & 31); });
    idx[L] = { list, size, m, pos: new Map(list.map((x, i) => [x, i])) };
  }
  const popcount = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
  const size = (d) => { let n = 0; for (let k = 0; k < d.length; k++) n += popcount(d[k]); return n; };
  const items = (d, list) => { const out = []; for (let k = 0; k < d.length; k++) { let v = d[k]; while (v) { out.push(list[(k << 5) + 31 - Math.clz32(v & -v)]); v &= v - 1; } } return out; };

  // letras posibles en la posición p según las palabras que quedan en d
  const letters = (d, table) => { let mask = 0; for (let l = 0; l < 26; l++) { const b = table[l]; for (let k = 0; k < d.length; k++) if (d[k] & b[k]) { mask |= 1 << l; break; } } return mask; };

  return function fill({ slots }, themed, r, maxNodes = 150) {
    if (slots.some((s) => !idx[s.cells.length])) return null;
    const at = Array.from({ length: N * N }, () => []);
    slots.forEach((s, i) => { s.i = i; s.cells.forEach((c, p) => at[c].push([i, p])); });
    const I = slots.map((s) => idx[s.cells.length]);
    const put = Array(slots.length).fill(null), used = new Set();
    let dom = I.map((x) => { const d = new Uint32Array(x.size).fill(0xffffffff); const rest = x.list.length & 31; if (rest) d[x.size - 1] = (1 << rest) - 1; return d; });

    // consistencia de arcos: devuelve los dominios recortados o null si algún casillero queda sin opciones
    const propagate = (start, queue) => {
      const d = start.slice(), q = new Set(queue);
      while (q.size) {
        const i = q.values().next().value; q.delete(i);
        for (let p = 0; p < slots[i].cells.length; p++) {
          const cross = at[slots[i].cells[p]].find(([j]) => j !== i); if (!cross) continue;
          const [j, pj] = cross, mask = letters(d[i], I[i].m[p]), t = I[j].m[pj];
          const nd = new Uint32Array(d[j].length); let changed = false, any = 0;
          for (let l = 0; l < 26; l++) if (mask & (1 << l)) for (let k = 0; k < nd.length; k++) nd[k] |= t[l][k];
          for (let k = 0; k < nd.length; k++) { nd[k] &= d[j][k]; if (nd[k] !== d[j][k]) changed = true; any |= nd[k]; }
          if (!any) return null;
          if (changed) { d[j] = nd; q.add(j); }
        }
      }
      return d;
    };
    const free = (x) => !used.has(x.base) && !used.has(x.w);
    const attempt = (i, x) => {
      const only = new Uint32Array(I[i].size), k = I[i].pos.get(x); only[k >> 5] = 1 << (k & 31);
      const d = dom.slice(); d[i] = only; return propagate(d, [i]);
    };
    const mark = (i, x) => { put[i] = x; used.add(x.base); used.add(x.w); };
    const unmark = (i, x) => { put[i] = null; used.delete(x.base); used.delete(x.w); };

    dom = propagate(dom, slots.keys()); if (!dom) return null;
    // primero actualidad (hasta 5) y después cultura general (hasta 5; el resto entra por puntaje)
    themed.forEach((group, g) => { let placed = 0; for (const x of group) {
      if (placed >= 5) break;
      if (!free(x)) continue;
      for (const s of shuffle(slots.filter((s) => !put[s.i] && s.cells.length === x.w.length), r)) {
        const k = I[s.i].pos.get(x); if (!(dom[s.i][k >> 5] & (1 << (k & 31)))) continue;
        const d = attempt(s.i, x);
        // sólo se acepta si los cruces conservan opciones de sobra
        if (d && slots.every((q) => q === s || put[q.i] || size(d[q.i]) >= (g ? 25 : 16))) { dom = d; mark(s.i, x); placed++; break; }
      }
    } });
    let nodes = 0;
    const go = () => {
      if (++nodes > maxNodes) return false;
      let best = -1, n = Infinity;
      for (let i = 0; i < slots.length; i++) if (!put[i]) { const c = size(dom[i]); if (c < n) { n = c; best = i; } }
      if (best < 0) return true;
      const room = (d) => { let t = 0; for (let i = 0; i < d.length; i++) if (!put[i] && i !== best) t += Math.log2(size(d[i])); return t; };
      const cand = items(dom[best], I[best].list).filter(free).map((x) => [x.s + r() * 3, x]).sort((a, b) => b[0] - a[0]).slice(0, 12)
        .map(([v, x]) => { const d = attempt(best, x); return d && [v * 2.5 + room(d), x, d]; }).filter(Boolean).sort((a, b) => b[0] - a[0]).slice(0, 5);
      const keep = dom;
      for (const [, x, d] of cand) {
        dom = d; mark(best, x); if (go()) return true;
        dom = keep; unmark(best, x); if (nodes > maxNodes) return false;
      }
      return false;
    };
    return go() ? slots.map((s) => ({ ...s, x: put[s.i] })) : null;
  };
}
