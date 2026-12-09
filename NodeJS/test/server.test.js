'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');
const { Maze } = require('../src/maze');

let server;
let base;

test.before(async () => {
  server = createApp({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'mz-server-')) }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test('GET / renders the welcome page', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /magical Mazorium/);
});

test('GET / embeds a self-playing demo maze', async () => {
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /<iframe[^>]+src="\/maze\?width=10&(amp;)?height=10&(amp;)?style=\w+&(amp;)?seed=\d+&(amp;)?demo=1"/);
});

test('the demo page loads the script, a normal maze page does not', async () => {
  const demo = await (await fetch(base + '/maze?width=10&height=10&seed=5&demo=1')).text();
  assert.ok(demo.includes('/demo.js') && demo.includes('id="demo-caption"') && demo.includes('class="demo"'));
  const normal = await (await fetch(base + '/maze?width=10&height=10&seed=5')).text();
  assert.ok(!normal.includes('/demo.js') && !normal.includes('demo-caption'));
});

test('GET /maze renders a maze with the requested seed and solution info', async () => {
  const res = await fetch(base + '/maze?width=8&height=6&seed=77');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Seed 77/);
  assert.match(html, /DFS solution: \d+ steps/);
  assert.match(html, /BFS solution: \d+ steps/);
  const data = JSON.parse(html.match(/id="maze-data">([^<]*)</)[1]);
  assert.equal(data.width, 8);
  assert.equal(data.height, 6);
  assert.equal(data.seed, 77);
  assert.equal(data.passages.length, 8 * 6 - 1);
});

test('GET /maze caps the UI at 100x100 and tolerates junk input', async () => {
  const res = await fetch(base + '/maze?width=999&height=abc&seed=x');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /name="width" min="1" max="100" value="100"/);
});

test('GET /api/maze returns the maze as JSON, deterministic per seed', async () => {
  const a = await (await fetch(base + '/api/maze?width=5&height=5&seed=3')).json();
  const b = await (await fetch(base + '/api/maze?width=5&height=5&seed=3')).json();
  assert.equal(a.width, 5);
  assert.equal(a.cells.length, 25);
  assert.deepEqual(a, b);
  assert.equal(a.solution[0].x, 1);
  assert.deepEqual(a.solution.at(-1), { x: 5, y: 5 });
});

