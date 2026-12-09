'use strict';
// Wandering monsters. The longer a run takes, the more of them appear. Each turns up on a
// random cell (from the maze seed and the moment it arrives) and wanders the passages, and
// wherever it passes it makes the player forget every wall within a couple of cells (the trail
// and droppings stay). The player has to remember where the openings were.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeMonsters = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const MOVE_MS = 650; // one cell per tick
  const GRACE_MS = 20000; // before the first one, plus a quarter second per move of the shortest route
  const PER_OPTIMAL_MS = 250;
  const INTERVAL_MS = 25000; // between arrivals
  const MAX_PER_KIND = 5;
  const DEFAULT_LINEUP = [1, 1, 1, 1]; // how many of each kind, in KINDS order
  const ERASE_RADIUS = 2; // cells, in every direction, around a monster
  const MIN_SPAWN_DISTANCE = 4; // don't appear right on top of the player
  // Each arrival is the next kind. The cloud makes you forget walls, the chomper eats your flags and droppings,
  // the wizard teleports you if it touches you, the ghost eats your trail (not the droppings);
  // the ghost drifts through walls in spurts and the cloud
  // (fog) drifts through them very slowly and steadily.
  const KINDS = ['cloud', 'chomper', 'wizard', 'ghost'];
  // The order monsters arrive in: one of each kind still to come, round and round.
  function arrivalOrder(lineup) {
    const left = lineup.map((n) => Math.max(0, Math.min(MAX_PER_KIND, n | 0)));
    const out = [];
    while (left.some((n) => n > 0)) left.forEach((n, i) => { if (n > 0) { out.push(KINDS[i]); left[i]--; } });
    return out;
  }
  const CLOUD_PERIOD = 4; // ticks per cell: fog drifts very slowly
  const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  function hash(a, b, c) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function createMonsters({ width, height, seed, canMove, start, optimal, onVisit, lineup }) {
    const key = (x, y) => x + ',' + y;
    const spawnAt = (k) => GRACE_MS + optimal * PER_OPTIMAL_MS + k * INTERVAL_MS;
    let monsters, hidden, lastTick, spawned;
    let order = arrivalOrder(lineup || DEFAULT_LINEUP);

    function reset() { monsters = []; hidden = new Set(); lastTick = 0; spawned = 0; }
    reset();

    // A random cell anywhere in the maze, from the seed and the moment of entry, and not too
    // close to the player.
    function spawnCell(k, now, player) {
      let c = null;
      for (let i = 0; i < 24; i++) {
        const n = Math.floor(hash(seed + i * 31, k, now | 0) * width * height);
        c = { x: (n % width) + 1, y: Math.floor(n / width) + 1 };
        if (!player || Math.abs(c.x - player.x) + Math.abs(c.y - player.y) >= MIN_SPAWN_DISTANCE) break;
      }
      return c;
    }

    // The ghost drifts through walls, but in spurts: it picks a direction, floats that way for a few
    // cells, then hangs motionless for a few ticks before choosing again.
    function driftMove(m, tick) {
      m.px = m.x; m.py = m.y;
      if (m.rest > 0) { m.rest--; return; }
      const inside = (x, y) => x >= 1 && x <= width && y >= 1 && y <= height;
      if (!(m.run > 0)) {
        const dirs = Object.keys(VEC).filter((d) => inside(m.x + VEC[d][0], m.y + VEC[d][1]));
        m.gdir = dirs[Math.floor(hash(seed, m.id * 7919 + tick, 31) * dirs.length)];
        m.run = 1 + Math.floor(hash(seed, m.id * 7919 + tick, 32) * 3); // 1-3 cells
      }
      const nx = m.x + VEC[m.gdir][0], ny = m.y + VEC[m.gdir][1];
      if (!inside(nx, ny)) m.run = 0;
      else { m.x = nx; m.y = ny; m.dir = m.gdir; m.run--; }
      if (!(m.run > 0)) m.rest = 3 + Math.floor(hash(seed, m.id * 7919 + tick, 33) * 6); // pause 3-8 ticks, so it mostly hangs still
    }

    // Fog: one cell every few ticks, through walls, mostly carrying on the way it was going.
    function cloudMove(m, tick) {
      const inside = (x, y) => x >= 1 && x <= width && y >= 1 && y <= height;
      const dirs = Object.keys(VEC).filter((d) => inside(m.x + VEC[d][0], m.y + VEC[d][1]));
      const keep = m.gdir && dirs.includes(m.gdir) && hash(seed, m.id * 7919 + tick, 41) < 0.7;
      const d = keep ? m.gdir : dirs[Math.floor(hash(seed, m.id * 7919 + tick, 42) * dirs.length)];
      m.px = m.x; m.py = m.y; m.x += VEC[d][0]; m.y += VEC[d][1]; m.dir = d; m.gdir = d;
    }

    function move(m, tick) {
      if (m.kind === 'ghost') return driftMove(m, tick);
      const options = Object.keys(VEC).filter((d) => canMove(m.x, m.y, d));
      if (!options.length) return;
      const next = options.map((d) => ({ d, x: m.x + VEC[d][0], y: m.y + VEC[d][1] }));
      const forward = next.filter((n) => !(n.x === m.px && n.y === m.py)); // don't turn straight back
      const pool = forward.length ? forward : next;
      const pick = pool[Math.floor(hash(seed, m.id * 7919 + tick, 21) * pool.length)];
      m.px = m.x; m.py = m.y; m.x = pick.x; m.y = pick.y; m.dir = pick.d;
    }

    // A monster erases the walls around it each time it arrives somewhere. (Not continuously: a
    // cell the player walks back into is restored and stays restored until a monster comes by again.)
    function hideAround(m) {
      if (m.kind !== 'cloud') return;
      for (let dy = -ERASE_RADIUS; dy <= ERASE_RADIUS; dy++) {
        for (let dx = -ERASE_RADIUS; dx <= ERASE_RADIUS; dx++) {
          const x = m.x + dx, y = m.y + dy;
          if (x >= 1 && x <= width && y >= 1 && y <= height) hidden.add(key(x, y));
        }
      }
    }

    // Advance to `elapsedMs` of running time. Returns { arrived, changed }.
    function update(elapsedMs, player) {
      const tick = Math.floor(elapsedMs / MOVE_MS);
      const before = hidden.size;
      let changed = false;
      let arrived = 0;
      const kinds = [];
      for (let t = lastTick + 1; t <= Math.min(tick, lastTick + 2000); t++) {
        const now = t * MOVE_MS;
        for (const m of monsters) {
          m.since = (m.since || 0) + 1;
          if (m.kind !== 'cloud') move(m, t);
          else if (m.since >= CLOUD_PERIOD) { cloudMove(m, t); m.since = 0; }
          hideAround(m); if (onVisit) onVisit(m.kind, m.x, m.y); }
        while (spawned < order.length && spawnAt(spawned) <= now) {
          const c = spawnCell(spawned, now, player);
          monsters.push({ id: spawned + 1, kind: order[spawned], since: 0, x: c.x, y: c.y, px: c.x, py: c.y, dir: 'right' });
          hideAround(monsters[monsters.length - 1]);
          if (onVisit) onVisit(monsters[monsters.length - 1].kind, c.x, c.y);
          kinds.push(order[spawned]);
          spawned++; arrived++;
        }
        lastTick = t;
      }
      if (tick > lastTick) lastTick = tick;
      changed = hidden.size !== before;
      return { arrived, changed, kinds };
    }

    // Where each monster is at `elapsedMs`, between its last cell and the one it is moving to.
    function list(elapsedMs) {
      const f0 = Math.max(0, Math.min(1, (elapsedMs - lastTick * MOVE_MS) / MOVE_MS));
      return monsters.map((m) => {
        const f = m.kind === 'cloud' ? Math.min(1, ((m.since || 0) + f0) / CLOUD_PERIOD) : f0;
        return { id: m.id, kind: m.kind, x: m.px + (m.x - m.px) * f, y: m.py + (m.y - m.py) * f, dir: m.dir };
      });
    }

    return {
      update, list, reset,
      count: () => monsters.length,
      isHidden: (x, y) => hidden.has(key(x, y)),
      hiddenCount: () => hidden.size,
      unhide: (x, y) => hidden.delete(key(x, y)),
      nextArrivalMs: () => (spawned < order.length ? spawnAt(spawned) : null),
      setLineup: (l) => { order = arrivalOrder(l); reset(); },
      total: () => order.length,
    };
  }

  return { createMonsters, arrivalOrder, KINDS, DEFAULT_LINEUP, MAX_PER_KIND, MOVE_MS, GRACE_MS, PER_OPTIMAL_MS, INTERVAL_MS, MAX_MONSTERS: 4 };
});
