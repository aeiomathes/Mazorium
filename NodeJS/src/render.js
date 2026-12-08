'use strict';

/**
 * Render a generated maze as monospace text, matching the original Razor view:
 * `|` and `_` are walls, `V` marks the entrance (above the start cell) and the
 * end cell has no floor, which is the exit.
 * Returns an array of lines (no trailing newline characters).
 */
function renderAscii(maze) {
  const { width, height } = maze;
  const lines = [];

  lines.push(' V' + ' _'.repeat(width - 1));

  for (let row = 1; row <= height; row++) {
    let line = '|';
    for (let col = 1; col <= width; col++) {
      const cell = maze.getAt(col, row);

      // Floor: wall unless connected to the cell below; the end cell is the exit.
      const hasFloor = row === height || !maze.getAt(col, row + 1).isConnectedTo(cell);
      line += hasFloor && cell !== maze.end ? '_' : ' ';

      // Right wall unless connected to the cell on the right.
      const hasWall = col === width || !maze.getAt(col + 1, row).isConnectedTo(cell);
      line += hasWall ? '|' : ' ';
    }
    lines.push(line);
  }

  return lines;
}

module.exports = { renderAscii };
