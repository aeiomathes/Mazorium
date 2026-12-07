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
