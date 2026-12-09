'use strict';
// Wandering monsters. The longer a run takes, the more of them appear; they roam the maze at
// random and, wherever they pass, make the player forget the walls around cells already
// visited (the trail and droppings stay). The player has to remember where the openings were.
//
// Everything here is a pure function of the maze seed and the running (unpaused) clock, so the
// same maze plays out the same way for everyone: that keeps shared mazes fair.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeMonsters = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const MOVE_MS = 650; // one cell per tick
  const GRACE_MS = 20000; // before the first one, plus a quarter second per move of the shortest route
  const PER_OPTIMAL_MS = 250;
  const INTERVAL_MS = 25000; // between arrivals
  const MAX_MONSTERS = 4;
  const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  function hash(a, b, c) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function createMonsters({ width, height, seed, canMove, start, optimal }) {
    const key = (x, y) => x + ',' + y;
    const spawnAt = (k) => GRACE_MS + optimal * PER_OPTIMAL_MS + k * INTERVAL_MS;
    let monsters, hidden, lastTick, spawned;

    function reset() { monsters = []; hidden = new Set(); lastTick = 0; spawned = 0; }
    reset();

    function spawnCell(k) {
      const far = Math.min(5, Math.floor((width + height) / 4));
      for (let i = 0; i < 40; i++) {
        const x = 1 + Math.floor(hash(seed, k * 97 + i, 11) * width);
        const y = 1 + Math.floor(hash(seed, k * 97 + i, 12) * height);
        if (Math.abs(x - start.x) + Math.abs(y - start.y) >= far) return { x, y };
      }
      return { x: width, y: height };
    }

    function move(m, tick) {
      const options = Object.keys(VEC).filter((d) => canMove(m.x, m.y, d));
      if (!options.length) return;
      const next = options.map((d) => ({ d, x: m.x + VEC[d][0], y: m.y + VEC[d][1] }));
      const forward = next.filter((n) => !(n.x === m.px && n.y === m.py)); // don't turn straight back
      const pool = forward.length ? forward : next;
      const pick = pool[Math.floor(hash(seed, m.id * 7919 + tick, 21) * pool.length)];
      m.px = m.x; m.py = m.y; m.x = pick.x; m.y = pick.y; m.dir = pick.d;
    }

    function hideAround(visited) {
      const before = hidden.size;
      for (const m of monsters) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const k = key(m.x + dx, m.y + dy);
            if (visited.has(k)) hidden.add(k);
          }
        }
      }
      return hidden.size !== before;
    }

    // Advance to `elapsedMs` of running time. Returns { arrived, changed }.
    function update(elapsedMs, visited) {
      const tick = Math.floor(elapsedMs / MOVE_MS);
      let arrived = 0;
      for (let t = lastTick + 1; t <= Math.min(tick, lastTick + 2000); t++) {
        const now = t * MOVE_MS;
        for (const m of monsters) move(m, t);
        while (spawned < MAX_MONSTERS && spawnAt(spawned) <= now) {
          const c = spawnCell(spawned);
          monsters.push({ id: spawned + 1, x: c.x, y: c.y, px: c.x, py: c.y, dir: 'right' });
          spawned++; arrived++;
        }
        lastTick = t;
      }
      if (tick > lastTick) lastTick = tick;
      return { arrived, changed: hideAround(visited) };
    }

    // Where each monster is at `elapsedMs`, between its last cell and the one it is moving to.
    function list(elapsedMs) {
      const f = Math.max(0, Math.min(1, (elapsedMs - lastTick * MOVE_MS) / MOVE_MS));
      return monsters.map((m) => ({ id: m.id, x: m.px + (m.x - m.px) * f, y: m.py + (m.y - m.py) * f, dir: m.dir }));
    }

    return {
      update, list, reset,
      count: () => monsters.length,
      isHidden: (x, y) => hidden.has(key(x, y)),
      hiddenCount: () => hidden.size,
      unhide: (x, y) => hidden.delete(key(x, y)),
      nextArrivalMs: () => (spawned < MAX_MONSTERS ? spawnAt(spawned) : null),
    };
  }

  return { createMonsters, MOVE_MS, GRACE_MS, PER_OPTIMAL_MS, INTERVAL_MS, MAX_MONSTERS };
});
