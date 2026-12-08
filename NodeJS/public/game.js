'use strict';
// Run bookkeeping for one maze: timer, steps, hints, result and personal bests.
// No DOM here, so it works in the browser (window.MazeGame) and under node:test.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeGame = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // `optimal` is the length of the shortest route, in steps.
  function createGame(optimal) {
    return { optimal, steps: 0, hints: 0, startedAt: null, finishedAt: null, pausedAt: null, pausedMs: 0 };
  }

  // The clock starts on the first move, not when the page loads.
  function move(game, count, now) {
    if (game.finishedAt !== null) return;
    if (game.startedAt === null) game.startedAt = now;
    game.steps += count;
  }

  function useHint(game, now) {
    if (game.finishedAt !== null) return;
    if (game.startedAt === null) game.startedAt = now;
    game.hints += 1;
  }

  function finish(game, now) {
    if (game.finishedAt === null) game.finishedAt = now;
  }

  // Pausing freezes the clock. Time spent paused is subtracted from the total.
  function pause(game, now) {
    if (game.finishedAt !== null || game.pausedAt !== null) return;
    game.pausedAt = now;
  }

  function resume(game, now) {
    if (game.pausedAt === null) return;
    if (game.startedAt !== null) game.pausedMs += Math.max(0, now - game.pausedAt);
    game.pausedAt = null;
  }

  const isPaused = (game) => game.pausedAt !== null;

  function elapsed(game, now) {
    if (game.startedAt === null) return 0;
    const end = game.finishedAt !== null ? game.finishedAt : (game.pausedAt !== null ? game.pausedAt : now);
    return Math.max(0, end - game.startedAt - game.pausedMs);
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 100) / 10; // tenths, truncated
    const m = Math.floor(total / 60);
    const s = (total - m * 60).toFixed(1).padStart(4, '0');
    return `${m}:${s}`;
  }

  // Shortest route divided by steps actually taken, as a whole percentage (100 = no wasted moves).
  function efficiency(game) {
    if (!game.steps) return 0;
    return Math.min(100, Math.round((game.optimal / game.steps) * 100));
  }

  const bestKey = (data) => `mazorium.best.${data.width}x${data.height}.${data.style}.${data.seed}`;

  // Keep the fastest time and the fewest steps separately. Returns what was beaten, if anything.
  function recordBest(storage, key, game) {
    const result = { time: elapsed(game, 0), steps: game.steps };
    let prev = null;
    try { prev = JSON.parse(storage.getItem(key)); } catch (e) { prev = null; }
    const best = {
      time: prev && prev.time <= result.time ? prev.time : result.time,
      steps: prev && prev.steps <= result.steps ? prev.steps : result.steps,
    };
    const beat = {
      time: !!prev && result.time < prev.time,
      steps: !!prev && result.steps < prev.steps,
      first: !prev,
    };
    try { storage.setItem(key, JSON.stringify(best)); } catch (e) { /* storage full or blocked */ }
    return { best, beat };
  }

  const plural = (n, one, many) => (n === 1 ? one : many);

  // Plain-English lines for the results card, from the server's comparison (see src/scores.js).
  function describeComparison(cmp, efficiencyPct) {
    if (!cmp) return [];
    if (cmp.first) return ['First time this maze has been played. You set the bar!'];
    const hints = `${cmp.hints} ${plural(cmp.hints, 'hint', 'hints')}`;
    if (!cmp.cohort) {
      return [`No one else has played this maze with ${hints} yet.`];
    }
    const others = `${cmp.cohort} other ${plural(cmp.cohort, 'player', 'players')}`;
    const lines = [`Faster than ${cmp.timeBeatPct}% of the ${others} who used ${hints}.`];
    let steps = `Fewer steps than ${cmp.stepsBeatPct}%`;
    if (cmp.stepsTiedPct) steps += `, tied with ${cmp.stepsTiedPct}%`;
    lines.push(steps + '.');
    lines.push(`Efficiency ${efficiencyPct}% against an average of ${cmp.avgEfficiency}%.`);
    return lines;
  }

  return { createGame, move, useHint, finish, pause, resume, isPaused, describeComparison, elapsed, formatTime, efficiency, bestKey, recordBest };
});
