'use strict';
const { randInt } = require('./rng');

// Each generator carves a spanning tree through a freshly populated maze (cells with
// neighbors but no connections) using the supplied seeded rng. All of them produce
// "perfect" mazes: every cell reachable, exactly one route between any two cells.

/**
 * Classic: the original Mazorium algorithm. Random-walk from the end cell through
 * unconnected cells until the walk reaches a cell that already has a passage, then
 * start a new walk from a random remaining unconnected cell. Dead ends branch from a
 * random earlier cell on the same walk. Few dead ends (~11% of cells), medium-length routes.
 */
function classic(maze, rng) {
  const all = [...maze];
  if (all.length <= 1) return;

  // Pool of cells with no passages yet; swap-remove keeps removal O(1).
  const pool = all.slice();
  const poolIndex = new Map(pool.map((c, i) => [c, i]));
  const removeFromPool = (cell) => {
    const i = poolIndex.get(cell);
    if (i === undefined) return;
    const last = pool.pop();
    if (last !== cell) {
      pool[i] = last;
      poolIndex.set(last, i);
    }
    poolIndex.delete(cell);
  };
  const validNext = (onPath, cell) => cell.unconnectedNeighbors().filter((n) => !onPath.has(n));

  let cell = maze.end;
  while (pool.length > 0) {
    const path = [cell];
    const onPath = new Set(path);

    let extend = true;
    while (extend) {
      let valid = validNext(onPath, cell);

      if (valid.length === 0) {
        // Dead end: retire this cell and branch from a random earlier cell on the path.
        removeFromPool(cell);
        const candidates = path.slice();
        while (valid.length === 0 && candidates.length > 0) {
          cell = candidates.splice(randInt(rng, candidates.length), 1)[0];
          valid = validNext(onPath, cell);
        }
        // Boxed in. In practice this only happens once every cell is carved.
        if (valid.length === 0) break;
      }

      const next = valid[randInt(rng, valid.length)];
      extend = next.isUnconnected();
      cell.connectTo(next);
      removeFromPool(cell);
      cell = next;
      path.push(cell);
      onPath.add(cell);
    }

    if (pool.length > 0) cell = pool[randInt(rng, pool.length)];
  }
}

/**
 * Recursive backtracker (depth-first carve): always extend from the newest cell,
 * backing up only when stuck. Long winding corridors, few dead ends (~10%), the longest solutions (about twice classic).
 */
function backtracker(maze, rng) {
  const cells = [...maze];
  const first = cells[randInt(rng, cells.length)];
  const visited = new Set([first]);
  const stack = [first];
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = cur.neighbors.filter((n) => !visited.has(n));
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = options[randInt(rng, options.length)];
    cur.connectTo(next);
    visited.add(next);
    stack.push(next);
  }
}

/**
 * Randomized Prim: grow outward from one cell, each time taking a random edge from the
 * frontier. Lots of short branches (~32% dead ends) and short solutions; a "bushy" maze.
 */
function prim(maze, rng) {
  const cells = [...maze];
  const first = cells[randInt(rng, cells.length)];
  const visited = new Set([first]);
  const frontier = first.neighbors.map((n) => [first, n]);
  while (frontier.length > 0) {
    const i = randInt(rng, frontier.length);
    const [from, to] = frontier[i];
    frontier[i] = frontier[frontier.length - 1];
    frontier.pop();
    if (visited.has(to)) continue;
    from.connectTo(to);
    visited.add(to);
    for (const n of to.neighbors) if (!visited.has(n)) frontier.push([to, n]);
  }
}

/**
 * Wilson's algorithm: loop-erased random walks. Every possible maze is equally likely
 * (an unbiased uniform spanning tree), so it has no stylistic "texture" of its own (~29% dead ends).
 */
function wilson(maze, rng) {
  const cells = [...maze];
  const inTree = new Set([cells[randInt(rng, cells.length)]]);
  for (const start of cells) {
    if (inTree.has(start)) continue;
    // Random walk until we hit the tree, remembering only the last exit from each cell
    // (which erases loops automatically).
    const exit = new Map();
    let c = start;
    while (!inTree.has(c)) {
      const n = c.neighbors[randInt(rng, c.neighbors.length)];
      exit.set(c, n);
      c = n;
    }
    // Carve the loop-erased path into the tree.
    c = start;
    while (!inTree.has(c)) {
      const n = exit.get(c);
      c.connectTo(n);
      inTree.add(c);
      c = n;
    }
  }
}

const GENERATORS = { classic, backtracker, prim, wilson };

/** Styles for UI selection. */
const STYLES = [
  { id: 'classic', label: 'Classic (original)', blurb: 'Few dead ends, medium routes' },
  { id: 'backtracker', label: 'Winding (backtracker)', blurb: 'Long twisting corridors, longest routes' },
  { id: 'prim', label: 'Bushy (Prim)', blurb: 'Many short dead ends, short routes' },
  { id: 'wilson', label: 'Unbiased (Wilson)', blurb: 'Branchy, no stylistic bias' },
];

const DEFAULT_STYLE = 'classic';
const isStyle = (id) => Object.prototype.hasOwnProperty.call(GENERATORS, id);

module.exports = { GENERATORS, STYLES, DEFAULT_STYLE, isStyle };
