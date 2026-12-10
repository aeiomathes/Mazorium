'use strict';
// Parchment-and-ink maze renderer with a keyboard-driven cursor.
(function () {
  const data = JSON.parse(document.getElementById('maze-data').textContent);
  const canvas = document.getElementById('maze-canvas');
  const statusEl = document.getElementById('status');
  const ctx = canvas.getContext('2d');
  const { createGrid, step, slide, route, hint, visible } = window.MazeNav;

  const { width, height, seed } = data;
  // The landing page runs this page as a scripted demo (see demo.js): it must not read or
  // change the visitor's saved options, and it never records or sends a score.
  const DEMO = /[?&]demo=1(&|$)/.test(location.search);
  const storage = DEMO ? { getItem: () => null, setItem() {} } : window.localStorage;
  const grid = createGrid(width, height, data.passages);
  const end = data.end;

  const G = window.MazeGame;
  const { SKINS, ORDER: SKIN_ORDER, DEFAULT: DEFAULT_SKIN } = window.MazeSkins;
  const STEP_MS = 70;
  const VISION = 8; // how far you can see down a straight corridor, in cells
  const FOG_REMEMBERED = 0.45; // veil over cells seen earlier but not in view now

  // --- state -------------------------------------------------------------
  let game = G.createGame((route(grid, data.start, end) || []).length);
  let won = false;
  const fireworks = window.MazeFireworks.create();
  // Fireworks get their own full-window canvas, so they burst across the whole page, not just the map.
  const fx = document.createElement('canvas');
  fx.className = 'fx';
  document.body.appendChild(fx);
  const fxCtx = fx.getContext('2d');
  function sizeFx() {
    const dpr = window.devicePixelRatio || 1;
    fx.width = Math.round(window.innerWidth * dpr);
    fx.height = Math.round(window.innerHeight * dpr);
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fireworks.resize(window.innerWidth, window.innerHeight);
  }
  const hudEl = document.getElementById('hud');
  const winEl = document.getElementById('win');
  let hudTimer = 0;
  let pauseQueued = false; // asked to pause mid-slide: take effect when the slide ends
  const pauseBtn = document.getElementById('pause');
  const pausedEl = document.getElementById('paused');
  let winTimer = 0;
  let pos = { x: data.start.x, y: data.start.y };
  let trail = [{ ...pos }]; // the "thread" from the start; backtracking unwinds it
  let anim = null;
  let baseCs = 20; // cell size when the whole maze fits the viewport (zoom = 1)
  let cs = 20; // current cell size in CSS pixels (baseCs * zoom)
  let margin = 16;
  let vw = 0, vh = 0; // viewport (canvas) size in CSS pixels
  let paper = null;
  let zoom = 1, zoomTarget = 1, zoomMax = 4;
  let cam = { x: pos.x, y: pos.y }; // camera centre in cell units (smoothly follows the cursor)
  let ox = 0, oy = 0; // world-to-viewport offset for the current frame
  // Fog of war. Vision is always tracked, so switching fog on shows what you would have seen.
  const seenCells = new Uint8Array(width * height);
  const fogTarget = new Float32Array(width * height).fill(1); // veil opacity we are fading toward
  const fogNow = new Float32Array(width * height).fill(1); // veil opacity currently shown
  const fogCanvas = document.createElement('canvas'); // one pixel per cell, scaled up smoothly
  fogCanvas.width = width;
  fogCanvas.height = height;
  const fogCtx = fogCanvas.getContext('2d');
  const fogImage = fogCtx.createImageData(width, height);
  function tintFog() {
    for (let i = 0; i < width * height; i++) { fogImage.data[i * 4] = skin.fog[0]; fogImage.data[i * 4 + 1] = skin.fog[1]; fogImage.data[i * 4 + 2] = skin.fog[2]; }
  }
  let visionKey = '';
  let fogOn = false;
  try { fogOn = storage.getItem('mazorium.fog') === '1'; } catch (e) { /* storage unavailable */ }
  // The option chips are toggle buttons: aria-pressed carries their state (and styles them).
  const syncToggle = (el, on) => { if (el) el.setAttribute('aria-pressed', String(on)); };
  const fogBox = document.getElementById('fog');
  syncToggle(fogBox, fogOn);
  const walked = new Map(); // every edge ever crossed (a→b), so abandoned branches stay drawn
  const visited = new Set([data.start.x + ',' + data.start.y]); // every cell ever reached
  const droppings = new Set(); // "x,y" of cells where droppings were left
  let leaveDroppings = false;
  // Glide: arrows slide to the next junction instead of stepping one cell. Shift inverts it.
  let glideOn = true;
  try { glideOn = storage.getItem('mazorium.glide') !== '0'; } catch (e) { /* storage unavailable */ }
  const glideBox = document.getElementById('glide');
  syncToggle(glideBox, glideOn);
  // Looks the visitor added from the shared list are skins too, with ids like "c:<id>".
  const Looks = window.MazeLooks;
  const mineLooks = new Map();
  if (Looks && !DEMO) for (const m of Looks.mine.get()) mineLooks.set('c:' + m.id, Looks.buildSkin(m.recipe, m.name));
  const getSkin = (id) => SKINS[id] || mineLooks.get(id);
  let skin = SKINS[DEFAULT_SKIN];
  let skinId = DEFAULT_SKIN;
  try { const saved = storage.getItem('mazorium.skin'); if (getSkin(saved)) { skinId = saved; skin = getSkin(saved); } } catch (e) { /* storage unavailable */ }
  const skinSelect = document.getElementById('skin');
  if (skinSelect) {
    for (const id of SKIN_ORDER) skinSelect.add(new Option(SKINS[id].label, id));
    if (mineLooks.size) {
      const grp = document.createElement('optgroup');
      grp.label = 'My looks';
      for (const [id, s] of mineLooks) grp.append(new Option(s.label, id));
      skinSelect.append(grp);
    }
    if (!DEMO) skinSelect.add(new Option('Contributed looks…', '__looks'));
    skinSelect.value = skinId;
  }
  // Monsters: wander in over time and hide walls around cells you have visited.
  const Monsters = window.MazeMonsters;
  const monstersBox = document.getElementById('monsters');
  let monstersOn = false;
  let lineup = loadLineup();
  try { monstersOn = !DEMO && storage.getItem('mazorium.monsters') === '1'; } catch (e) { /* storage unavailable */ }
  // Which monsters, and how many of each, you play with (before your first move).
  function loadLineup() {
    try {
      const s = storage.getItem('mazorium.lineup');
      if (s && /^[0-5](-[0-5]){3}$/.test(s)) return s.split('-').map(Number);
    } catch (e) { /* storage unavailable */ }
    return Monsters.DEFAULT_LINEUP.slice();
  }
  const mon = Monsters.createMonsters({ width, height, seed, canMove: (x, y, d) => grid.canMove(x, y, d), start: data.start, optimal: game.optimal, lineup: loadLineup(),
    onVisit(kind, x, y) {
      if (kind === 'chomper') {
        for (let i = flags.length - 1; i >= 0; i--) if (flags[i].x === x && flags[i].y === y) flags.splice(i, 1);
        droppings.delete(x + ',' + y); // and the breadcrumbs
      } else if (kind === 'ghost') { // eats the thread and the faded trail, but leaves the droppings
        const p = playerCell();
        if (!(p.x === x && p.y === y) && trail.some((c) => c.x === x && c.y === y)) threadEaten.add(x + ',' + y);
        for (const [k, [a, b]] of [...walked]) if ((a.x === x && a.y === y) || (b.x === x && b.y === y)) walked.delete(k);
      }
    },
  });
  let monsterNote = 0;
  const lineupStr = () => lineup.join('-');
  const monstersValue = () => (monstersOn ? lineupStr() : false);
  const monstersRunning = () => monstersOn && !won && !G.isPaused(game) && game.startedAt !== null;
  const playerCell = () => ({ x: Math.round(pos.x), y: Math.round(pos.y) });
  // Flags: the player has FLAG_LIMIT of them to drop on the cell they stand in. Dropping a sixth
  // moves the oldest one. Dropping on a flagged cell picks that flag up.
  const FLAG_LIMIT = 5;
  const FLAG_COLORS = ['#e8222b', '#1f5fe0', '#ffd21a', '#16a34a', '#ff7a00']; // red, blue, yellow, green, orange
  const flags = [];
  const threadEaten = new Set(); // cells of the thread a ghost has eaten (the thread breaks there)
  const runningMs = () => G.elapsed(game, performance.now());
  const droppingsBox = document.getElementById('droppings');
  try { leaveDroppings = storage.getItem('mazorium.droppings') === '1'; } catch (e) { /* storage unavailable */ }
  syncToggle(droppingsBox, leaveDroppings);

  // --- deterministic pseudo-randomness so redraws are stable ---------------
  function hash(a, b, c) {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296; // [0, 1)
  }
  const signed = (a, b, c) => hash(a, b, c) * 2 - 1;

  // --- layout --------------------------------------------------------------
  function layout() {
    let availW = Math.min(window.innerWidth - 48, 960);
    let availH = Math.max(window.innerHeight - 280, 240);
    if (document.body.classList.contains('max')) {
      // Maximized: use everything below the toolbar and above the direction pad.
      const padH = padOn && dpad ? dpad.offsetHeight + 8 : 0;
      const top = canvas.parentElement.getBoundingClientRect().top + window.scrollY;
      availW = window.innerWidth - 12;
      availH = Math.max(window.innerHeight - top - padH - 12, 160);
      availW = Math.max(availW, 160);
    }
    // At zoom 1 the whole maze (plus margin) exactly fills the viewport.
    baseCs = Math.min(availW / (width + 1.8), availH / (height + 1.8), 44);
    vw = Math.round(width * baseCs + baseCs * 0.9 * 2);
    vh = Math.round(height * baseCs + baseCs * 0.9 * 2);
    zoomMax = Math.max(2.5, 64 / baseCs);
    zoomTarget = Math.min(zoomTarget, zoomMax);
    zoom = Math.min(zoom, zoomMax);
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    canvas.style.width = vw + 'px';
    canvas.style.height = vh + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paper = makePaper(vw, vh, dpr);
  }

  // Derive this frame's scale and camera offset. The world is the maze plus margin at the
  // current cell size; the viewport is a window onto it, clamped so we never look past the edge.
  function applyCamera() {
    cs = baseCs * zoom;
    margin = cs * 0.9;
    const worldW = width * cs + margin * 2;
    const worldH = height * cs + margin * 2;
    const cx = margin + (cam.x - 0.5) * cs;
    const cy = margin + (cam.y - 0.5) * cs;
    ox = worldW <= vw ? (worldW - vw) / 2 : Math.max(0, Math.min(cx - vw / 2, worldW - vw));
    oy = worldH <= vh ? (worldH - vh) / 2 : Math.max(0, Math.min(cy - vh / 2, worldH - vh));
  }

  // --- backgrounds ---------------------------------------------------------------
  function makePaper(w, h, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = skin.paper;
    g.fillRect(0, 0, w, h);
    (TEXTURES[skin.texture] || TEXTURES.parchment)(g, w, h);
    return c;
  }

  const TEXTURES = {
    parchment(g, w, h) {

    // Soft mottling: big faint blotches
    for (let i = 0; i < 40; i++) {
      const x = hash(i, 1, 101) * w, y = hash(i, 2, 101) * h, r = (0.1 + hash(i, 3, 101) * 0.25) * Math.max(w, h);
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const tint = hash(i, 4, 101) < 0.5 ? '170,120,50' : '255,240,200';
      grad.addColorStop(0, `rgba(${tint},0.10)`);
      grad.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }

    // Speckles and fibres
    const specks = Math.round((w * h) / 350);
    for (let i = 0; i < specks; i++) {
      g.fillStyle = `rgba(110,75,30,${0.03 + hash(i, 5, 102) * 0.09})`;
      const s = 0.4 + hash(i, 6, 102) * 1.1;
      g.fillRect(hash(i, 7, 102) * w, hash(i, 8, 102) * h, s, s);
    }
    g.lineWidth = 0.5;
    for (let i = 0; i < specks / 25; i++) {
      const x = hash(i, 9, 103) * w, y = hash(i, 10, 103) * h, a = hash(i, 11, 103) * Math.PI * 2, l = 4 + hash(i, 12, 103) * 10;
      g.strokeStyle = `rgba(120,85,40,${0.05 + hash(i, 13, 103) * 0.08})`;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5, y + Math.sin(a + 0.6) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }

    // Aged edges
    const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(120,70,20,0)');
    vg.addColorStop(1, 'rgba(120,70,20,0.45)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
    },

    // Plain-colour patterns for visitor-made looks: they work on any background colour.
    plain() {},
    grid(g, w, h) {
      g.strokeStyle = skin.mark; g.globalAlpha = 0.08; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x < w; x += 28) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
      for (let y = 0; y < h; y += 28) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
      g.stroke(); g.globalAlpha = 1;
    },
    dots(g, w, h) {
      g.fillStyle = skin.mark; g.globalAlpha = 0.07;
      for (let i = 0, n = Math.round((w * h) / 160); i < n; i++) g.fillRect(hash(i, 1, 201) * w, hash(i, 2, 201) * h, 1.5, 1.5);
      g.globalAlpha = 1;
    },
    glow(g, w, h) {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    },

    neon(g, w, h) {
      const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      glow.addColorStop(0, 'rgba(60,20,110,0.35)');
      glow.addColorStop(1, 'rgba(0,0,0,0.6)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(61,245,255,0.05)';
      g.lineWidth = 1;
      g.beginPath();
      for (let x = 0; x < w; x += 28) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
      for (let y = 0; y < h; y += 28) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
      g.stroke();
    },

    blueprint(g, w, h) {
      const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      glow.addColorStop(0, 'rgba(60,130,210,0.35)');
      glow.addColorStop(1, 'rgba(5,20,60,0.5)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      for (const [step, alpha] of [[12, 0.09], [60, 0.2]]) {
        g.strokeStyle = `rgba(200,225,255,${alpha})`;
        g.lineWidth = 1;
        g.beginPath();
        for (let x = 0; x < w; x += step) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
        for (let y = 0; y < h; y += step) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
        g.stroke();
      }
    },

    chalk(g, w, h) {
      for (let i = 0; i < 30; i++) { // dusty smudges where the board was wiped
        const x = hash(i, 1, 201) * w, y = hash(i, 2, 201) * h, r = (0.08 + hash(i, 3, 201) * 0.22) * Math.max(w, h);
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, 'rgba(255,255,255,0.05)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      }
      for (let i = 0; i < (w * h) / 300; i++) {
        g.fillStyle = `rgba(255,255,255,${0.02 + hash(i, 5, 202) * 0.05})`;
        g.fillRect(hash(i, 7, 202) * w, hash(i, 8, 202) * h, 1, 1);
      }
      const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.4)');
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
    },

    garden(g, w, h) {
      for (let i = 0; i < 40; i++) {
        const x = hash(i, 1, 301) * w, y = hash(i, 2, 301) * h, r = (0.06 + hash(i, 3, 301) * 0.2) * Math.max(w, h);
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        const tint = hash(i, 4, 301) < 0.5 ? '60,120,50' : '10,25,12';
        grad.addColorStop(0, `rgba(${tint},0.22)`);
        grad.addColorStop(1, `rgba(${tint},0)`);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      }
      g.lineWidth = 1;
      for (let i = 0; i < (w * h) / 90; i++) { // grass blades
        const x = hash(i, 5, 302) * w, y = hash(i, 6, 302) * h, l = 3 + hash(i, 7, 302) * 5;
        g.strokeStyle = `rgba(${hash(i, 8, 302) < 0.5 ? '90,160,80' : '30,70,35'},${0.15 + hash(i, 9, 302) * 0.25})`;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (hash(i, 10, 302) - 0.5) * 3, y - l);
        g.stroke();
      }
      const vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.5)');
      g.fillStyle = vg;
      g.fillRect(0, 0, w, h);
    },
  };

  // --- ink walls ---------------------------------------------------------------
  // Grid vertices (vx, vy) run 0..width, 0..height. Jitter is a pure function of the
  // vertex, so walls that meet at a corner still meet after wobbling.
  function vertex(vx, vy) {
    const j = cs * 0.045 * skin.wobble;
    return { x: margin + vx * cs + signed(vx, vy, 1) * j, y: margin + vy * cs + signed(vx, vy, 2) * j };
  }

  function wall(vx1, vy1, vx2, vy2) {
    const a = vertex(vx1, vy1), b = vertex(vx2, vy2);
    // Pull the midpoint sideways a touch for a hand-drawn bow
    const bow = signed(vx1 + vx2, vy1 + vy2, 3) * cs * 0.05 * skin.wobble;
    const mx = (a.x + b.x) / 2 + (vy1 === vy2 ? 0 : bow);
    const my = (a.y + b.y) / 2 + (vx1 === vx2 ? 0 : bow);
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
  }

  // A monster has made you forget this wall: both cells it separates have been erased. Walking
  // into either cell restores it, as does standing right next to it.
  function forgotten(ax, ay, bx, by) {
    if (!monstersOn) return false;
    if (!mon.isHidden(ax, ay) || !mon.isHidden(bx, by)) return false;
    const p = playerCell();
    return !((p.x === ax && p.y === ay) || (p.x === bx && p.y === by));
  }

  // Four kinds, one per monster: a ghost, a little black cloud, a chomper and a wizard.
  const MONSTER_KINDS = Monsters.KINDS;
  const isDarkHex = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 110; };

  const MONSTER_DRAW = {
    ghost(c, r, face, t, k) {
      const sway = Math.sin(t / 260 + k) * r * 0.06;
      ctx.fillStyle = '#f2f2ff';
      ctx.beginPath();
      ctx.arc(c.x, c.y - r * 0.1, r, Math.PI, 0);
      ctx.lineTo(c.x + r, c.y + r * 0.9);
      const n = 4, w = (2 * r) / n;
      for (let i = 0; i < n; i++) { // wavy hem, rippling
        const x1 = c.x + r - i * w, bump = (i % 2 ? -1 : 1) * r * 0.22 + sway * 3;
        ctx.quadraticCurveTo(x1 - w / 2, c.y + r * 0.9 + bump, x1 - w, c.y + r * 0.9);
      }
      ctx.closePath();
      ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      ctx.fillStyle = '#1b2233';
      const ex = Math.cos(face) * r * 0.12, ey = Math.sin(face) * r * 0.1;
      for (const dx of [-0.36, 0.36]) {
        ctx.beginPath(); ctx.ellipse(c.x + dx * r + ex, c.y - r * 0.2 + ey, r * 0.15, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(c.x + ex, c.y + r * 0.3, r * 0.12, r * 0.16, 0, 0, Math.PI * 2); ctx.fill(); // wide-open mouth
    },
    cloud(c, r, face, t, k) {
      const bob = Math.sin(t / 700 + k) * r * 0.06;
      const y = c.y + bob;
      ctx.fillStyle = 'rgba(40,40,56,0.28)'; // see-through: fog is only an outline
      ctx.lineWidth = Math.max(1.6, cs * 0.07);
      ctx.beginPath();
      ctx.moveTo(c.x - r * 0.95, y + r * 0.45);
      ctx.arc(c.x - r * 0.62, y + r * 0.1, r * 0.4, Math.PI * 0.55, Math.PI * 1.35);
      ctx.arc(c.x - r * 0.15, y - r * 0.3, r * 0.5, Math.PI * 1.1, Math.PI * 1.85);
      ctx.arc(c.x + r * 0.45, y - r * 0.05, r * 0.42, Math.PI * 1.5, Math.PI * 0.15);
      ctx.arc(c.x + r * 0.58, y + r * 0.2, r * 0.25, Math.PI * 1.9, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
    },
    chomper(c, r, face, t, k) {
      const mouth = 0.12 + 0.38 * (0.5 + 0.5 * Math.sin(t / 110 + k));
      ctx.fillStyle = skin.ui.accent;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.arc(c.x, c.y, r, face + mouth, face - mouth + Math.PI * 2);
      ctx.closePath();
      ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      ctx.fillStyle = skin.paper;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(face - 1.1) * r * 0.45, c.y + Math.sin(face - 1.1) * r * 0.45, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    },
    wizard(c, r, face, t, k) {
      const sway = Math.sin(t / 300 + k) * r * 0.05;
      ctx.fillStyle = '#3b3fa8'; // robe
      ctx.beginPath();
      ctx.moveTo(c.x - r * 0.2, c.y - r * 0.15);
      ctx.lineTo(c.x + r * 0.2, c.y - r * 0.15);
      ctx.lineTo(c.x + r * 0.75 + sway, c.y + r * 0.8);
      ctx.lineTo(c.x - r * 0.75 + sway, c.y + r * 0.8);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2d2b0'; // face
      ctx.beginPath(); ctx.arc(c.x, c.y - r * 0.1, r * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8e8f5'; // beard
      ctx.beginPath(); ctx.moveTo(c.x - r * 0.28, c.y); ctx.lineTo(c.x + r * 0.28, c.y); ctx.lineTo(c.x, c.y + r * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5b2d86'; // pointed hat
      ctx.beginPath(); ctx.moveTo(c.x - r * 0.55, c.y - r * 0.25); ctx.lineTo(c.x + r * 0.55, c.y - r * 0.25); ctx.lineTo(c.x + r * 0.1 + sway, c.y - r * 1.15); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe14d'; // star
      ctx.beginPath(); ctx.arc(c.x + r * 0.02, c.y - r * 0.5, r * 0.09, 0, Math.PI * 2); ctx.fill();
    },
  };

  function drawFlags() {
    if (!flags.length) return;
    const line = isDarkHex(skin.paper) ? 'rgba(240,240,250,0.95)' : 'rgba(20,20,30,0.92)';
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, cs * 0.06);
    ctx.strokeStyle = line;
    for (const f of flags) {
      const c = center(f);
      const h = cs * 0.9;
      const px = c.x - cs * 0.18, base = c.y + h * 0.5, top = c.y - h * 0.5;
      ctx.beginPath(); ctx.moveTo(px, base); ctx.lineTo(px, top); ctx.stroke();
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px + cs * 0.55, top + h * 0.26);
      ctx.lineTo(px, top + h * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function dropFlag() {
    if (DEMO || won || G.isPaused(game)) return;
    const c = playerCell();
    const at = flags.findIndex((f) => f.x === c.x && f.y === c.y);
    if (at >= 0) flags.splice(at, 1);
    else {
      if (flags.length >= FLAG_LIMIT) flags.shift();
      const color = FLAG_COLORS.find((k) => !flags.some((f) => f.color === k)) || FLAG_COLORS[0];
      flags.push({ ...c, color });
    }
    if (statusEl) {
      statusEl.textContent = at >= 0 ? 'Flag picked up.' : `Flag placed (${flags.length} of ${FLAG_LIMIT} out).`;
      clearTimeout(monsterNote);
      monsterNote = setTimeout(() => { statusEl.textContent = ''; }, 2000);
    }
    requestFrame();
  }

  function drawMonsters() {
    if (!monstersOn) return;
    const t = performance.now();
    const outline = isDarkHex(skin.paper) ? 'rgba(235,235,245,0.9)' : 'rgba(20,20,30,0.9)';
    const all = mon.list(runningMs());
    // Each cloud trails a soft patch of fog showing how far its influence reaches.
    const fogRgb = isDarkHex(skin.paper) ? '215,215,235' : '90,90,115';
    for (const m of all) {
      if (m.kind !== 'cloud') continue;
      const c = center({ x: m.x, y: m.y });
      const R = cs * 2.7;
      const g = ctx.createRadialGradient(c.x, c.y, cs * 0.3, c.x, c.y, R);
      g.addColorStop(0, `rgba(${fogRgb},0.26)`);
      g.addColorStop(0.55, `rgba(${fogRgb},0.15)`);
      g.addColorStop(1, `rgba(${fogRgb},0)`);
      ctx.save();
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const m of all) {
      const c = center({ x: m.x, y: m.y });
      const r = cs * 0.32;
      const face = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[m.dir];
      ctx.save();
      ctx.shadowColor = skin.ui.accent;
      ctx.shadowBlur = cs * 0.25;
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, cs * 0.04);
      ctx.lineJoin = 'round';
      MONSTER_DRAW[m.kind](c, r, face, t, m.id);
      ctx.restore();
    }
  }

  function drawWalls() {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();

    // Only draw cells in (or just outside) the viewport
    const x0 = Math.max(1, Math.floor((ox - margin) / cs) - 1);
    const x1 = Math.min(width, Math.ceil((ox + vw - margin) / cs) + 1);
    const y0 = Math.max(1, Math.floor((oy - margin) / cs) - 1);
    const y1 = Math.min(height, Math.ceil((oy + vh - margin) / cs) + 1);

    // Outer border, with an entrance gap over the start cell and an exit gap under the end cell
    for (let x = x0; x <= x1; x++) {
      if (x !== data.start.x) wall(x - 1, 0, x, 0);
      if (x !== end.x) wall(x - 1, height, x, height);
    }
    for (let y = y0; y <= y1; y++) {
      wall(0, y - 1, 0, y);
      wall(width, y - 1, width, y);
    }

    // Interior walls: wherever there is no passage between neighbours
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (x < width && !grid.canMove(x, y, 'right') && !forgotten(x, y, x + 1, y)) wall(x, y - 1, x, y);
        if (y < height && !grid.canMove(x, y, 'down') && !forgotten(x, y, x, y + 1)) wall(x - 1, y, x, y);
      }
    }
    // The same path is stroked once per layer (e.g. a glow, then a bright core).
    const base = cs * 0.075;
    for (const layer of skin.walls) {
      ctx.strokeStyle = layer.color;
      ctx.shadowColor = layer.glow || 'transparent';
      ctx.shadowBlur = layer.glow ? Math.max(1, cs * layer.blurMul) : 0;
      ctx.lineWidth = Math.max(1.6 * Math.min(layer.widthMul, 1), base * layer.widthMul);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- marks: entrance, exit, thread, cursor --------------------------------------
  const center = (p) => ({ x: margin + (p.x - 0.5) * cs, y: margin + (p.y - 0.5) * cs });

  function drawMarks() {
    ctx.save();
    ctx.fillStyle = skin.mark;
    ctx.strokeStyle = skin.mark;
    ctx.lineWidth = Math.max(1.4, cs * 0.06);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Entrance: ink arrow pointing in over the start cell
    const s = center(data.start);
    const top = margin - cs * 0.55;
    ctx.beginPath();
    ctx.moveTo(s.x, top - cs * 0.25);
    ctx.lineTo(s.x, top + cs * 0.3);
    ctx.moveTo(s.x - cs * 0.17, top + cs * 0.14);
    ctx.lineTo(s.x, top + cs * 0.34);
    ctx.lineTo(s.x + cs * 0.17, top + cs * 0.14);
    ctx.stroke();

    // Exit: an "X" marks the spot below the end cell
    const e = center(end);
    const by = margin + height * cs + cs * 0.4;
    const r = cs * 0.15;
    ctx.beginPath();
    ctx.moveTo(e.x - r, by - r);
    ctx.lineTo(e.x + r, by + r);
    ctx.moveTo(e.x + r, by - r);
    ctx.lineTo(e.x - r, by + r);
    ctx.stroke();
    ctx.restore();
  }

  // A soft sepia wash over cells with droppings. It is subtle when cells are big and
  // strengthens as they shrink, so progress stays readable on very large mazes.
  function drawDroppingsShade() {
    if (!droppings.size) return;
    const t = Math.max(0, Math.min(1, (30 - cs) / 22)); // 0 at cs>=30, 1 at cs<=8
    const alpha = 0.1 + t * 0.32;
    const x0 = Math.floor((ox - margin) / cs) - 1, x1 = Math.ceil((ox + vw - margin) / cs) + 1;
    const y0 = Math.floor((oy - margin) / cs) - 1, y1 = Math.ceil((oy + vh - margin) / cs) + 1;
    ctx.save();
    ctx.fillStyle = `rgba(${skin.shade[0]},${skin.shade[1]},${skin.shade[2]},${alpha})`;
    for (const key of droppings) {
      const [x, y] = key.split(',').map(Number);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const inset = cs * 0.04;
      ctx.fillRect(margin + (x - 1) * cs + inset, margin + (y - 1) * cs + inset, cs - inset * 2, cs - inset * 2);
    }
    ctx.restore();
  }

  // A few ink pellets per visited cell, placed deterministically so they don't shimmer.
  function drawDroppings() {
    if (!droppings.size) return;
    const x0 = Math.floor((ox - margin) / cs) - 1, x1 = Math.ceil((ox + vw - margin) / cs) + 1;
    const y0 = Math.floor((oy - margin) / cs) - 1, y1 = Math.ceil((oy + vh - margin) / cs) + 1;
    ctx.save();
    ctx.fillStyle = skin.pellet;
    for (const key of droppings) {
      const [x, y] = key.split(',').map(Number);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const base = center({ x, y });
      const n = 2 + Math.floor(hash(x, y, 7) * 2); // 2 or 3 pellets
      for (let i = 0; i < n; i++) {
        const px = base.x + signed(x, y, 10 + i) * cs * 0.26;
        const py = base.y + signed(x, y, 20 + i) * cs * 0.26;
        const rx = Math.max(1.1, cs * (0.03 + hash(x, y, 30 + i) * 0.025)); // never vanishingly small
        ctx.beginPath();
        ctx.ellipse(px, py, rx * 1.5, rx, hash(x, y, 40 + i) * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Recompute what is visible whenever we move to a new cell.
  function updateVision(force) {
    const cx = Math.min(width, Math.max(1, Math.round(pos.x)));
    const cy = Math.min(height, Math.max(1, Math.round(pos.y)));
    const key = cx + ',' + cy;
    if (key === visionKey && !force) return;
    visionKey = key;
    const inView = visible(grid, { x: cx, y: cy }, VISION);
    for (const c of inView) seenCells[(c.y - 1) * width + (c.x - 1)] = 1;
    for (let i = 0; i < fogTarget.length; i++) fogTarget[i] = seenCells[i] ? FOG_REMEMBERED : 1;
    for (const c of inView) fogTarget[(c.y - 1) * width + (c.x - 1)] = 0;
  }

  function snapFog() {
    fogNow.set(fogTarget);
    paintFog();
  }

  function paintFog() {
    const d = fogImage.data;
    for (let i = 0; i < fogNow.length; i++) d[i * 4 + 3] = Math.round(fogNow[i] * 255);
    fogCtx.putImageData(fogImage, 0, 0);
  }

  // Fade the veil toward its targets. Returns true once everything has settled.
  function smoothFog(dt) {
    if (!fogOn) return true;
    const k = 1 - Math.exp(-dt / 220);
    let settled = true;
    for (let i = 0; i < fogNow.length; i++) {
      const diff = fogTarget[i] - fogNow[i];
      if (diff === 0) continue;
      if (Math.abs(diff) < 0.004) fogNow[i] = fogTarget[i];
      else { fogNow[i] += diff * k; settled = false; }
    }
    paintFog();
    return settled;
  }

  // The unexplored dark. Each cell is one pixel scaled up with smoothing, so edges are soft.
  function drawFog() {
    if (!fogOn) return;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(fogCanvas, margin, margin, width * cs, height * cs);
    ctx.restore();
  }

  // Ground already covered: a thin, faded slate-ink line, so dead ends you left behind
  // read as "tried that" while the live thread stays bold and red.
  function drawExplored() {
    if (!walked.size) return;
    ctx.save();
    ctx.strokeStyle = skin.explored;
    ctx.lineWidth = Math.max(1.3, cs * 0.065);
    ctx.lineCap = 'round';
    ctx.setLineDash([cs * 0.22, cs * 0.1]);
    ctx.beginPath();
    for (const [a, b] of walked.values()) {
      const p = center(a), q = center(b);
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawThread() {
    const cells = trail.slice();
    const here = playerCell();
    const last = cells[cells.length - 1];
    const ptsOf = (c) => center(c);
    const pts = cells.map(ptsOf);
    const gone = cells.map((c) => threadEaten.has(c.x + ',' + c.y));
    if (anim || (last && (last.x !== here.x || last.y !== here.y))) { pts.push(center(pos)); gone.push(false); }
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Draw only the stretches between cells that are still there.
    ctx.beginPath();
    for (let i = 1; i < pts.length; i++) {
      if (gone[i - 1] || gone[i]) continue;
      if (i === 1 || gone[i - 2]) ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = skin.halo; // a halo lifts the thread off the map and the faded trace
    ctx.lineWidth = Math.max(2.5, cs * 0.17);
    ctx.stroke();
    ctx.strokeStyle = skin.thread;
    ctx.lineWidth = Math.max(1.5, cs * 0.1);
    ctx.stroke();
    ctx.restore();
  }

  function drawCursor() {
    const c = center(pos);
    const r = cs * 0.28;
    ctx.save();
    ctx.shadowColor = skin.cursorGlow;
    ctx.shadowBlur = cs * (skinId === 'neon' ? 0.5 : 0.12);
    ctx.shadowOffsetY = cs * 0.03;
    const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, r);
    g.addColorStop(0, skin.cursor[0]);
    g.addColorStop(1, skin.cursor[1]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    applyCamera();
    ctx.clearRect(0, 0, vw, vh);
    ctx.drawImage(paper, 0, 0, vw, vh); // the sheet stays put; the map moves over it
    ctx.save();
    ctx.translate(-ox, -oy);
    drawDroppingsShade();
    drawWalls();
    drawDroppings();
    drawExplored();
    drawThread();
    drawFog();
    drawFlags();
    drawMonsters(); // over the fog: you can always see what is coming
    drawMarks();
    drawCursor();
    ctx.restore();
  }

  // --- movement ------------------------------------------------------------------
  const ease = (t) => t * t * (3 - 2 * t);

  function drop(cell) {
    if (leaveDroppings) droppings.add(cell.x + ',' + cell.y);
  }

  function setDroppings(on) {
    leaveDroppings = on;
    syncToggle(droppingsBox, on);
    try { storage.setItem('mazorium.droppings', on ? '1' : '0'); } catch (e) { /* ignore */ }
    if (on && !anim) drop({ x: Math.round(pos.x), y: Math.round(pos.y) });
    requestFrame();
  }

  // Page furniture (HUD, win card) follows the skin through CSS variables.
  function applyUi() {
    const st = document.body.style;
    for (const [k, v] of Object.entries(skin.ui)) st.setProperty('--ui-' + k, v);
  }

  function setSkin(id) {
    if (!getSkin(id)) return;
    skinId = id;
    skin = getSkin(id);
    if (skinSelect) skinSelect.value = id;
    document.body.dataset.skin = id;
    applyUi();
    try { storage.setItem('mazorium.skin', id); } catch (e) { /* ignore */ }
    tintFog();
    paintFog();
    paper = makePaper(vw, vh, window.devicePixelRatio || 1);
    requestFrame();
  }

  function setMonsters(on) {
    if (on === monstersOn) return;
    if (game.startedAt !== null && !won) { // changing it mid-run would let you peek at the walls
      if (statusEl) { statusEl.textContent = 'Monsters can only be switched before your first move.'; clearTimeout(monsterNote); monsterNote = setTimeout(() => { statusEl.textContent = ''; }, 3000); }
      return;
    }
    if (on && !lineup.some((n) => n > 0)) setLineup(Monsters.DEFAULT_LINEUP.slice());
    monstersOn = on;
    syncToggle(monstersBox, on);
    try { storage.setItem('mazorium.monsters', on ? '1' : '0'); } catch (e) { /* ignore */ }
    renderHud();
    requestFrame();
  }

  // The lineup menu: a stepper per kind. Locked, like the on/off switch, once you have moved.
  const lineupMenu = document.getElementById('lineup-menu');
  function renderLineup() {
    if (!lineupMenu) return;
    const locked = game.startedAt !== null && !won;
    lineupMenu.querySelectorAll('.lineup-row').forEach((row) => {
      const i = Monsters.KINDS.indexOf(row.dataset.kind);
      row.querySelector('output').textContent = lineup[i];
      row.querySelector('[data-step="-1"]').disabled = locked || lineup[i] <= 0;
      row.querySelector('[data-step="1"]').disabled = locked || lineup[i] >= Monsters.MAX_PER_KIND;
    });
    const total = lineup.reduce((a, b) => a + b, 0);
    const note = lineupMenu.querySelector('.lineup-total');
    if (note) note.textContent = locked ? 'Locked once you have moved.' : `${total} monster${total === 1 ? '' : 's'} in all.`;
  }
  function setLineup(l) {
    lineup = l;
    if (!won) mon.setLineup(l); // on a finished maze leave it as it was; it applies on the next run
    try { storage.setItem('mazorium.lineup', l.join('-')); } catch (e) { /* ignore */ }
    renderLineup();
    renderHud();
    requestFrame();
  }
  if (lineupMenu) {
    lineupMenu.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-step]');
      if (!b || b.disabled) return;
      const i = Monsters.KINDS.indexOf(b.closest('.lineup-row').dataset.kind);
      const next = lineup.slice();
      next[i] = Math.max(0, Math.min(Monsters.MAX_PER_KIND, next[i] + Number(b.dataset.step)));
      setLineup(next);
      if (next.some((n) => n > 0)) { if (!monstersOn) setMonsters(true); } else if (monstersOn) setMonsters(false);
    });
  }

  function setGlide(on) {
    glideOn = on;
    syncToggle(glideBox, on);
    try { storage.setItem('mazorium.glide', on ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  function setFog(on) {
    fogOn = on;
    syncToggle(fogBox, on);
    try { storage.setItem('mazorium.fog', on ? '1' : '0'); } catch (e) { /* ignore */ }
    if (on) snapFog();
    requestFrame();
  }

  function pushTrail(cell) {
    G.move(game, 1, performance.now());
    startHud();
    visited.add(cell.x + ',' + cell.y);
    threadEaten.delete(cell.x + ',' + cell.y); // laying the thread here again
    mon.unhide(cell.x, cell.y); // you are here, so you can see its walls again
    // Fast slides can skip rendered frames, so note what every cell passed through could see.
    for (const c of visible(grid, cell, VISION)) seenCells[(c.y - 1) * width + (c.x - 1)] = 1;
    visionKey = null;
    drop(cell);
    const last = trail[trail.length - 1];
    if (last && (last.x !== cell.x || last.y !== cell.y)) {
      const a = last.x + ',' + last.y, b = cell.x + ',' + cell.y;
      walked.set(a < b ? a + '|' + b : b + '|' + a, [{ x: last.x, y: last.y }, { x: cell.x, y: cell.y }]);
    }
    const prev = trail[trail.length - 2];
    if (prev && prev.x === cell.x && prev.y === cell.y) trail.pop(); // walked back: wind the thread in
    else trail.push({ ...cell });
  }

  function atExit() {
    return pos.x === end.x && pos.y === end.y;
  }

  // --- the game layer: heads-up display, winning, restarting ------------------------
  // "👻 next in 0:12" counts down to the next arrival; "👻 2 · next in 0:05" once some are loose.
  function monsterHud() {
    if (!monstersOn) return '';
    const next = mon.nextArrivalMs();
    let text = '';
    if (next !== null) {
      const s = Math.max(0, Math.ceil((next - runningMs()) / 1000));
      text = `next in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
    const n = mon.count();
    return '  ·  👻 ' + [n ? String(n) : '', text].filter(Boolean).join(' · ');
  }

  function renderHud() {
    if (!hudEl) return;
    const t = G.formatTime(G.elapsed(game, performance.now()));
    hudEl.textContent = `Time ${t}  ·  Steps ${game.steps}  ·  Hints ${game.hints}` + monsterHud();
  }

  function startHud() {
    if (hudTimer || won) return;
    hudTimer = setInterval(renderHud, 100);
    renderLineup();
    renderHud();
  }

  function stopHud() {
    clearInterval(hudTimer);
    hudTimer = 0;
    renderHud();
  }

  function setPaused(on) {
    if (won) return;
    if (!on && pauseQueued) { pauseQueued = false; return; } // cancel a pause that was waiting on a slide
    if (G.isPaused(game) === on) return;
    if (on && anim) { pauseQueued = true; return; } // let the slide finish first
    const now = performance.now();
    on ? G.pause(game, now) : G.resume(game, now);
    if (on) tuck(false); // paused: bring the menu bar back
    if (pausedEl) pausedEl.hidden = !on;
    if (pauseBtn) {
      syncToggle(pauseBtn, on);
      pauseBtn.querySelector('.ico').textContent = on ? '▶️' : '⏸️';
      pauseBtn.querySelector('.lbl').textContent = on ? 'Resume' : 'Pause';
    }
    renderHud();
    if (on) { const r = document.getElementById('resume'); if (r) r.focus(); }
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function win() {
    tuck(false);
    won = true;
    renderLineup(); // the run is over, so the next one can be set up
    G.finish(game, performance.now());
    stopHud();
    setZoom(1); // pull back so the whole maze is on show behind the celebration
    sizeFx();
    fireworks.start(skin.firework, window.innerWidth, window.innerHeight);
    if (DEMO) { requestFrame(); return; } // the demo just enjoys the fireworks
    let rec = null;
    try { rec = G.recordBest(storage, G.bestKey(data) + (monstersOn ? '.monsters' + (lineupStr() === '1-1-1-1' ? '' : '.' + lineupStr()) : ''), game); } catch (e) { /* storage unavailable */ }
    showWin(rec);
    submitScore().then((cmp) => {
      renderComparison(cmp);
      window.dispatchEvent(new CustomEvent('mazorium:finished', { detail: { timeMs: Math.round(G.elapsed(game, 0)), steps: game.steps, hints: game.hints, monsters: monstersValue() } }));
    });
    requestFrame();
  }

  // Send the finished run to the server (anonymously: just the maze and three numbers) and
  // get back how it compares with other players. Fails quietly if the server can't be reached.
  function submitScore() {
    if (!window.fetch) return Promise.resolve(null);
    return fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ width, height, style: data.style, seed, timeMs: Math.round(G.elapsed(game, 0)), steps: game.steps, hints: game.hints, monsters: monstersValue() }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }

  function renderComparison(cmp) {
    const box = winEl && winEl.querySelector('.win-compare');
    if (!box) return;
    const lines = G.describeComparison(cmp, G.efficiency(game));
    if (monstersOn && lines.length) lines.unshift('Monsters were on, so this compares only with runs with the same monsters.');
    box.replaceChildren(...lines.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
  }

  function showWin(rec) {
    if (!winEl) return;
    const rows = [
      ['Time', G.formatTime(G.elapsed(game, 0))],
      ['Steps', `${game.steps} (shortest route: ${game.optimal})`],
      ['Hints used', String(game.hints)],
      ['Efficiency', G.efficiency(game) + '%'],
    ];
    if (rec && !rec.beat.first) rows.push(['Best', `${G.formatTime(rec.best.time)} · ${rec.best.steps} steps`]);
    const cmpBox = winEl.querySelector('.win-compare');
    if (cmpBox) cmpBox.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Comparing with other players…' }));
    winEl.querySelector('.win-stats').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
    const notes = [];
    if (game.steps === game.optimal && game.hints === 0) notes.push('A perfect run: straight to the exit.');
    if (rec && rec.beat.time) notes.push('New best time!');
    if (rec && rec.beat.steps) notes.push('New fewest steps!');
    winEl.querySelector('.win-note').textContent = notes.join(' ');
    const q = new URLSearchParams({ width: width, height: height, style: data.style });
    winEl.querySelector('#win-new').href = '/maze?' + q;
    clearTimeout(winTimer);
    winTimer = setTimeout(() => {
      winEl.hidden = false;
      winEl.classList.add('show');
      winEl.querySelector('#win-again').focus();
    }, 2400);
  }

  function hideWin() {
    clearTimeout(winTimer);
    if (!winEl) return;
    winEl.classList.remove('show');
    winEl.hidden = true;
  }

  // Start over on the same maze: same walls, a clean run.
  function restart() {
    hideWin();
    fireworks.stop();
    won = false;
    pauseQueued = false;
    if (G.isPaused(game)) { if (pausedEl) pausedEl.hidden = true; }
    anim = null;
    pos = { x: data.start.x, y: data.start.y };
    trail = [{ ...pos }];
    cam = { x: pos.x, y: pos.y };
    visited.clear();
    visited.add(pos.x + ',' + pos.y);
    walked.clear();
    droppings.clear();
    mon.setLineup(lineup); // also clears the monsters and what they erased
    threadEaten.clear();
    wizardReadyAt = 0;
    flags.length = 0;
    seenCells.fill(0);
    fogTarget.fill(1);
    fogNow.fill(1);
    visionKey = '';
    game = G.createGame(game.optimal);
    updateVision(true);
    if (fogOn) snapFog();
    if (leaveDroppings) drop(pos);
    stopHud();
    renderLineup();
    requestFrame();
  }

  function begin(path) {
    if (!path.length || won || G.isPaused(game)) return;
    const stepMs = path.length > 20 ? Math.max(16, 1400 / path.length) : STEP_MS;
    anim = { from: { ...pos }, path, pushed: 0, t0: performance.now(), stepMs };
    if (maxOn) tuck(true); // get the menu bar out of the way while moving
    requestFrame();
  }

  function advanceAnim(now) {
    const a = anim;
    const idx = Math.max(0, Math.floor((now - a.t0) / a.stepMs));
    while (a.pushed < Math.min(idx, a.path.length)) pushTrail(a.path[a.pushed++]);
    if (idx >= a.path.length) {
      pos = { ...a.path[a.path.length - 1] };
      anim = null;
      if (atExit() && !won) win();
      else if (pauseQueued) { pauseQueued = false; setPaused(true); }
      return;
    }
    const from = idx === 0 ? a.from : a.path[idx - 1];
    const to = a.path[idx];
    const f = ease(Math.max(0, (now - a.t0 - idx * a.stepMs) / a.stepMs));
    pos = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f };
  }

  // Ease the camera and zoom toward their targets. Returns true once both have settled.
  function smooth(dt) {
    const kc = 1 - Math.exp(-dt / 110);
    const kz = 1 - Math.exp(-dt / 90);
    cam.x += (pos.x - cam.x) * kc;
    cam.y += (pos.y - cam.y) * kc;
    zoom += (zoomTarget - zoom) * kz;
    const camSettled = Math.hypot(pos.x - cam.x, pos.y - cam.y) * cs < 0.3;
    const zoomSettled = Math.abs(zoomTarget - zoom) < 0.002;
    if (camSettled) cam = { x: pos.x, y: pos.y };
    if (zoomSettled) zoom = zoomTarget;
    return camSettled && zoomSettled;
  }

  let raf = 0;
  let lastT = 0;
  function requestFrame() {
    if (raf) return;
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(Math.max(now - lastT, 0), 50);
    if (anim) advanceAnim(now);
    if (monstersRunning()) tickMonsters();
    updateVision(false);
    const settled = smooth(dt) & smoothFog(dt);
    if (fireworks.active()) fireworks.update(dt);
    draw();
    fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (fireworks.active()) fireworks.draw(fxCtx, true);
    if (anim || !settled || fireworks.active() || monstersRunning()) requestFrame();
  }

  // A wizard that touches you sends you to a random cell. It then needs a few seconds to recharge.
  let wizardReadyAt = 0;
  function checkWizards() {
    const now = runningMs();
    if (now < wizardReadyAt || won) return;
    const w = mon.list(now).find((m) => m.kind === 'wizard' && Math.hypot(m.x - pos.x, m.y - pos.y) < 0.75);
    if (!w) return;
    let cell = null;
    for (let i = 0; i < 40 && !cell; i++) {
      const n = Math.floor(hash(Math.floor(now / 50), i, 99) * width * height);
      const c = { x: (n % width) + 1, y: Math.floor(n / width) + 1 };
      if (Math.abs(c.x - w.x) + Math.abs(c.y - w.y) >= 4 && !(c.x === end.x && c.y === end.y)) cell = c;
    }
    if (!cell) return;
    wizardReadyAt = now + 4000;
    anim = null;
    pos = { ...cell };
    cam = { ...cell };
    trail = [{ ...cell }];
    threadEaten.clear();
    visited.add(cell.x + ',' + cell.y);
    mon.unhide(cell.x, cell.y);
    for (const c of visible(grid, cell, VISION)) seenCells[(c.y - 1) * width + (c.x - 1)] = 1;
    visionKey = null;
    drop(cell);
    updateVision(true);
    if (fogOn) snapFog();
    if (statusEl) {
      statusEl.textContent = 'Poof! A wizard teleported you somewhere else.';
      clearTimeout(monsterNote);
      monsterNote = setTimeout(() => { statusEl.textContent = ''; }, 4000);
    }
  }

  function tickMonsters() {
    const out = mon.update(runningMs(), playerCell());
    checkWizards();
    if (out.arrived && statusEl) {
      const WHAT = { cloud: 'A black cloud drifts in. It makes you forget walls.', chomper: 'A chomper has arrived. It eats your flags and droppings.', wizard: 'A wizard has appeared. If it touches you, you get teleported!', ghost: 'A ghost has appeared. It eats your trail, but not your droppings.' };
      statusEl.textContent = out.arrived > 1 ? 'More monsters have wandered in…' : WHAT[out.kinds[0]];
      clearTimeout(monsterNote);
      monsterNote = setTimeout(() => { statusEl.textContent = ''; }, 4000);
    }
  }

  const ZOOM_STEP = 1.25;
  function setZoom(z) {
    zoomTarget = Math.max(1, Math.min(zoomMax, z));
    requestFrame();
  }
  const zoomIn = () => setZoom(zoomTarget * ZOOM_STEP);
  const zoomOut = () => setZoom(zoomTarget / ZOOM_STEP);
  const zoomFit = () => setZoom(1);

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = document.activeElement && document.activeElement.tagName;
    const typing = t === 'SELECT' || t === 'TEXTAREA' || (t === 'INPUT' && document.activeElement.type !== 'checkbox');
    if (typing) return; // let the form use the keys
    if (e.key === '+' || e.key === '=') return void (e.preventDefault(), zoomIn());
    if (e.key === '-' || e.key === '_') return void (e.preventDefault(), zoomOut());
    if (e.key === 'f' || e.key === 'F') return void (e.preventDefault(), setFog(!fogOn));
    if (e.key === 'g' || e.key === 'G') return void (e.preventDefault(), setGlide(!glideOn));
    if (e.key === 'm' || e.key === 'M') return void (e.preventDefault(), setDroppings(!leaveDroppings));
    if (e.key === 'p' || e.key === 'P') return void (e.preventDefault(), setPaused(!G.isPaused(game) && !pauseQueued));
    if (e.key === 'h' || e.key === 'H') return void (e.preventDefault(), setMonsters(!monstersOn));
    if (e.key === 'x' || e.key === 'X') return void (e.preventDefault(), setMax(!maxOn));
    if (e.key === ' ' || e.code === 'Space') {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'BUTTON' || tag === 'A') return; // let a focused control use the space bar
      return void (e.preventDefault(), dropFlag());
    }
    if (e.key === '0') return void (e.preventDefault(), zoomFit());
    const dir = KEYS[e.key] || KEYS[e.key.toLowerCase()];
    if (!dir) return;
    e.preventDefault();
    move(dir, e.shiftKey);
  });

  // Gliding runs to the next junction, dead end or exit; otherwise one step. Shift flips the mode.
  function move(dir, flip) {
    if (anim || G.isPaused(game)) return;
    const path = glideOn !== !!flip ? slide(grid, pos, dir, end) : [step(grid, pos, dir)].filter(Boolean);
    begin(path);
  }

  // Swipe on the maze to move; a short tap is still a click (hint / walk back).
  let touch = null;
  canvas.addEventListener('touchstart', (e) => {
    touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    if (!touch) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return; // a tap
    e.preventDefault(); // swallow the click that would follow
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), false);
  }, { passive: false });

  // On-screen direction pad.
  const dpad = document.getElementById('dpad');
  const padBox = document.getElementById('pad');
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let padOn = coarse;
  try { const s = storage.getItem('mazorium.pad'); if (s !== null) padOn = s === '1'; } catch (e) { /* storage unavailable */ }
  function setPad(on) {
    padOn = on;
    if (dpad) dpad.hidden = !on || DEMO;
    syncToggle(padBox, on);
    try { storage.setItem('mazorium.pad', on ? '1' : '0'); } catch (e) { /* ignore */ }
    layout(); requestFrame();
  }
  if (dpad) {
    const flagBtn = dpad.querySelector('[data-flag]');
    if (flagBtn) flagBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); dropFlag(); });
    dpad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button[data-dir]');
      if (!b) return;
      e.preventDefault();
      move(b.dataset.dir, false);
    });
    dpad.addEventListener('click', (e) => { // keyboard activation of a focused button
      const b = e.target.closest('button[data-dir]');
      if (b && e.detail === 0) move(b.dataset.dir, false);
    });
  }
  if (padBox) padBox.addEventListener('click', () => { setPad(!padOn); padBox.blur(); });

  // Maximize: hide the page furniture and size the maze to the screen.
  const maxBox = document.getElementById('maximize');
  let maxOn = false;
  // In maximized mode the menu bar floats over the page and slides away while you move.
  const handle = document.getElementById('toolbar-handle');
  const toolbarEl = document.getElementById('toolbar');
  function tuck(on) {
    if (!toolbarEl) return;
    on = on && maxOn;
    toolbarEl.classList.toggle('tucked', on);
    if (handle) handle.hidden = !on;
    if (on) { const m = toolbarEl.querySelector('.menu:not([hidden])'); if (m) m.hidden = true; }
  }
  if (handle) handle.addEventListener('click', () => tuck(false));
  function setMax(on) {
    maxOn = on;
    document.body.classList.toggle('max', on);
    syncToggle(maxBox, on);
    try {
      if (on && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
      else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (e) { /* fullscreen unavailable */ }
    window.scrollTo(0, 0);
    tuck(on);
    layout(); sizeFx(); requestFrame();
  }
  if (maxBox) maxBox.addEventListener('click', () => { setMax(!maxOn); maxBox.blur(); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && maxOn) setMax(false); });
  window.addEventListener('orientationchange', () => setTimeout(() => { layout(); sizeFx(); requestFrame(); }, 200));

  // Click a visited cell to walk back to it; click anywhere else for a hint (follow the
  // correct route to the exit as far as the next decision point).
  // A double click or double tap pauses (and resumes). The single-click action waits a moment
  // to see whether a second click is coming, so the first half of a double tap isn't a hint.
  const DOUBLE_MS = 280;
  let lastTap = null, tapTimer = 0;
  function isDouble(e) {
    const now = performance.now();
    const dbl = lastTap && now - lastTap.t < DOUBLE_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
    lastTap = dbl ? null : { t: now, x: e.clientX, y: e.clientY };
    return !!dbl;
  }
  canvas.addEventListener('click', (e) => {
    if (DEMO) return void tapAt(e); // the scripted tour clicks quickly and never pauses this way
    if (isDouble(e)) {
      clearTimeout(tapTimer);
      setPaused(!G.isPaused(game) && !pauseQueued);
      return;
    }
    const pt = { clientX: e.clientX, clientY: e.clientY };
    clearTimeout(tapTimer);
    tapTimer = setTimeout(() => tapAt(pt), DOUBLE_MS);
  });
  if (pausedEl) pausedEl.addEventListener('click', (e) => {
    if (e.target.closest('button') || DEMO) return;
    if (isDouble(e)) setPaused(false);
  });

  function tapAt(e) {
    if (anim || G.isPaused(game)) return;
    const rect = canvas.getBoundingClientRect();
    const wx = (e.clientX - rect.left) * (vw / rect.width) + ox;
    const wy = (e.clientY - rect.top) * (vh / rect.height) + oy;
    const cx = Math.floor((wx - margin) / cs) + 1;
    const cy = Math.floor((wy - margin) / cs) + 1;
    if (cx < 1 || cx > width || cy < 1 || cy > height) return;
    const here = { x: Math.round(pos.x), y: Math.round(pos.y) };
    if (cx === here.x && cy === here.y) return;
    if (visited.has(cx + ',' + cy)) begin(route(grid, here, { x: cx, y: cy }) || []);
    else {
      const h = hint(grid, here, end);
      if (h.length) G.useHint(game, performance.now());
      begin(h);
      startHud();
    }
  }

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    e.deltaY < 0 ? zoomIn() : zoomOut();
  }, { passive: false });

  for (const [id, fn] of [['zoom-in', zoomIn], ['zoom-out', zoomOut], ['zoom-fit', zoomFit]]) {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => { fn(); btn.blur(); });
  }

  if (fogBox) {
    fogBox.addEventListener('click', () => { setFog(!fogOn); fogBox.blur(); });
  }
  if (skinSelect) {
    skinSelect.addEventListener('change', () => {
      if (skinSelect.value === '__looks') { skinSelect.value = skinId; location.href = '/looks'; return; }
      setSkin(skinSelect.value); skinSelect.blur();
    });
  }
  if (monstersBox) monstersBox.addEventListener('click', () => { setMonsters(!monstersOn); monstersBox.blur(); });
  if (glideBox) {
    glideBox.addEventListener('click', () => { setGlide(!glideOn); glideBox.blur(); });
  }
  if (droppingsBox) {
    droppingsBox.addEventListener('click', () => { setDroppings(!leaveDroppings); droppingsBox.blur(); });
  }
  if (pauseBtn) pauseBtn.addEventListener('click', () => { setPaused(!G.isPaused(game) && !pauseQueued); pauseBtn.blur(); });
  const resumeBtn = document.getElementById('resume');
  if (resumeBtn) resumeBtn.addEventListener('click', () => setPaused(false));

  const againBtn = document.getElementById('win-again');
  if (againBtn) againBtn.addEventListener('click', restart);
  const closeBtn = document.getElementById('win-close');
  if (closeBtn) closeBtn.addEventListener('click', hideWin);

  window.addEventListener('resize', () => {
    layout();
    sizeFx();
    requestFrame();
  });

  renderHud();
  if (DEMO) {
    // What demo.js needs to play the page like a person would.
    window.MazoriumDemo = {
      data, grid, end,
      pos: () => ({ x: Math.round(pos.x), y: Math.round(pos.y) }),
      busy: () => !!anim,
      won: () => won,
      cellToClient(x, y) {
        const c = center({ x, y });
        const r = canvas.getBoundingClientRect();
        return { clientX: r.left + (c.x - ox) * (r.width / vw), clientY: r.top + (c.y - oy) * (r.height / vh) };
      },
    };
  }
  if (dpad) dpad.hidden = !padOn || DEMO;
  syncToggle(padBox, padOn);
  syncToggle(monstersBox, monstersOn);
  renderLineup();
  tintFog();
  document.body.dataset.skin = skinId;
  applyUi();
  layout();
  updateVision(true);
  if (fogOn) snapFog();
  if (leaveDroppings) drop(pos); // the start cell counts
  draw();
})();