test('GET /healthz', async () => {
  const res = await fetch(base + '/healthz');
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('style param selects the carving algorithm; unknown falls back; default size is 40x40', async () => {
  const api = await (await fetch(base + '/api/maze?width=6&height=6&seed=2&style=backtracker')).json();
  assert.equal(api.style, 'backtracker');
  const page = await (await fetch(base + '/maze?seed=2&style=prim')).text();
  assert.match(page, /option value="prim" title="[^"]*" selected/);
  const data = JSON.parse(page.match(/id="maze-data">([^<]*)</)[1]);
  assert.equal(data.style, 'prim');
  assert.equal(data.width, 40);
  assert.equal(data.height, 40);
  const bad = await (await fetch(base + '/api/maze?width=3&height=3&seed=2&style=bogus')).json();
  assert.equal(bad.style, 'classic');
});

test('GET /help renders the how-to with every style and the shortcuts', async () => {
  const res = await fetch(base + '/help');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /How to play Mazorium/);
  assert.match(html, /Keyboard shortcuts/);
  for (const label of ['Classic (original)', 'Winding (backtracker)', 'Bushy (Prim)', 'Unbiased (Wilson)']) {
    assert.ok(html.includes(label), label);
  }
});

test('the maze page has the toolbar controls and the help links', async () => {
  const html = await (await fetch(base + '/maze?width=5&height=5&seed=3')).text();
  for (const id of ['new-menu-btn', 'new-menu', 'glide', 'fog', 'droppings', 'pause', 'skin', 'help-menu-btn', 'resume']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.ok(html.includes('href="/help#keys"'));
});

// --- anonymous scores ---------------------------------------------------------------
const post = (body) => fetch(base + '/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
function runFor(width, height, style, seed, extra = {}) {
  const m = new Maze(width, height, seed, style);
  m.generate();
  const optimal = m.findPathBFS().length - 1;
  return { width, height, style, seed, timeMs: 20000, steps: optimal + 4, hints: 0, optimal, ...extra };
}

test('POST /api/scores: first player on a maze, then comparisons by hint count', async () => {
  const r = runFor(8, 8, 'prim', 4242);
  let res = await post(r);
  assert.equal(res.status, 200);
  let body = await res.json();
  assert.equal(body.first, true);
  assert.equal(body.optimal, r.optimal);

  res = await post({ ...r, timeMs: 15000 }); // faster, same hints
  body = await res.json();
  assert.equal(body.first, false);
  assert.equal(body.cohort, 1);
  assert.equal(body.timeBeatPct, 100);

  res = await post({ ...r, hints: 2 }); // different hint count: nobody to compare with
  body = await res.json();
  assert.equal(body.cohort, 0);
  assert.equal(body.total, 2);
});

test('POST /api/scores turns away results that cannot be real', async () => {
  const r = runFor(8, 8, 'prim', 777);
  const bad = [
    { ...r, steps: r.optimal - 1 }, // shorter than the shortest route
    { ...r, timeMs: 50 },
    { ...r, timeMs: r.steps * 5 }, // faster than the animation allows
    { ...r, hints: r.steps + 1 },
    { ...r, seed: 0 },
    { ...r, style: 'nope' },
    { ...r, width: 500 },
    { ...r, steps: 'many' },
    { ...r, width: undefined },
  ];
  for (const b of bad) assert.equal((await post(b)).status, 400, JSON.stringify(b));
  assert.equal((await post('{not json')).status, 400);
  assert.equal((await post('"just a string"')).status, 400);
});

test('looks: pages render, a good look is shared once, a bad one is refused', async () => {
  for (const p of ['/looks', '/looks/new']) assert.equal((await fetch(base + p)).status, 200);
  const look = { paper: '#16261a', wall: '#b4ff8a', trail: '#e6c35c', thread: '#ff5a3c', cursor: '#f4f1e8', accent: '#ffc86b', texture: 'grid', glow: 'neon', weight: 'bold', wobble: 'none', font: 'mono' };
  const send = (b) => fetch(base + '/api/looks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  let res = await send(look);
  assert.equal(res.status, 201);
  const made = await res.json();
  assert.equal((await send(look)).status, 200);
  const list = await (await fetch(base + '/api/looks')).json();
  assert.equal(list.looks.length, 1);
  assert.equal(list.looks[0].id, made.look.id);
  res = await send({ ...look, wall: look.paper });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /Walls/);
  assert.equal((await send({ nope: 1 })).status, 400);
});

test('the look menu offers contributed looks', async () => {
  const html = await (await fetch(base + '/maze?width=8&height=8&seed=3')).text();
  assert.ok(html.includes('/looks-core.js'));
});

test('maze of the day: /daily redirects to today\'s maze, which shows the banner', async () => {
  const { dailyFor, utcDate } = require('../src/daily');
  const d = dailyFor(utcDate());
  const res = await fetch(base + '/daily', { redirect: 'manual' });
  assert.equal(res.status, 302);
  const loc = res.headers.get('location');
  assert.ok(loc.includes(`seed=${d.seed}`) && loc.includes(`daily=${d.date}`) && loc.includes(`style=${d.style}`));
  const page = await (await fetch(base + loc)).text();
  assert.match(page, /Maze of the day/);
  assert.ok(!page.includes('(an earlier day)'));
  const api = await (await fetch(base + '/api/daily')).json();
  assert.equal(api.seed, d.seed);
});

test('maze of the day: an old day is labelled, and a doctored address gets no banner', async () => {
  const { dailyFor } = require('../src/daily');
  const old = dailyFor('2026-01-02');
  const q = (o) => `/maze?width=${o.width}&height=${o.height}&style=${o.style}&seed=${o.seed}&daily=2026-01-02`;
  assert.match(await (await fetch(base + q(old))).text(), /\(an earlier day\)/);
  const fake = await (await fetch(base + q({ ...old, seed: old.seed + 1 }))).text();
  assert.ok(!fake.includes('daily-banner'));
});

test('the landing page and the New maze menu link to the maze of the day', async () => {
  assert.match(await (await fetch(base + '/')).text(), /href="\/daily"/);
  assert.match(await (await fetch(base + '/maze?width=8&height=8&seed=3')).text(), /href="\/daily"/);
});

test('maze of the day: today\'s best times, ranked, with monster runs kept apart', async () => {
  const { dailyFor, utcDate } = require('../src/daily');
  const d = dailyFor(utcDate());
  assert.ok(d.width >= 50 && d.height >= 50);
  const maze = new Maze(d.width, d.height, d.seed, d.style);
  maze.generate();
  const optimal = maze.findPathBFS().length - 1;
  const send = (extra) => fetch(base + '/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ width: d.width, height: d.height, style: d.style, seed: d.seed, steps: optimal + 5, hints: 0, ...extra }) });
  assert.equal((await send({ timeMs: 90000 })).status, 200);
  assert.equal((await send({ timeMs: 60000 })).status, 200);
  assert.equal((await send({ timeMs: 70000, monsters: true })).status, 200);
  let best = await (await fetch(base + '/api/daily/best?mine=75000')).json();
  assert.equal(best.total, 2);
  assert.deepEqual(best.best.map((r) => r.timeMs), [60000, 90000]);
  assert.equal(best.rank, 2);
  best = await (await fetch(base + '/api/daily/best?monsters=1')).json();
  assert.equal(best.total, 1);
  assert.equal(best.rank, null);
  assert.match(await (await fetch(base + '/')).text(), /3 players so far/);
});
