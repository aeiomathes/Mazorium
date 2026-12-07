'use strict';

const MIN_COORD = 1;
const MAX_COORD = 100;

/** Clamp a number into the supported maze coordinate range (1..100). */
function clampCoord(n) {
  return Math.max(Math.min(n, MAX_COORD), MIN_COORD);
}

/**
 * A single cell in the maze grid. Coordinates are 1-based.
 * Neighbors are adjacent grid cells; connections are neighbors with an open passage.
 */
class Cell {
  constructor(x = 0, y = 0) {
    this.x = clampCoord(x);
    this.y = clampCoord(y);
    this.neighbors = [];
    this.connections = [];
  }

  /** Add a neighbor (mutually). Returns the number of neighbors after addition. */
  addNeighbor(cell) {
    this.neighbors.push(cell);
    if (!cell.neighbors.includes(this)) {
      cell.neighbors.push(this);
    }
    return this.neighbors.length;
  }

  /** Open a passage to a cell (mutually). Returns the number of connections after addition. */
  connectTo(cell) {
    this.connections.push(cell);
    if (!cell.connections.includes(this)) {
      cell.connectTo(this);
    }
    return this.connections.length;
  }

  isConnectedTo(cell) {
    return this.connections.includes(cell);
  }

  isUnconnected() {
    return this.connections.length === 0;
  }

  numConnections() {
    return this.connections.length;
  }

  isNeighborTo(cell) {
    return this.neighbors.includes(cell);
  }

  /** Neighbors that this cell has no passage to. */
  unconnectedNeighbors() {
    return this.neighbors.filter((n) => !this.connections.includes(n));
  }

  toJSON() {
    const ref = (c) => ({ x: c.x, y: c.y });
    return {
      x: this.x,
      y: this.y,
      neighbors: this.neighbors.map(ref),
      connections: this.connections.map(ref),
    };
  }
}

module.exports = { Cell, clampCoord, MIN_COORD, MAX_COORD };
