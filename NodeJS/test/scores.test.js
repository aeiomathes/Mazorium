'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createScoreStore, compare, mazeKey, MAX_PER_MAZE } = require('../src/scores');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mz-scores-'));

test('mazeKey ties a result to size, style and seed', () => {
  assert.equal(mazeKey({ width: 10, height: 8, style: 'prim', seed: 5 }), '10x8:prim:5');
});

test('compare: nobody has played this maze', () => {
  const c = compare([], { timeMs: 5000, steps: 20, hints: 0 }, 18);
  assert.equal(c.first, true);
  assert.equal(c.cohort, 0);
});

test('compare only against players with the same number of hints', () => {
  const previous = [[4000, 20, 0], [9000, 40, 0], [3000, 18, 1], [8000, 30, 2]];
  const c = compare(previous, { timeMs: 6000, steps: 25, hints: 0 }, 18);
  assert.equal(c.first, false);
  assert.equal(c.total, 4);
  assert.equal(c.cohort, 2); // the other two used 1 and 2 hints
  assert.equal(c.timeBeatPct, 50); // faster than one of two
  assert.equal(c.stepsBeatPct, 50);
  assert.equal(c.stepsTiedPct, 0);
  assert.equal(c.avgEfficiency, Math.round(((18 / 20 + 18 / 40) / 2) * 100));
});

test('compare: nobody with the same hints yet', () => {
  const c = compare([[4000, 20, 0]], { timeMs: 6000, steps: 25, hints: 3 }, 18);
  assert.equal(c.first, false);
  assert.equal(c.cohort, 0);
  assert.equal(c.timeBeatPct, undefined);
});

test('compare: ties on steps are reported separately, ties on time count half', () => {
  const previous = [[5000, 18, 0], [5000, 18, 0], [7000, 30, 0], [3000, 18, 0]];
  const c = compare(previous, { timeMs: 5000, steps: 18, hints: 0 }, 18);
  assert.equal(c.timeBeatPct, 50); // one slower + two ties as half
  assert.equal(c.stepsBeatPct, 25);
  assert.equal(c.stepsTiedPct, 75);
});

test('results persist across restarts and comparisons see them', async () => {
  const dir = tmp();
  const key = '5x5:prim:9';
  const a = createScoreStore({ dir });
  const first = await a.record(key, { timeMs: 4000, steps: 10, hints: 0 }, 8);
  assert.equal(first.first, true);
  const b = createScoreStore({ dir }); // a fresh process reading the same file
  const second = await b.record(key, { timeMs: 3000, steps: 9, hints: 0 }, 8);
  assert.equal(second.first, false);
  assert.equal(second.cohort, 1);
  assert.equal(second.timeBeatPct, 100);
  assert.equal(b.count(key), 2);
});

test('the file holds only the maze and three numbers', async () => {
  const dir = tmp();
  const s = createScoreStore({ dir });
  await s.record('5x5:prim:9', { timeMs: 4000, steps: 10, hints: 1 }, 8);
  const text = fs.readFileSync(path.join(dir, 'scores.jsonl'), 'utf8');
  assert.deepEqual(JSON.parse(text.trim()), ['5x5:prim:9', 4000, 10, 1]);
});

test('a damaged line in the file is skipped, not fatal', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'scores.jsonl'), '["k",1000,5,0]\nnot json\n["k","x",5,0]\n["k",2000,6,0]\n');
  const s = createScoreStore({ dir });
  assert.equal(s.count('k'), 2);
});

test('a maze remembers at most MAX_PER_MAZE results', async () => {
  const s = createScoreStore({}); // memory only
  for (let i = 0; i < MAX_PER_MAZE + 5; i++) await s.record('k', { timeMs: 1000 + i, steps: 10, hints: 0 }, 8);
  assert.equal(s.count('k'), MAX_PER_MAZE);
});

test('top lists the fastest runs and ranks a time', async () => {
  const store = createScoreStore({});
  for (const ms of [50000, 20000, 30000]) await store.record('k', { timeMs: ms, steps: 10, hints: 0 }, 10);
  const t = store.top('k', 2, 35000);
  assert.deepEqual(t.best.map((r) => r.timeMs), [20000, 30000]);
  assert.equal(t.total, 3);
  assert.equal(t.rank, 3);
  assert.deepEqual(store.top('nope'), { total: 0, best: [], rank: null });
});
