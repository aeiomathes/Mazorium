'use strict';
const { Cell, clampCoord } = require('./cell');
const { createRng, randInt, randomSeed } = require('./rng');

/**
 * A rectangular maze. Coordinates are 1-based (column x, row y).
 * Start is top-left (1, 1); end is bottom-right (width, height).
 * Width and height are clamped to 1..100.
 */
class Maze {
  constructor(width = 10, height = 10, seed = 0) {
    this.width = clampCoord(Math.trunc(width) || 0);
    this.height = clampCoord(Math.trunc(height) || 0);
    this.seed = Math.trunc(seed) || 0; // 0 means "pick a random seed on first generate"
    this.matrix = [];
    this.start = new Cell(1, 1);
    this.end = new Cell(this.width, this.height);
  }

  /** Generate (or regenerate) the maze. Returns the total number of cells. */
  generate() {
    this.matrix = [];
    const unconnected = this._populateMatrix();

    this.start = this.getAt(1, 1);
    this.end = this.getAt(this.width, this.height);

    this._generatePaths(unconnected);
    return this.width * this.height;
  }

  _populateMatrix() {
    const all = [];
    for (let row = 1; row <= this.height; row++) {
      const cells = [];
      this.matrix.push(cells);
      for (let col = 1; col <= this.width; col++) {
        const cell = new Cell(col, row);
        if (col > 1) cell.addNeighbor(this.getAt(col - 1, row));
        if (row > 1) cell.addNeighbor(this.getAt(col, row - 1));
        cells.push(cell);
        all.push(cell);
      }
    }
    return all;
  }

  /**
   * Carve passages: starting from the end cell, random-walk through unconnected
   * cells until the walk reaches a cell that already has a passage, then start a
   * new walk from a random remaining unconnected cell. Returns the number of paths.
   */
  _generatePaths(allCells) {
    if (allCells.length === 0) return 0;
    if (this.width * this.height === 1) return 1;

    if (this.seed === 0) this.seed = randomSeed();
    const rng = createRng(this.seed);

    // Pool of cells with no passages yet; swap-remove keeps removal O(1).
    const pool = allCells.slice();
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

    let pathCount = 0;
    let cell = this.end;

    while (pool.length > 0) {
      const path = [cell];
      const onPath = new Set(path);
      pathCount++;

      let extend = true;
      while (extend) {
        let valid = this._validNextCells(onPath, cell);

        if (valid.length === 0) {
          // Dead end: retire this cell and branch from a random earlier cell on the path.
          removeFromPool(cell);
          const candidates = path.slice();
          while (valid.length === 0 && candidates.length > 0) {
            const pick = randInt(rng, candidates.length);
            cell = candidates.splice(pick, 1)[0];
            valid = this._validNextCells(onPath, cell);
          }
          if (valid.length === 0) {
            // Every cell on this path is boxed in; abandon it and start a fresh one.
            break;
          }
        }

        const next = valid[randInt(rng, valid.length)];
        extend = next.isUnconnected();
        cell.connectTo(next);
        removeFromPool(cell);
        cell = next;
        path.push(cell);
        onPath.add(cell);
      }

      if (pool.length > 0) {
        cell = pool[randInt(rng, pool.length)];
      }
    }

    return pathCount;
  }

  /** Neighbors of `cell` that it is not connected to and that are not on the current path. */
  _validNextCells(onPath, cell) {
    return cell.unconnectedNeighbors().filter((n) => !onPath.has(n));
  }

  /** Cell at 1-based (col, row), or null when outside the maze. */
  getAt(col, row) {
    if (this.matrix.length === 0) return null;
    if (row < 1 || row > this.matrix.length) return null;
    if (col < 1 || col > this.matrix[0].length) return null;
    return this.matrix[row - 1][col - 1];
  }

  /** Iterate every cell, row by row. */
  *[Symbol.iterator]() {
    for (const row of this.matrix) yield* row;
  }

  /** Depth-first search. Returns cells from `first` to `last` inclusive, or null. */
  findPathDFS(first = this.start, last = this.end) {
    const parent = new Map([[first, null]]);
    const stack = [first];
    while (stack.length > 0) {
      const cell = stack.pop();
      if (cell === last) return buildPath(parent, last);
      for (const next of cell.connections) {
        if (!parent.has(next)) {
          parent.set(next, cell);
          stack.push(next);
        }
      }
    }
    return null;
  }

  /** Breadth-first search. Returns a shortest path from `first` to `last` inclusive, or null. */
  findPathBFS(first = this.start, last = this.end) {
    const parent = new Map([[first, null]]);
    const queue = [first];
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head];
      if (cell === last) return buildPath(parent, last);
      for (const next of cell.connections) {
        if (!parent.has(next)) {
          parent.set(next, cell);
          queue.push(next);
        }
      }
    }
    return null;
  }

  /** Open passages as [x1, y1, x2, y2] pairs (each listed once), a compact form for clients. */
  passages() {
    const out = [];
    for (const c of this) {
      for (const n of c.connections) {
        if (n.y > c.y || (n.y === c.y && n.x > c.x)) out.push([c.x, c.y, n.x, n.y]);
      }
    }
    return out;
  }

  /** Plain-object representation, safe for JSON.stringify. */
  toJSON() {
    return {
      width: this.width,
      height: this.height,
      seed: this.seed,
      start: { x: this.start.x, y: this.start.y },
      end: { x: this.end.x, y: this.end.y },
      cells: [...this].map((c) => c.toJSON()),
    };
  }
}

function buildPath(parent, last) {
  const path = [];
  for (let c = last; c !== null; c = parent.get(c)) path.push(c);
  return path.reverse();
}

module.exports = { Maze };
