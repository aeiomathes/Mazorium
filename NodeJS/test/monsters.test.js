'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMonsters, MOVE_MS, GRACE_MS, PER_OPTIMAL_MS, INTERVAL_MS, MAX_MONSTERS } = require('../public/monsters.js');
const { Maze } = require('../src/maze');
const { mazeKey } = require('../src/scores');

function setup(seed = 5, w = 12, h = 12) {
  const maze = new Maze(w, h, seed, 'dfs');
  maze.generate();
  const j = { start: { x: 1, y: 1 }, passages: maze.passages() };
  // Rebuild canMove from the passages the same way the client does.
  const { createGrid } = require('../public/navigator.js');
  const grid = createGrid(w, h, j.passages);
  const optimal = maze.findPathBFS().length - 1;
  return { grid, optimal, make: () => createMonsters({ width: w, height: h, seed, canMove: (x, y, d) => grid.canMove(x, y, d), start: j.start, optimal }), w, h, start: j.start };
}

test('nobody arrives early; then one every interval, up to the maximum', () => {
  const { make, optimal } = setup();
  const m = make();
  const first = GRACE_MS + optimal * PER_OPTIMAL_MS;
  m.update(first - MOVE_MS * 2, new Set());
  assert.equal(m.count(), 0);
  m.update(first + MOVE_MS, new Set());
  assert.equal(m.count(), 1);
  m.update(first + INTERVAL_MS + MOVE_MS, new Set());
  assert.equal(m.count(), 2);
  m.update(first + INTERVAL_MS * 20, new Set());
  assert.equal(m.count(), MAX_MONSTERS);
});

test('monsters only ever move through open passages, one cell at a time', () => {
  const { make, grid, optimal } = setup(9);
  const m = make();
  // Sample on exact tick boundaries (a fraction of 0 shows the cell the monster just left).
  const t0 = (Math.ceil((GRACE_MS + optimal * PER_OPTIMAL_MS) / MOVE_MS) + 3) * MOVE_MS;
  m.update(t0, new Set());
  let prev = m.list(t0)[0];
  for (let t = t0 + MOVE_MS; t < t0 + MOVE_MS * 300; t += MOVE_MS) {
    m.update(t, new Set());
    const cur = m.list(t)[0];
    assert.equal(Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y), 1, 'moved exactly one cell');
    const dir = cur.x > prev.x ? 'right' : cur.x < prev.x ? 'left' : cur.y > prev.y ? 'down' : 'up';
    assert.ok(grid.canMove(prev.x, prev.y, dir), 'through an open passage');
    prev = cur;
  }
});

test('the same maze and clock always give the same monsters, however the frames fall', () => {
  const { make, optimal } = setup(21);
  const end = GRACE_MS + optimal * PER_OPTIMAL_MS + INTERVAL_MS * 2;
  const a = make(), b = make();
  for (let t = 0; t <= end; t += 100) a.update(t, new Set());
  for (let t = 0; t <= end; t += 4000) b.update(t, new Set());
  b.update(end, new Set());
  a.update(end, new Set());
  assert.deepEqual(a.list(end), b.list(end));
});

test('they make you forget visited cells near them, and walking there remembers again', () => {
  const { make, optimal } = setup(3);
  const m = make();
  const t0 = GRACE_MS + optimal * PER_OPTIMAL_MS + MOVE_MS;
  m.update(t0, new Set());
  const p = m.list(t0)[0];
  const visited = new Set([p.x + ',' + p.y, '0,0']);
  const out = m.update(t0, visited);
  assert.equal(out.changed, true);
  assert.equal(m.isHidden(p.x, p.y), true);
  assert.equal(m.isHidden(99, 99), false);
  m.unhide(p.x, p.y);
  assert.equal(m.isHidden(p.x, p.y), false);
  m.reset();
  assert.equal(m.count(), 0);
});

test('runs with monsters are scored separately', () => {
  const base = { width: 10, height: 10, style: 'dfs', seed: 4 };
  assert.notEqual(mazeKey(base), mazeKey({ ...base, monsters: true }));
  assert.equal(mazeKey({ ...base, monsters: false }), mazeKey(base));
});
