'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMonsters, arrivalOrder, KINDS, MOVE_MS, GRACE_MS, PER_OPTIMAL_MS, INTERVAL_MS, MAX_MONSTERS } = require('../public/monsters.js');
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
  return { grid, optimal, all, w, h, start, make: (lineup) => createMonsters({ width: w, height: h, seed, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal, lineup }) };
}
const firstAt = (optimal) => (Math.ceil((GRACE_MS + optimal * PER_OPTIMAL_MS) / MOVE_MS) + 1) * MOVE_MS;

test('nobody arrives early; then one every interval, up to the maximum', () => {
  const { make, optimal, all } = setup();
  const m = make();
  const first = GRACE_MS + optimal * PER_OPTIMAL_MS;
  m.update(first - MOVE_MS * 2);
  assert.equal(m.count(), 0);
  m.update(first + MOVE_MS);
  assert.equal(m.count(), 1);
  m.update(first + INTERVAL_MS + MOVE_MS);
  assert.equal(m.count(), 2);
  m.update(first + INTERVAL_MS * 20);
  assert.equal(m.count(), MAX_MONSTERS);
});

test('monsters wander the whole maze, one cell at a time, only through open passages', () => {
  const { make, optimal, grid, w, h } = setup(9);
  const m = make([0, 1, 0, 0]); // a chomper keeps to the passages
  const player = { x: 1, y: 1 };
  const t0 = firstAt(optimal);
  m.update(t0, player);
  assert.equal(m.count(), 1);
  let prev = m.list(t0)[0];
  const inside = (p) => p.x >= 1 && p.x <= w && p.y >= 1 && p.y <= h;
  assert.ok(inside(prev), 'spawned inside the maze');
  const seen = new Set();
  for (let t = t0 + MOVE_MS; t < t0 + MOVE_MS * 400; t += MOVE_MS) {
    m.update(t, player);
    const cur = m.list(t)[0];
    assert.ok(inside(cur));
    seen.add(cur.x + ',' + cur.y);
    if (cur.x !== prev.x || cur.y !== prev.y) {
      assert.equal(Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y), 1, 'one cell at a time');
      const dir = cur.x > prev.x ? 'right' : cur.x < prev.x ? 'left' : cur.y > prev.y ? 'down' : 'up';
      assert.ok(grid.canMove(prev.x, prev.y, dir), 'through an open passage');
    }
    prev = cur;
  }
  assert.ok(seen.size > 10, 'it really roams');
});

test('a monster does not spawn on top of the player, and its place depends on the seed', () => {
  const { make, optimal } = setup(4);
  const spots = new Set();
  for (let k = 0; k < 5; k++) {
    const m = make();
    const player = { x: 6, y: 6 };
    m.update(firstAt(optimal) + k * 1000, player);
    const p = m.list(0)[0];
    spots.add(p.x + ',' + p.y);
    assert.ok(Math.abs(p.x - player.x) + Math.abs(p.y - player.y) >= 4);
  }
  assert.ok(spots.size > 1, 'different entry times give different places');
});

test('the same trail and clock always give the same monsters', () => {
  const { make, optimal, path } = setup(21);
  const end = firstAt(optimal) + INTERVAL_MS * 2;
  const a = make(), b = make();
  for (let t = 0; t <= end; t += 100) a.update(t, { x: 1, y: 1 });
  for (let t = 0; t <= end; t += 4000) b.update(t, { x: 1, y: 1 });
  b.update(end, { x: 1, y: 1 });
  a.update(end, { x: 1, y: 1 });
  assert.deepEqual(a.list(end), b.list(end));
});

