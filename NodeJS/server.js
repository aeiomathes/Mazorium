'use strict';
const express = require('express');
const path = require('path');
const { Maze } = require('./src/maze');
const { renderAscii } = require('./src/render');
const { STYLES } = require('./src/generators');

const MAX_UI_SIZE = 100; // the original form capped the UI at 40x40; zoom makes bigger mazes usable

function toInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

/** Build, generate and solve a maze from query-string style params. */
function buildMaze(query, maxSize) {
  const width = Math.min(toInt(query.width, 40), maxSize);
  const height = Math.min(toInt(query.height, 40), maxSize);
  const maze = new Maze(width, height, toInt(query.seed, 0), query.style);
  maze.generate();
  return maze;
}

function createApp() {
  const app = express();
  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/', (req, res) => {
    res.render('index');
  });

  // Rendered maze page (replaces the MVC Maze/AMaze action)
  app.get('/maze', (req, res) => {
    const maze = buildMaze(req.query, MAX_UI_SIZE);
    const dfs = maze.findPathDFS();
    const bfs = maze.findPathBFS();
    // Compact data for the in-page renderer. Escape '<' so it can never close the script tag.
    const mazeJson = JSON.stringify({
      width: maze.width,
      height: maze.height,
      seed: maze.seed,
      style: maze.style,
      start: { x: maze.start.x, y: maze.start.y },
      end: { x: maze.end.x, y: maze.end.y },
      passages: maze.passages(),
    }).replace(/</g, '\\u003c');
    res.render('maze', {
      maze,
      mazeJson,
      styles: STYLES,
      styleLabel: STYLES.find((s) => s.id === maze.style).label,
      lines: renderAscii(maze),
      dfsSteps: dfs ? dfs.length : null,
      bfsSteps: bfs ? bfs.length : null,
    });
  });

  // How-to page: what the options do, keyboard shortcuts, scoring
  app.get('/help', (req, res) => {
    res.render('help', { styles: STYLES });
  });

  // JSON maze description (replaces the Mapi controller); also what a client-side navigator will consume
  app.get('/api/maze', (req, res) => {
    const maze = buildMaze(req.query, 100);
    const bfs = maze.findPathBFS();
    res.json({ ...maze.toJSON(), solution: bfs ? bfs.map((c) => ({ x: c.x, y: c.y })) : null });
  });

  app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Mazorium listening at http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
