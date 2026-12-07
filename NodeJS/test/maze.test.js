'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Maze } = require('../src/maze');
const { renderAscii } = require('../src/render');

const MAX = 2147483647;
const MIN = -2147483648;

test('defaults are positive and matrix exists', () => {
  const m = new Maze();
  assert.ok(m.width > 0 && m.height > 0);
  assert.ok(Array.isArray(m.matrix));
});

for (const [w, h, ew, eh] of [
  [10, 10, 10, 10], [1, 10, 1, 10], [100, 10, 100, 10], [99, 10, 99, 10], [10, 1, 10, 1],
  [10, 100, 10, 100], [0, 10, 1, 10], [101, 10, 100, 10], [-1, 10, 1, 10], [MAX, 10, 100, 10],
  [MIN, 10, 1, 10], [10, 0, 10, 1], [10, 101, 10, 100], [10, -1, 10, 1], [10, MAX, 10, 100],
  [10, MIN, 10, 1],
]) {
  test(`new Maze(${w}, ${h}) has size ${ew}x${eh} and generates a matching matrix`, () => {
    const m = new Maze(w, h);
    assert.equal(m.width, ew);
    assert.equal(m.height, eh);
    m.generate();
    assert.equal(m.matrix.length, eh);
    assert.equal(m.matrix[eh - 1].length, ew);
  });
}

test('getAt returns cells inside the maze and null outside', () => {
  const m = new Maze(10, 10);
  m.generate();
  for (const [x, y] of [[1, 1], [10, 10], [5, 5]]) assert.ok(m.getAt(x, y));
  for (const [x, y] of [[0, 1], [1, 0], [11, 1], [1, 11]]) assert.equal(m.getAt(x, y), null);
});

test('start is top-left and end is bottom-right', () => {
  const m = new Maze(7, 5, 1);
  m.generate();
  assert.equal(m.start, m.getAt(1, 1));
  assert.equal(m.end, m.getAt(7, 5));
});

test('1x1 maze generates', () => {
  const m = new Maze(1, 1, 1);
  assert.equal(m.generate(), 1);
  assert.deepEqual(m.findPathBFS().map((c) => [c.x, c.y]), [[1, 1]]);
});

test('every generated maze is a spanning tree: fully connected, no loops', () => {
  for (const [w, h] of [[2, 2], [10, 10], [1, 30], [30, 1], [17, 9], [100, 100]]) {
    for (let seed = 1; seed <= 15; seed++) {
      const m = new Maze(w, h, seed);
      m.generate();
      const cells = [...m];
      const edges = cells.reduce((n, c) => n + c.numConnections(), 0) / 2;
      assert.equal(edges, cells.length - 1, `${w}x${h} seed ${seed}: edge count`);
      const seen = new Set([m.start]);
      const stack = [m.start];
      while (stack.length) {
        for (const n of stack.pop().connections) {
          if (!seen.has(n)) { seen.add(n); stack.push(n); }
        }
      }
      assert.equal(seen.size, cells.length, `${w}x${h} seed ${seed}: reachability`);
    }
  }
});

test('connections only join grid neighbors', () => {
  const m = new Maze(12, 12, 5);
  m.generate();
  for (const c of m) for (const n of c.connections) assert.ok(c.isNeighborTo(n));
});

test('a solution always exists, and DFS and BFS agree on the endpoints', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const m = new Maze(100, 100, seed);
    m.generate();
    const bfs = m.findPathBFS();
    const dfs = m.findPathDFS();
    assert.ok(bfs && dfs);
    assert.equal(bfs[0], m.start);
    assert.equal(bfs.at(-1), m.end);
    assert.equal(dfs[0], m.start);
    assert.equal(dfs.at(-1), m.end);
    // In a perfect maze the only simple path is the shortest one.
    assert.equal(dfs.length, bfs.length);
    for (let i = 1; i < bfs.length; i++) assert.ok(bfs[i - 1].isConnectedTo(bfs[i]));
  }
});

