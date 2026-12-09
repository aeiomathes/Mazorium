'use strict';
// Anonymous score keeping. A result is just (time, steps, hints) filed under a maze key; no
// name, address or timestamp is kept. Results live in memory and in an append-only JSON-lines
// file, so a crash can never corrupt earlier results and there is no database to run.
const fs = require('node:fs');
const path = require('node:path');

const MAX_MAZES = 20000; // distinct mazes remembered (stops a flood of made-up seeds filling the disk)
const MAX_PER_MAZE = 1000; // results remembered per maze

// Runs with monsters are a different game, so they are compared only with each other.
const mazeKey = ({ width, height, style, seed, monsters }) => `${width}x${height}:${style}:${seed}${monsters ? ':m' : ''}`;

const share = (count, n) => Math.round((count / n) * 100);

/**
 * How a new run compares with earlier results for the same maze, counting only players who
 * used the same number of hints. `previous` is every earlier result of that maze as [ms, steps, hints].
 */
function compare(previous, mine, optimal) {
  const cohort = previous.filter((r) => r[2] === mine.hints);
  const n = cohort.length;
  const out = { first: previous.length === 0, total: previous.length, cohort: n, hints: mine.hints, optimal };
  if (!n) return out;
  let slower = 0, sameTime = 0, moreSteps = 0, sameSteps = 0, eff = 0;
  for (const [t, s] of cohort) {
    if (t > mine.timeMs) slower++;
    else if (t === mine.timeMs) sameTime++;
    if (s > mine.steps) moreSteps++;
    else if (s === mine.steps) sameSteps++;
    eff += Math.min(1, optimal / s);
  }
  out.timeBeatPct = share(slower + sameTime / 2, n); // a tie counts as half a win
  out.stepsBeatPct = share(moreSteps, n);
  out.stepsTiedPct = share(sameSteps, n);
  out.avgEfficiency = Math.round((eff / n) * 100);
  return out;
}

function createScoreStore({ dir } = {}) {
  const mazes = new Map(); // key -> array of [ms, steps, hints]
  const file = dir ? path.join(dir, 'scores.jsonl') : null;
  let writing = Promise.resolve();

  function remember(key, rec) {
    let list = mazes.get(key);
    if (!list) {
      if (mazes.size >= MAX_MAZES) return false;
      list = [];
      mazes.set(key, list);
    }
    if (list.length >= MAX_PER_MAZE) return false;
    list.push(rec);
    return true;
  }

  if (file) {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) {
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try {
          const [key, ms, steps, hints] = JSON.parse(line);
          if (typeof key === 'string' && [ms, steps, hints].every(Number.isInteger)) remember(key, [ms, steps, hints]);
        } catch (e) { /* skip a damaged line, keep the rest */ }
      }
    }
  }

  return {
    // Compare a run with earlier ones, then add it. Resolves once it is safely on disk.
    async record(key, mine, optimal) {
      const comparison = compare(mazes.get(key) || [], mine, optimal);
      const rec = [mine.timeMs, mine.steps, mine.hints];
      if (remember(key, rec) && file) {
        const line = JSON.stringify([key, ...rec]) + '\n';
        writing = writing.then(() => fs.promises.appendFile(file, line)).catch(() => {});
        await writing;
      }
      return comparison;
    },
    size: () => mazes.size,
    count: (key) => (mazes.get(key) || []).length,
    // The fastest runs on a maze (time, then steps), plus where a given time would rank.
    top(key, n = 10, mineMs = null) {
      const all = (mazes.get(key) || []).slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return {
        total: all.length,
        best: all.slice(0, n).map(([timeMs, steps, hints]) => ({ timeMs, steps, hints })),
        rank: mineMs === null ? null : all.filter((r) => r[0] < mineMs).length + 1,
      };
    },
  };
}

module.exports = { createScoreStore, compare, mazeKey, MAX_MAZES, MAX_PER_MAZE };
