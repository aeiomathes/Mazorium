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

  /**
   * Shortest route between two cells (BFS). Returns the cells after `from` up to and
   * including `to`, [] if they are the same cell, or null if unreachable.
   */
  function route(grid, from, to) {
    if (from.x === to.x && from.y === to.y) return [];
    const key = (c) => c.x + ',' + c.y;
    const parent = new Map([[key(from), null]]);
    const queue = [from];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const d of grid.exits(cur.x, cur.y)) {
        const next = { x: cur.x + DIRS[d][0], y: cur.y + DIRS[d][1] };
        const k = key(next);
        if (parent.has(k)) continue;
        parent.set(k, cur);
        if (next.x === to.x && next.y === to.y) {
          const path = [];
          for (let c = next; key(c) !== key(from); c = parent.get(key(c))) path.push(c);
          return path.reverse();
        }
        queue.push(next);
      }
    }
    return null;
  }

  /**
   * A hint: follow the correct route to `end` from where you stand, stopping at the next
   * decision point (a cell that is not a plain corridor) or at the end itself.
   */
  function hint(grid, from, end) {
    const r = route(grid, from, end);
    if (!r) return [];
    const out = [];
    for (const c of r) {
      out.push(c);
      if (c.x === end.x && c.y === end.y) break;
      if (grid.exits(c.x, c.y).length !== 2) break;
    }
    return out;
  }

  /**
   * Cells visible from `pos`: look down each open corridor in a straight line (up to
   * `range` cells, stopped by walls), also seeing one cell into any side opening along
   * the way, so junctions reveal their exits.
   */
  function visible(grid, pos, range = Infinity) {
    const seen = new Map([[pos.x + ',' + pos.y, { x: pos.x, y: pos.y }]]);
    const add = (c) => seen.set(c.x + ',' + c.y, c);
    for (const dir of DIR_NAMES) {
      let cur = pos;
      for (let i = 0; i < range; i++) {
        const next = step(grid, cur, dir);
        if (!next) break;
        add(next);
        cur = next;
        for (const side of DIR_NAMES) {
          if (side === dir || side === OPPOSITE[dir]) continue;
          const peek = step(grid, cur, side);
          if (peek) add(peek);
        }
      }
    }
    return [...seen.values()];
  }

  return { DIRS, OPPOSITE, createGrid, step, slide, route, hint, visible };
});
