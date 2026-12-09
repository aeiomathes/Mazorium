'use strict';
const express = require('express');
const path = require('path');
const { Maze } = require('./src/maze');
const { renderAscii } = require('./src/render');
const { STYLES, isStyle } = require('./src/generators');
const { createScoreStore, mazeKey, validMonsters } = require('./src/scores');
const { createLookStore } = require('./src/looks');
const { dailyFor, utcDate } = require('./src/daily');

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

// Check a submitted result and work out the maze's shortest route on our side, so made-up
// numbers (fewer steps than possible, impossible times) are turned away.
function parseResult(body) {
  const b = body && typeof body === 'object' ? body : {};
  const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
  const width = int(b.width, 1, MAX_UI_SIZE);
  const height = int(b.height, 1, MAX_UI_SIZE);
  const seed = int(b.seed, 1, Number.MAX_SAFE_INTEGER);
  const steps = int(b.steps, 1, 1000000);
  const hints = int(b.hints, 0, 1000000);
  const timeMs = Number.isFinite(b.timeMs) ? Math.round(b.timeMs) : null;
  if ([width, height, seed, steps, hints].includes(null) || timeMs === null) return null;
  if (typeof b.style !== 'string' || !isStyle(b.style)) return null;
  if (!validMonsters(b.monsters)) return null;
  if (hints > steps || timeMs < 100 || timeMs > 24 * 3600 * 1000) return null;
  const maze = new Maze(width, height, seed, b.style);
  maze.generate();
  const route = maze.findPathBFS();
  if (!route) return null;
  const optimal = route.length - 1; // moves, not cells
  if (steps < optimal || timeMs < steps * 10) return null; // faster than the animation allows
  return { key: mazeKey({ width, height, style: b.style, seed, monsters: b.monsters }), mine: { timeMs, steps, hints }, optimal };
}

// At most `limit` requests per address per minute. In memory only: addresses are never stored.
function rateLimiter(limit) {
  const hits = new Map();
  setInterval(() => hits.clear(), 60 * 1000).unref();
  return (req, res, next) => {
    const n = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, n);
    if (n > limit) return res.status(429).json({ error: 'slow down' });
    next();
  };
}

function createApp({ dataDir = process.env.DATA_DIR || path.join(__dirname, 'data') } = {}) {
  const app = express();
  app.set('trust proxy', 1); // behind Caddy: req.ip is the visitor, used only for rate limiting
  const scores = createScoreStore({ dir: dataDir });
  const looks = createLookStore({ dir: dataDir });
  app.set('views', path.join(__dirname, 'views'));
  app.set('view engine', 'ejs');
  app.use(express.static(path.join(__dirname, 'public')));

  // Landing page: a small random maze that plays itself to show off the options.
  app.get('/', (req, res) => {
    const style = STYLES[Math.floor(Math.random() * STYLES.length)].id;
    const seed = 1 + Math.floor(Math.random() * 2147483646);
    const today = dailyFor(utcDate());
    const played = scores.count(mazeKey(today)) + scores.count(mazeKey({ ...today, monsters: true }));
    res.render('index', {
      daily: { ...today, played, label: STYLES.find((s) => s.id === today.style).label }, demoSrc: `/maze?width=10&height=10&style=${style}&seed=${seed}&demo=1` });
  });

  // Rendered maze page (replaces the MVC Maze/AMaze action)
  // Maze of the day: the same maze for everyone on a given UTC date.
  const dailyQuery = (d) => `width=${d.width}&height=${d.height}&style=${d.style}&seed=${d.seed}&daily=${d.date}`;
  app.get('/daily', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.redirect(302, '/maze?' + dailyQuery(dailyFor(utcDate())));
  });
  app.get('/api/daily', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(dailyFor(utcDate()));
  });
  // Today's fastest runs (anonymous: just time, steps and hints). Runs with monsters are listed apart.
  app.get('/api/daily/best', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const d = dailyFor(utcDate());
    const q = req.query.monsters;
    const monsters = validMonsters(q) && q !== '0' && q !== undefined && q !== '' ? (q === '1' ? true : q) : false;
    const mine = Number.isFinite(Number(req.query.mine)) && req.query.mine !== undefined ? Math.round(Number(req.query.mine)) : null;
    res.json({ date: d.date, monsters, ...scores.top(mazeKey({ ...d, monsters }), 10, mine) });
  });

  app.get('/maze', (req, res) => {
    const maze = buildMaze(req.query, MAX_UI_SIZE);
    // The banner shows only when the address really is a day's maze (not a doctored one).
    let daily = null;
    if (typeof req.query.daily === 'string') {
      const d = dailyFor(req.query.daily);
      if (d.width === maze.width && d.height === maze.height && d.style === maze.style && d.seed === maze.seed) daily = { date: d.date, today: d.date === utcDate() };
    }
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
      demo: req.query.demo === '1',
      daily,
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

  // Anonymous result of a finished maze: store it, answer with how it compares to others.
  app.post('/api/scores', rateLimiter(30), express.json({ limit: '2kb' }), async (req, res) => {
    const result = parseResult(req.body);
    if (!result) return res.status(400).json({ error: 'invalid result' });
    try {
      res.json(await scores.record(result.key, result.mine, result.optimal));
    } catch (e) {
      res.status(500).json({ error: 'could not save' });
    }
  });

  // Shared looks: a viewer, an editor, and a small anonymous list.
  app.get('/looks', (req, res) => res.render('looks', { title: 'Contributed looks' }));
  app.get('/looks/new', (req, res) => res.render('look-editor', { title: 'Make a look' }));
  app.get('/api/looks', (req, res) => res.json({ looks: looks.list() }));
  app.post('/api/looks', rateLimiter(6), express.json({ limit: '1kb' }), async (req, res) => {
    try {
      // { recipe, name }; a bare recipe (older pages) is accepted too and gets a generated name.
      const body = req.body && req.body.recipe ? req.body : { recipe: req.body };
      const out = await looks.add(body.recipe, body.name);
      if (out.problems) return res.status(400).json({ error: out.problems[0], problems: out.problems });
      res.status(out.added ? 201 : 200).json(out);
    } catch (e) {
      res.status(500).json({ error: 'could not save' });
    }
  });

  app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

  // Malformed JSON bodies and the like: a short JSON answer, no stack trace.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: 'bad request' });
  });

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
