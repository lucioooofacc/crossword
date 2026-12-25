import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../scripts/generate.mjs';
import { pattern, rng, N } from '../scripts/engine.mjs';

const blocked = readFileSync(new URL('../data/blocklist.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
const BLOCKED = new RegExp(`^(${blocked.join('|')})$`, 'i');
const read = (f) => JSON.parse(readFileSync(new URL('../public/puzzles/' + f, import.meta.url)));
for (const d of read('index.json')) test('crucigrama ' + d, () => {
  const p = read(d + '.json');
  validate(p);
  const words = p.entries.map((e) => e.answer);
  assert.ok(words.length >= 30);
  for (const e of p.entries) {
    assert.match(e.answer, /^[A-Z]{3,}$/);
    assert.doesNotMatch(e.answer, BLOCKED);
    assert.ok(!e.clue.toUpperCase().split(/[^A-Z]+/).includes(e.answer), `${e.answer} aparece en su pista`);
  }
});
test('los patrones son simétricos y sin palabras de menos de 3 letras', () => {
  const r = rng('test');
  for (let i = 0; i < 40; i++) {
    const { black, slots } = pattern(r);
    assert.ok(slots.every((s) => s.cells.length >= 3));
    assert.ok(black.every((b, c) => b === black[N * N - 1 - c]));
  }
});
