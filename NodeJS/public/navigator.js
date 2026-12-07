'use strict';
// Movement rules for a maze, independent of any drawing. Works in the browser
// (window.MazeNav) and in Node (require) so it can be unit tested.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeNav = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
  const DIR_NAMES = Object.keys(DIRS);

  /** Build a grid from [x1, y1, x2, y2] passage pairs (1-based coordinates). */
  function createGrid(width, height, passages) {
    const open = new Set();
    const key = (x, y, d) => `${x},${y},${d}`;
    for (const [x1, y1, x2, y2] of passages) {
      const d = x2 > x1 ? 'right' : x2 < x1 ? 'left' : y2 > y1 ? 'down' : 'up';
      open.add(key(x1, y1, d));
      open.add(key(x2, y2, OPPOSITE[d]));
    }
    return {
      width,
      height,
      canMove: (x, y, d) => open.has(key(x, y, d)),
      exits: (x, y) => DIR_NAMES.filter((d) => open.has(key(x, y, d))),
    };
  }

  /** One step in a direction, or null if a wall is in the way. */
  function step(grid, pos, dir) {
    if (!grid.canMove(pos.x, pos.y, dir)) return null;
    const [dx, dy] = DIRS[dir];
    return { x: pos.x + dx, y: pos.y + dy };
  }

  /**
   * Slide in a direction until something interesting: follows corridors around
   * corners, and stops at a junction, a dead end, or `stopAt` (the exit).
   * Returns the cells visited in order (empty if the first step is blocked).
   */
  function slide(grid, pos, dir, stopAt) {
    const path = [];
    let cur = pos;
    let d = dir;
    for (let guard = grid.width * grid.height; guard > 0; guard--) {
      const next = step(grid, cur, d);
      if (!next) break;
      path.push(next);
      cur = next;
      if (stopAt && cur.x === stopAt.x && cur.y === stopAt.y) break;
      const forward = grid.exits(cur.x, cur.y).filter((e) => e !== OPPOSITE[d]);
      if (forward.length !== 1) break; // 0 = dead end, 2+ = junction
      d = forward[0];
    }
    return path;
  }

  return { DIRS, OPPOSITE, createGrid, step, slide };
});
