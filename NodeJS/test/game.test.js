'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../public/game');

test('clock starts on the first move and stops on finish', () => {
  const g = G.createGame(10);
  assert.equal(G.elapsed(g, 5000), 0);
  G.move(g, 1, 1000);
  assert.equal(G.elapsed(g, 4000), 3000);
  G.finish(g, 6000);
  assert.equal(G.elapsed(g, 99999), 5000);
  G.move(g, 5, 7000); // ignored after the finish
  assert.equal(g.steps, 1);
});

test('hints count and also start the clock', () => {
  const g = G.createGame(10);
  G.useHint(g, 100);
  G.useHint(g, 200);
  assert.equal(g.hints, 2);
  assert.equal(g.startedAt, 100);
});

test('formatTime', () => {
  assert.equal(G.formatTime(0), '0:00.0');
  assert.equal(G.formatTime(5400), '0:05.4');
  assert.equal(G.formatTime(75300), '1:15.3');
});

test('efficiency is shortest route over steps, capped at 100', () => {
  const g = G.createGame(20);
  assert.equal(G.efficiency(g), 0);
  g.steps = 40;
  assert.equal(G.efficiency(g), 50);
  g.steps = 20;
  assert.equal(G.efficiency(g), 100);
});

test('recordBest keeps the best time and steps separately', () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  const key = G.bestKey({ width: 5, height: 5, style: 'prim', seed: 9 });
  assert.equal(key, 'mazorium.best.5x5.prim.9');

  const run = (ms, steps) => {
    const g = G.createGame(8);
    G.move(g, steps, 0);
    G.finish(g, ms);
    return G.recordBest(storage, key, g);
  };
  let r = run(20000, 30);
  assert.ok(r.beat.first);
  r = run(25000, 20); // slower, fewer steps
  assert.deepEqual(r.beat, { time: false, steps: true, first: false });
  assert.deepEqual(r.best, { time: 20000, steps: 20 });
  r = run(15000, 40); // faster, more steps
  assert.deepEqual(r.beat, { time: true, steps: false, first: false });
  assert.deepEqual(r.best, { time: 15000, steps: 20 });
});

test('recordBest survives corrupt or blocked storage', () => {
  const bad = { getItem: () => '{nope', setItem: () => { throw new Error('quota'); } };
  const g = G.createGame(4);
  G.move(g, 4, 0);
  G.finish(g, 1000);
  assert.deepEqual(G.recordBest(bad, 'k', g).best, { time: 1000, steps: 4 });
});
