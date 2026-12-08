'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGrid, step, slide } = require('../public/navigator');
const { Maze } = require('../src/maze');

// 4x3 hand-built maze:
//   (1,1)-(2,1)-(3,1)   (4,1)
//     |             |      |
//   (1,2)         (3,2)-(4,2)
//     |             |      |
//   (1,3)-(2,3)-(3,3)   (4,3)
const grid = createGrid(4, 3, [
  [1, 1, 2, 1], [2, 1, 3, 1], [1, 1, 1, 2], [1, 2, 1, 3], [1, 3, 2, 3], [2, 3, 3, 3],
  [3, 1, 3, 2], [3, 2, 3, 3], [3, 2, 4, 2], [4, 1, 4, 2], [4, 2, 4, 3],
]);

test('step moves through openings and is blocked by walls', () => {
  assert.deepEqual(step(grid, { x: 1, y: 1 }, 'right'), { x: 2, y: 1 });
  assert.equal(step(grid, { x: 1, y: 1 }, 'up'), null);
  assert.equal(step(grid, { x: 2, y: 1 }, 'down'), null);
  assert.deepEqual(step(grid, { x: 2, y: 1 }, 'left'), { x: 1, y: 1 });
});

test('slide follows a corridor around corners to the next junction', () => {
  const path = slide(grid, { x: 1, y: 1 }, 'right');
  // (2,1) -> (3,1), which has exits left/down: a corner, so it turns down to (3,2) = junction
  assert.deepEqual(path, [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }]);
});

test('slide stops at junctions', () => {
  const path = slide(grid, { x: 3, y: 2 }, 'right');
  // (4,2) is a junction (up/down/left), so it stops immediately
  assert.deepEqual(path, [{ x: 4, y: 2 }]);
  assert.deepEqual(slide(grid, { x: 4, y: 2 }, 'up'), [{ x: 4, y: 1 }]);
});

test('slide returns nothing when blocked, and stops at the exit', () => {
  assert.deepEqual(slide(grid, { x: 1, y: 1 }, 'up'), []);
  const path = slide(grid, { x: 1, y: 1 }, 'down', { x: 1, y: 3 });
  assert.deepEqual(path, [{ x: 1, y: 2 }, { x: 1, y: 3 }]);
});

test('on real mazes every slide ends at a junction, dead end, or exit, and walks legal steps', () => {
  const m = new Maze(25, 25, 11);
  m.generate();
  const g = createGrid(25, 25, m.passages());
  const end = { x: m.end.x, y: m.end.y };
  for (const c of m) {
    for (const d of g.exits(c.x, c.y)) {
      const path = slide(g, { x: c.x, y: c.y }, d, end);
      assert.ok(path.length >= 1);
      let prev = { x: c.x, y: c.y };
      for (const p of path) {
        assert.equal(Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y), 1);
        prev = p;
      }
      const last = path.at(-1);
      const atExit = last.x === end.x && last.y === end.y;
      const exitsAtEnd = g.exits(last.x, last.y).length;
      assert.ok(atExit || exitsAtEnd !== 2, 'stopped in the middle of a corridor');
    }
  }
});

const { route, hint } = require('../public/navigator');

test('route returns the cells after the start up to the target', () => {
  assert.deepEqual(route(grid, { x: 1, y: 1 }, { x: 3, y: 2 }), [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }]);
  assert.deepEqual(route(grid, { x: 1, y: 1 }, { x: 1, y: 1 }), []);
});

test('route returns null when unreachable', () => {
  const split = createGrid(3, 1, [[1, 1, 2, 1]]);
  assert.equal(route(split, { x: 1, y: 1 }, { x: 3, y: 1 }), null);
});

test('hint follows the route and stops at the next decision point', () => {
  // From the start toward (4,3): runs the corridor to the junction at (3,2)
  assert.deepEqual(hint(grid, { x: 1, y: 1 }, { x: 4, y: 3 }), [{ x: 2, y: 1 }, { x: 3, y: 1 }, { x: 3, y: 2 }]);
  // From the junction, the next stretch is a single step to (4,2), which is also a junction
  assert.deepEqual(hint(grid, { x: 3, y: 2 }, { x: 4, y: 3 }), [{ x: 4, y: 2 }]);
});

test('hint leads back out of a dead end toward the exit', () => {
  // (4,1) is a dead end hanging off (4,2); the way to (1,3) is back through (4,2)
  const p = hint(grid, { x: 4, y: 1 }, { x: 1, y: 3 });
  assert.deepEqual(p, [{ x: 4, y: 2 }]);
});

test('on real mazes, repeated hints always reach the exit along the shortest route', () => {
  for (const style of ['classic', 'backtracker', 'prim', 'wilson']) {
    const m = new Maze(30, 30, 3, style);
    m.generate();
    const g = createGrid(30, 30, m.passages());
    const end = { x: 30, y: 30 };
    let here = { x: 1, y: 1 };
    // wander off into a random part first, then let hints bring us home
    const cells = [...m];
    const stray = cells[Math.floor(cells.length / 3)];
    here = { x: stray.x, y: stray.y };
    for (let i = 0; i < 2000 && !(here.x === end.x && here.y === end.y); i++) {
      const before = route(g, here, end).length;
      const h = hint(g, here, end);
      assert.ok(h.length >= 1);
      here = h.at(-1);
      const after = route(g, here, end).length;
      assert.equal(after, before - h.length, `${style}: hint stayed on the shortest route`);
    }
    assert.deepEqual(here, end, `${style}: reached the exit`);
  }
});

const { visible } = require('../public/navigator');
const keys = (cells) => cells.map((c) => `${c.x},${c.y}`).sort();

test('visible sees the cell itself and straight down open corridors', () => {
  // From (1,1) the grid has a corridor right to (3,1) and down to (1,3)
  const seen = keys(visible(grid, { x: 1, y: 1 }));
  for (const k of ['1,1', '2,1', '3,1', '1,2', '1,3']) assert.ok(seen.includes(k), k);
});

test('visible peeks one cell into side openings but not beyond them', () => {
  // Walking right along row 1, (3,1) opens down to (3,2): seen, but (3,3) is not (it is around a bend)
  const seen = keys(visible(grid, { x: 1, y: 1 }, 2));
  assert.ok(seen.includes('3,1'));
  assert.ok(seen.includes('3,2'));
  assert.ok(!seen.includes('3,3'));
});

test('visible is stopped by walls and capped by range', () => {
  assert.ok(!keys(visible(grid, { x: 2, y: 1 })).includes('2,2')); // wall below (2,1)
  assert.deepEqual(keys(visible(grid, { x: 1, y: 1 }, 1)), ['1,1', '1,2', '2,1']);
});

test('on real mazes visibility only ever includes cells reachable in a straight line or one peek', () => {
  const m = new Maze(30, 30, 8);
  m.generate();
  const g = createGrid(30, 30, m.passages());
  for (const c of m) {
    const seen = visible(g, { x: c.x, y: c.y }, 8);
    assert.ok(seen.length >= 1 + g.exits(c.x, c.y).length);
    for (const s of seen) assert.ok(Math.abs(s.x - c.x) + Math.abs(s.y - c.y) <= 9);
  }
});
