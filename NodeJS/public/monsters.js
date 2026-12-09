'use strict';
// Wandering monsters. The longer a run takes, the more of them appear. They turn up on a
// random cell of the trail the player has walked and roam only along that trail, and wherever
// they pass they make the player forget every wall within a couple of cells (the trail and
// droppings stay). The player has to remember where the openings were.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeMonsters = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const MOVE_MS = 650; // one cell per tick
  const GRACE_MS = 20000; // before the first one, plus a quarter second per move of the shortest route
  const PER_OPTIMAL_MS = 250;
  const INTERVAL_MS = 25000; // between arrivals
  const MAX_MONSTERS = 4;
  const ERASE_RADIUS = 2; // cells, in every direction, around a monster
  const MIN_SPAWN_DISTANCE = 4; // don't appear right on top of the player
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

    // A random cell of the walked trail, not too close to the player.
    function spawnCell(k, visited, player) {
      const cells = [...visited].map((s) => { const [x, y] = s.split(',').map(Number); return { x, y }; });
      if (!cells.length) return { x: start.x, y: start.y };
      const far = player ? cells.filter((c) => Math.abs(c.x - player.x) + Math.abs(c.y - player.y) >= MIN_SPAWN_DISTANCE) : cells;
      const pool = far.length ? far : cells;
      return pool[Math.floor(hash(seed, k, 11) * pool.length)];
    }

    function move(m, tick, visited) {
      const options = Object.keys(VEC).filter((d) => canMove(m.x, m.y, d) && visited.has(key(m.x + VEC[d][0], m.y + VEC[d][1])));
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
      for (let dy = -ERASE_RADIUS; dy <= ERASE_RADIUS; dy++) {
        for (let dx = -ERASE_RADIUS; dx <= ERASE_RADIUS; dx++) {
          const x = m.x + dx, y = m.y + dy;
          if (x >= 1 && x <= width && y >= 1 && y <= height) hidden.add(key(x, y));
        }
      }
    }

    // Advance to `elapsedMs` of running time. Returns { arrived, changed }.
    function update(elapsedMs, visited, player) {
      const tick = Math.floor(elapsedMs / MOVE_MS);
      const before = hidden.size;
      let changed = false;
      let arrived = 0;
      for (let t = lastTick + 1; t <= Math.min(tick, lastTick + 2000); t++) {
        const now = t * MOVE_MS;
        for (const m of monsters) { move(m, t, visited); hideAround(m); }
        while (spawned < MAX_MONSTERS && spawnAt(spawned) <= now) {
          const c = spawnCell(spawned, visited, player);
          monsters.push({ id: spawned + 1, x: c.x, y: c.y, px: c.x, py: c.y, dir: 'right' });
          hideAround(monsters[monsters.length - 1]);
          spawned++; arrived++;
        }
        lastTick = t;
      }
      if (tick > lastTick) lastTick = tick;
      changed = hidden.size !== before;
      return { arrived, changed };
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
