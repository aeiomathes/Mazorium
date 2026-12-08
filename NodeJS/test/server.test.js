'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');

let server;
let base;

test.before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test('GET / renders the welcome page', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /magical Mazorium/);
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
