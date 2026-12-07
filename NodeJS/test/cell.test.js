'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Cell } = require('../src/cell');

test('default cell has empty neighbor and connection lists', () => {
  const c = new Cell();
  assert.deepEqual(c.neighbors, []);
  assert.deepEqual(c.connections, []);
  assert.ok(c.isUnconnected());
});

test('neighbors are mutual', () => {
  const a = new Cell(1, 1);
  const b = new Cell(2, 1);
  a.addNeighbor(b);
  assert.ok(a.isNeighborTo(b) && b.isNeighborTo(a));
});

test('connections are mutual', () => {
  const a = new Cell(1, 1);
  const b = new Cell(2, 1);
  a.connectTo(b);
  assert.ok(a.isConnectedTo(b) && b.isConnectedTo(a));
  assert.ok(!a.isUnconnected() && !b.isUnconnected());
});

test('numConnections counts connections', () => {
  const c = new Cell(2, 2);
  [new Cell(2, 1), new Cell(2, 3), new Cell(1, 2), new Cell(3, 2)].forEach((n) => c.connectTo(n));
  assert.equal(c.numConnections(), 4);
});

test('unconnectedNeighbors excludes connected ones', () => {
  const a = new Cell(1, 1);
  const b = new Cell(2, 1);
  const c = new Cell(1, 2);
  a.addNeighbor(b);
  a.addNeighbor(c);
  a.connectTo(b);
  assert.deepEqual(a.unconnectedNeighbors(), [c]);
});

for (const [x, y, ex, ey] of [
  [1, 1, 1, 1], [100, 100, 100, 100], [101, 100, 100, 100], [100, 101, 100, 100],
  [99, 99, 99, 99], [1, 100, 1, 100], [100, 1, 100, 1], [0, 1, 1, 1], [1, 0, 1, 1],
  [-1, 1, 1, 1], [1, -1, 1, 1], [2147483647, 1, 100, 1], [-2147483648, 1, 1, 1],
  [1, 2147483647, 1, 100], [1, -2147483648, 1, 1],
]) {
  test(`cell (${x}, ${y}) is clamped to (${ex}, ${ey})`, () => {
    const c = new Cell(x, y);
    assert.equal(c.x, ex);
    assert.equal(c.y, ey);
  });
}
