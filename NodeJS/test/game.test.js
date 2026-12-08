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

test('pausing freezes the clock and paused time is not counted', () => {
  const g = G.createGame(10);
  G.move(g, 1, 1000);
  G.pause(g, 3000);
  assert.ok(G.isPaused(g));
  assert.equal(G.elapsed(g, 9000), 2000); // frozen while paused
  G.resume(g, 8000); // five seconds paused
  assert.equal(G.isPaused(g), false);
  assert.equal(G.elapsed(g, 9000), 3000);
  G.finish(g, 10000);
  assert.equal(G.elapsed(g, 99999), 4000);
});

test('pausing before the first move does not eat into the run', () => {
  const g = G.createGame(10);
  G.pause(g, 100);
  G.resume(g, 5000);
  G.move(g, 1, 6000);
  assert.equal(G.elapsed(g, 9000), 3000);
});

test('pause is ignored after the finish and when already paused', () => {
  const g = G.createGame(10);
  G.move(g, 1, 0);
  G.pause(g, 1000);
  G.pause(g, 2000); // a second pause must not move the pause point
  G.resume(g, 3000);
  assert.equal(g.pausedMs, 2000);
  G.finish(g, 4000);
  G.pause(g, 5000);
  assert.equal(G.isPaused(g), false);
});

test('describeComparison covers first play, no matching players, and a full comparison', () => {
  assert.deepEqual(G.describeComparison(null, 80), []);
  assert.match(G.describeComparison({ first: true }, 80)[0], /First time this maze has been played/);
  assert.match(G.describeComparison({ first: false, cohort: 0, hints: 2 }, 80)[0], /No one else.*with 2 hints/);
  const lines = G.describeComparison({ first: false, cohort: 12, hints: 1, timeBeatPct: 75, stepsBeatPct: 40, stepsTiedPct: 20, avgEfficiency: 63 }, 86);
  assert.equal(lines[0], 'Faster than 75% of the 12 other players who used 1 hint.');
  assert.equal(lines[1], 'Fewer steps than 40%, tied with 20%.');
  assert.equal(lines[2], 'Efficiency 86% against an average of 63%.');
  const one = G.describeComparison({ first: false, cohort: 1, hints: 0, timeBeatPct: 100, stepsBeatPct: 0, stepsTiedPct: 0, avgEfficiency: 50 }, 90);
  assert.equal(one[0], 'Faster than 100% of the 1 other player who used 0 hints.');
  assert.equal(one[1], 'Fewer steps than 0%.');
});