test('same seed gives the same maze; different seeds differ', () => {
  const sig = (m) => JSON.stringify(m.toJSON().cells.map((c) => c.connections));
  const a = new Maze(15, 15, 42); a.generate();
  const b = new Maze(15, 15, 42); b.generate();
  const c = new Maze(15, 15, 43); c.generate();
  assert.equal(sig(a), sig(b));
  assert.notEqual(sig(a), sig(c));
});

test('seed 0 picks a random seed that is kept for regeneration', () => {
  const m = new Maze(10, 10, 0);
  m.generate();
  assert.notEqual(m.seed, 0);
  const seed = m.seed;
  m.generate();
  assert.equal(m.seed, seed);
});

test('toJSON round-trips through JSON.stringify', () => {
  const m = new Maze(5, 4, 9);
  m.generate();
  const parsed = JSON.parse(JSON.stringify(m));
  assert.equal(parsed.width, 5);
  assert.equal(parsed.height, 4);
  assert.equal(parsed.seed, 9);
  assert.equal(parsed.cells.length, 20);
  assert.deepEqual(parsed.start, { x: 1, y: 1 });
  assert.deepEqual(parsed.end, { x: 5, y: 4 });
});

test('ascii render has a line per row plus header, and an open exit', () => {
  const m = new Maze(6, 4, 3);
  m.generate();
  const lines = renderAscii(m);
  assert.equal(lines.length, 5);
  assert.ok(lines[0].startsWith(' V'));
  for (const l of lines.slice(1)) {
    assert.equal(l.length, 1 + 6 * 2);
    assert.ok(l.startsWith('|') && l.endsWith('|'));
  }
  // End cell (bottom-right) has no floor.
  assert.equal(lines.at(-1).at(-2), ' ');
});

test('passages lists each open passage once and matches the connections', () => {
  const m = new Maze(9, 7, 4);
  m.generate();
  const p = m.passages();
  assert.equal(p.length, 9 * 7 - 1);
  for (const [x1, y1, x2, y2] of p) assert.ok(m.getAt(x1, y1).isConnectedTo(m.getAt(x2, y2)));
});

const { STYLES } = require('../src/generators');

function assertSpanningTree(m, label) {
  const cells = [...m];
  const edges = cells.reduce((n, c) => n + c.numConnections(), 0) / 2;
  assert.equal(edges, cells.length - 1, `${label}: edge count`);
  const seen = new Set([m.start]);
  const stack = [m.start];
  while (stack.length) {
    for (const n of stack.pop().connections) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  }
  assert.equal(seen.size, cells.length, `${label}: reachability`);
  for (const c of cells) for (const n of c.connections) assert.ok(c.isNeighborTo(n), `${label}: adjacency`);
}

for (const { id } of STYLES) {
  test(`style ${id}: perfect mazes of many shapes and seeds`, () => {
    for (const [w, h] of [[1, 1], [2, 2], [1, 25], [25, 1], [13, 9], [40, 40], [100, 100]]) {
      for (let seed = 1; seed <= (w * h > 5000 ? 3 : 12); seed++) {
        const m = new Maze(w, h, seed, id);
        m.generate();
        assert.equal(m.style, id);
        assertSpanningTree(m, `${id} ${w}x${h} seed ${seed}`);
        assert.ok(m.findPathBFS());
      }
    }
  });

  test(`style ${id}: same seed reproduces the maze`, () => {
    const sig = (m) => JSON.stringify(m.passages());
    const a = new Maze(20, 20, 99, id); a.generate();
    const b = new Maze(20, 20, 99, id); b.generate();
    assert.equal(sig(a), sig(b));
  });
}

test('styles produce different mazes from the same seed', () => {
  const sigs = new Set(STYLES.map(({ id }) => {
    const m = new Maze(20, 20, 5, id);
    m.generate();
    return JSON.stringify(m.passages());
  }));
  assert.equal(sigs.size, STYLES.length);
});

test('unknown style falls back to classic; default size is 40x40', () => {
  const m = new Maze(undefined, undefined, 1, 'nope');
  assert.equal(m.style, 'classic');
  assert.equal(m.width, 40);
  assert.equal(m.height, 40);
});
