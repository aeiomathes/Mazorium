'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMonsters, MOVE_MS, GRACE_MS, PER_OPTIMAL_MS, INTERVAL_MS, MAX_MONSTERS } = require('../public/monsters.js');
const { createGrid } = require('../public/navigator.js');
const { Maze } = require('../src/maze');
const { mazeKey } = require('../src/scores');

function setup(seed = 5, w = 12, h = 12) {
  const maze = new Maze(w, h, seed, 'dfs');
  maze.generate();
  const start = { x: 1, y: 1 };
  const grid = createGrid(w, h, maze.passages());
  const route = maze.findPathBFS();
  const optimal = route.length - 1;
  const all = new Set();
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) all.add(x + ',' + y);
  const path = new Set([`1,1`, ...route.map((c) => c.x + ',' + c.y)]);
  return { grid, optimal, all, path, w, h, start, make: () => createMonsters({ width: w, height: h, seed, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal }) };
}
const firstAt = (optimal) => (Math.ceil((GRACE_MS + optimal * PER_OPTIMAL_MS) / MOVE_MS) + 1) * MOVE_MS;

test('nobody arrives early; then one every interval, up to the maximum', () => {
  const { make, optimal, all } = setup();
  const m = make();
  const first = GRACE_MS + optimal * PER_OPTIMAL_MS;
  m.update(first - MOVE_MS * 2, all);
  assert.equal(m.count(), 0);
  m.update(first + MOVE_MS, all);
  assert.equal(m.count(), 1);
  m.update(first + INTERVAL_MS + MOVE_MS, all);
  assert.equal(m.count(), 2);
  m.update(first + INTERVAL_MS * 20, all);
  assert.equal(m.count(), MAX_MONSTERS);
});

test('monsters appear on, and never leave, the trail that has been walked', () => {
  const { make, optimal, path, grid } = setup(9);
  const m = make();
  const player = { x: 1, y: 1 };
  const t0 = firstAt(optimal);
  m.update(t0, path, player);
  assert.equal(m.count(), 1);
  let prev = m.list(t0)[0];
  assert.ok(path.has(Math.round(prev.x) + ',' + Math.round(prev.y)), 'spawned on the trail');
  for (let t = t0 + MOVE_MS; t < t0 + MOVE_MS * 400; t += MOVE_MS) {
    m.update(t, path, player);
    const cur = m.list(t)[0];
    assert.ok(path.has(Math.round(cur.x) + ',' + Math.round(cur.y)), 'still on the trail');
    if (cur.x !== prev.x || cur.y !== prev.y) {
      assert.equal(Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y), 1, 'one cell at a time');
      const dir = cur.x > prev.x ? 'right' : cur.x < prev.x ? 'left' : cur.y > prev.y ? 'down' : 'up';
      assert.ok(grid.canMove(prev.x, prev.y, dir), 'through an open passage');
    }
    prev = cur;
  }
});

test('a monster does not spawn on top of the player when the trail is long enough', () => {
  const { make, optimal, path } = setup(4);
  const cells = [...path];
  const player = (s => { const [x, y] = s.split(',').map(Number); return { x, y }; })(cells[Math.floor(cells.length / 2)]);
  for (let k = 0; k < 5; k++) {
    const m = make();
    m.update(firstAt(optimal) + k * 1000, path, player);
    const p = m.list(0)[0];
    assert.ok(Math.abs(p.x - player.x) + Math.abs(p.y - player.y) >= 4);
  }
});

test('the same trail and clock always give the same monsters', () => {
  const { make, optimal, path } = setup(21);
  const end = firstAt(optimal) + INTERVAL_MS * 2;
  const a = make(), b = make();
  for (let t = 0; t <= end; t += 100) a.update(t, path, { x: 1, y: 1 });
  for (let t = 0; t <= end; t += 4000) b.update(t, path, { x: 1, y: 1 });
  b.update(end, path, { x: 1, y: 1 });
  a.update(end, path, { x: 1, y: 1 });
  assert.deepEqual(a.list(end), b.list(end));
});

test('they erase every wall within two cells, and walking into a cell remembers it again', () => {
  const { make, optimal, path, w, h } = setup(3);
  const m = make();
  const t0 = firstAt(optimal);
  assert.equal(m.update(t0, path, { x: 1, y: 1 }).changed, true);
  const p = m.list(t0 + MOVE_MS - 1)[0]; // almost a full tick on: at its current cell
  const cx = Math.round(p.x), cy = Math.round(p.y);
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = cx + dx, y = cy + dy;
    if (x >= 1 && x <= w && y >= 1 && y <= h) assert.equal(m.isHidden(x, y), true, `(${x},${y}) hidden`);
  }
  assert.equal(m.isHidden(cx + 3, cy), false);
  m.unhide(cx, cy);
  assert.equal(m.isHidden(cx, cy), false);
  m.reset();
  assert.equal(m.count(), 0);
  assert.equal(m.hiddenCount(), 0);
});

test('runs with monsters are scored separately', () => {
  const base = { width: 10, height: 10, style: 'dfs', seed: 4 };
  assert.notEqual(mazeKey(base), mazeKey({ ...base, monsters: true }));
  assert.equal(mazeKey({ ...base, monsters: false }), mazeKey(base));
});

test('a restored cell stays restored until a monster comes by again', () => {
  const { make, optimal, path } = setup(3);
  const m = make();
  const t0 = firstAt(optimal);
  m.update(t0, path, { x: 1, y: 1 });
  const p = m.list(t0 + MOVE_MS - 1)[0];
  const cx = Math.round(p.x), cy = Math.round(p.y);
  m.unhide(cx, cy);
  m.update(t0 + 100, path, { x: 1, y: 1 }); // same tick: the monster has not moved
  assert.equal(m.isHidden(cx, cy), false);
});