test('they erase every wall within two cells, and walking into a cell remembers it again', () => {
  const { make, optimal, w, h } = setup(3);
  const m = make();
  const t0 = firstAt(optimal);
  assert.equal(m.update(t0, { x: 1, y: 1 }).changed, true);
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

test('each monster lineup is its own group; one of each is the plain monsters group', () => {
  const base = { width: 10, height: 10, style: 'dfs', seed: 4 };
  assert.equal(mazeKey({ ...base, monsters: '1-1-1-1' }), mazeKey({ ...base, monsters: true }));
  assert.notEqual(mazeKey({ ...base, monsters: '2-0-1-1' }), mazeKey({ ...base, monsters: true }));
  assert.equal(mazeKey({ ...base, monsters: '0-0-0-0' }), mazeKey(base));
  assert.equal(mazeKey({ ...base, monsters: 'junk' }), mazeKey(base));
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
  m.update(t0, { x: 1, y: 1 });
  const p = m.list(t0 + MOVE_MS - 1)[0];
  const cx = Math.round(p.x), cy = Math.round(p.y);
  m.unhide(cx, cy);
  m.update(t0 + 100, { x: 1, y: 1 }); // same tick: the monster has not moved
  assert.equal(m.isHidden(cx, cy), false);
});

test('each arrival is the next kind, and only the cloud erases walls', () => {
  const { optimal, grid, w, h, start } = setup(3);
  const visits = [];
  const m = createMonsters({ width: w, height: h, seed: 3, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal, onVisit: (kind, x, y) => visits.push({ kind, x, y }) });
  const t0 = firstAt(optimal);
  m.update(t0 + INTERVAL_MS * 4, { x: 1, y: 1 });
  assert.deepEqual(m.list(0).map((x) => x.kind), KINDS);
  assert.deepEqual(KINDS.slice(0, 3), ['cloud', 'chomper', 'wizard']);
  assert.ok(visits.some((v) => v.kind === 'wizard'), 'visits are reported');
  const cloudless = createMonsters({ width: w, height: h, seed: 3, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal });
  cloudless.update(t0 + INTERVAL_MS * 4, { x: 1, y: 1 });
  assert.ok(cloudless.hiddenCount() > 0);
});

test('ghosts and clouds drift through walls; the others keep to the passages', () => {
  const { grid, w, h, start, optimal } = setup(6);
  const make = (lineup) => createMonsters({ width: w, height: h, seed: 6, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal, lineup });
  const pauses = (lineup) => {
    const m = make(lineup);
    const t0 = firstAt(optimal);
    m.update(t0, { x: 1, y: 1 });
    let still = 0, prev = m.list(t0 + MOVE_MS - 1)[0];
    for (let i = 1; i < 300; i++) {
      const t = t0 + i * MOVE_MS;
      m.update(t, { x: 1, y: 1 });
      const cur = m.list(t + MOVE_MS - 1)[0];
      if (Math.round(cur.x) === Math.round(prev.x) && Math.round(cur.y) === Math.round(prev.y)) still++;
      prev = cur;
    }
    return still;
  };
  const crossings = (lineup) => {
    const m = make(lineup);
    const t0 = firstAt(optimal);
    m.update(t0, { x: 1, y: 1 });
    let prev = (({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }))(m.list(t0 + MOVE_MS - 1)[0]), through = 0;
    for (let i = 1; i < 300; i++) {
      const t = t0 + i * MOVE_MS;
      m.update(t, { x: 1, y: 1 });
      const raw = m.list(t + MOVE_MS - 1)[0];
      const cur = { x: Math.round(raw.x), y: Math.round(raw.y) };
      assert.ok(cur.x >= 1 && cur.x <= w && cur.y >= 1 && cur.y <= h, 'stays in the maze');
      if (cur.x !== prev.x || cur.y !== prev.y) {
        const dir = cur.x > prev.x ? 'right' : cur.x < prev.x ? 'left' : cur.y > prev.y ? 'down' : 'up';
        if (!grid.canMove(prev.x, prev.y, dir)) through++;
      }
      prev = cur;
    }
    return through;
  };
  assert.ok(crossings([0, 0, 0, 1]) > 0, 'the ghost went through a wall');
  assert.ok(pauses([0, 0, 0, 1]) > 60 && pauses([0, 0, 0, 1]) < 200, 'the ghost lingers some of the time');
  assert.equal(pauses([0, 1, 0, 0]), 0, 'a chomper never stops');
  assert.ok(crossings([1, 0, 0, 0]) > 0 && pauses([1, 0, 0, 0]) < 280, 'a cloud drifts through walls, never frozen');
  assert.equal(crossings([0, 1, 0, 0]), 0, 'a chomper never does');
});

test('the lineup sets who comes, in what order, and how many', () => {
  assert.deepEqual(arrivalOrder([1, 1, 1, 1]), KINDS);
  assert.deepEqual(arrivalOrder([2, 0, 0, 1]), ['cloud', 'ghost', 'cloud']);
  assert.equal(arrivalOrder([5, 5, 5, 5]).length, 20);
  assert.equal(arrivalOrder([9, 0, 0, 0]).length, 5, 'capped at five of a kind');
  const { optimal, grid, w, h, start } = setup(3);
  const m = createMonsters({ width: w, height: h, seed: 3, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal, lineup: [0, 2, 0, 0] });
  m.update(firstAt(optimal) + INTERVAL_MS * 10, { x: 1, y: 1 });
  assert.deepEqual(m.list(0).map((x) => x.kind), ['chomper', 'chomper']);
  m.setLineup([0, 0, 1, 0]);
  assert.equal(m.count(), 0);
  assert.equal(m.total(), 1);
});

test('a ghost speeds up and slows down gradually rather than lurching', () => {
  const { grid, w, h, start, optimal } = setup(8, 30, 30);
  const m = createMonsters({ width: w, height: h, seed: 8, canMove: (x, y, d) => grid.canMove(x, y, d), start, optimal, lineup: [0, 0, 0, 1] });
  const t0 = firstAt(optimal);
  m.update(t0, { x: 1, y: 1 });
  let prev = m.list(t0 + MOVE_MS - 1)[0], lastStep = 0, jumps = 0, moved = 0;
  for (let i = 1; i < 400; i++) {
    const t = t0 + i * MOVE_MS;
    m.update(t, { x: 1, y: 1 });
    const cur = m.list(t + MOVE_MS - 1)[0];
    const step = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const atEdge = cur.x <= 1.01 || cur.x >= w - 0.01 || cur.y <= 1.01 || cur.y >= h - 0.01; // bouncing off the edge shortens a step
    if (i > 2 && !atEdge && Math.abs(step - lastStep) > 0.3) jumps++;
    if (step > 0.1) moved++;
    lastStep = step; prev = cur;
  }
  assert.equal(jumps, 0, 'no sudden changes of speed');
  assert.ok(moved > 150 && moved < 380, 'it does drift, and does linger');
});
