'use strict';
// Parchment-and-ink maze renderer with a keyboard-driven cursor.
(function () {
  const data = JSON.parse(document.getElementById('maze-data').textContent);
  const canvas = document.getElementById('maze-canvas');
  const statusEl = document.getElementById('status');
  const ctx = canvas.getContext('2d');
  const { createGrid, step, slide } = window.MazeNav;

  const { width, height, seed } = data;
  const grid = createGrid(width, height, data.passages);
  const end = data.end;

  const INK = '#2a1a0c';
  const STEP_MS = 70;

  // --- state -------------------------------------------------------------
  let pos = { x: data.start.x, y: data.start.y };
  let trail = [{ ...pos }]; // the "thread" from the start; backtracking unwinds it
  let anim = null;
  let cs = 20; // cell size in CSS pixels
  let margin = 16;
  let paper = null;

  // --- deterministic pseudo-randomness so redraws are stable ---------------
  function hash(a, b, c) {
    let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296; // [0, 1)
  }
  const signed = (a, b, c) => hash(a, b, c) * 2 - 1;

  // --- layout --------------------------------------------------------------
  function layout() {
    const availW = Math.min(window.innerWidth - 48, 960);
    const availH = Math.max(window.innerHeight - 280, 240);
    cs = Math.max(8, Math.floor(Math.min(availW / (width + 1), availH / (height + 1), 44)));
    margin = Math.round(cs * 0.9);
    const w = width * cs + margin * 2;
    const h = height * cs + margin * 2;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paper = makePaper(w, h, dpr);
  }

  // --- parchment -------------------------------------------------------------
  function makePaper(w, h, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    g.fillStyle = '#efdfb5';
    g.fillRect(0, 0, w, h);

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
    return c;
  }

  // --- ink walls ---------------------------------------------------------------
  // Grid vertices (vx, vy) run 0..width, 0..height. Jitter is a pure function of the
  // vertex, so walls that meet at a corner still meet after wobbling.
  function vertex(vx, vy) {
    const j = cs * 0.045;
    return { x: margin + vx * cs + signed(vx, vy, 1) * j, y: margin + vy * cs + signed(vx, vy, 2) * j };
  }

  function wall(vx1, vy1, vx2, vy2) {
    const a = vertex(vx1, vy1), b = vertex(vx2, vy2);
    // Pull the midpoint sideways a touch for a hand-drawn bow
    const bow = signed(vx1 + vx2, vy1 + vy2, 3) * cs * 0.05;
    const mx = (a.x + b.x) / 2 + (vy1 === vy2 ? 0 : bow);
    const my = (a.y + b.y) / 2 + (vx1 === vx2 ? 0 : bow);
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
  }

  function drawWalls() {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.shadowColor = 'rgba(42,26,12,0.35)';
    ctx.shadowBlur = Math.max(1, cs * 0.06);
    ctx.lineWidth = Math.max(1.6, cs * 0.075);
    ctx.beginPath();

    // Outer border, with an entrance gap over the start cell and an exit gap under the end cell
    for (let x = 1; x <= width; x++) {
      if (x !== data.start.x) wall(x - 1, 0, x, 0);
      if (x !== end.x) wall(x - 1, height, x, height);
    }
    for (let y = 1; y <= height; y++) {
      wall(0, y - 1, 0, y);
      wall(width, y - 1, width, y);
    }

    // Interior walls: wherever there is no passage between neighbours
    for (let y = 1; y <= height; y++) {
      for (let x = 1; x <= width; x++) {
        if (x < width && !grid.canMove(x, y, 'right')) wall(x, y - 1, x, y);
        if (y < height && !grid.canMove(x, y, 'down')) wall(x - 1, y, x, y);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // --- marks: entrance, exit, thread, cursor --------------------------------------
  const center = (p) => ({ x: margin + (p.x - 0.5) * cs, y: margin + (p.y - 0.5) * cs });

  function drawMarks() {
    ctx.save();
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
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

  function drawThread() {
    const pts = trail.map(center);
    if (anim) pts.push(center(pos));
    else if (trail.length && (pts.at(-1).x !== center(pos).x || pts.at(-1).y !== center(pos).y)) pts.push(center(pos));
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(139,30,30,0.45)';
    ctx.lineWidth = Math.max(1.5, cs * 0.09);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([cs * 0.16, cs * 0.14]);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.restore();
  }

  function drawCursor() {
    const c = center(pos);
    const r = cs * 0.28;
    ctx.save();
    ctx.shadowColor = 'rgba(40,10,5,0.45)';
    ctx.shadowBlur = cs * 0.12;
    ctx.shadowOffsetY = cs * 0.03;
    const g = ctx.createRadialGradient(c.x - r * 0.35, c.y - r * 0.4, r * 0.1, c.x, c.y, r);
    g.addColorStop(0, '#c0392b');
    g.addColorStop(1, '#6e1515');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(paper, 0, 0, parseFloat(canvas.style.width), parseFloat(canvas.style.height));
    drawWalls();
    drawMarks();
    drawThread();
    drawCursor();
  }

  // --- movement ------------------------------------------------------------------
  const ease = (t) => t * t * (3 - 2 * t);

  function pushTrail(cell) {
    const prev = trail[trail.length - 2];
    if (prev && prev.x === cell.x && prev.y === cell.y) trail.pop(); // walked back: wind the thread in
    else trail.push({ ...cell });
  }

  function atExit() {
    return pos.x === end.x && pos.y === end.y;
  }

  function updateStatus() {
    statusEl.textContent = atExit() ? 'You found the way out!' : '';
  }

  function begin(path) {
    if (!path.length) return;
    anim = { from: { ...pos }, path, pushed: 0, t0: performance.now() };
    statusEl.textContent = '';
    requestAnimationFrame(tick);
  }

  function tick(now) {
    const a = anim;
    const idx = Math.floor((now - a.t0) / STEP_MS);
    while (a.pushed < Math.min(idx, a.path.length)) pushTrail(a.path[a.pushed++]);
    if (idx >= a.path.length) {
      while (a.pushed < a.path.length) pushTrail(a.path[a.pushed++]);
      pos = { ...a.path[a.path.length - 1] };
      anim = null;
      draw();
      updateStatus();
      return;
    }
    const from = idx === 0 ? a.from : a.path[idx - 1];
    const to = a.path[idx];
    const f = ease((now - a.t0 - idx * STEP_MS) / STEP_MS);
    pos = { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f };
    draw();
    requestAnimationFrame(tick);
  }

  const KEYS = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
  };

  window.addEventListener('keydown', (e) => {
    const dir = KEYS[e.key] || KEYS[e.key.toLowerCase()];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = document.activeElement && document.activeElement.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return; // let the form use arrows
    e.preventDefault();
    if (anim) return;
    // Shift slides to the next junction, dead end or exit; plain arrows take a single step.
    const path = e.shiftKey ? slide(grid, pos, dir, end) : [step(grid, pos, dir)].filter(Boolean);
    begin(path);
  });

  window.addEventListener('resize', () => {
    layout();
    draw();
  });

  layout();
  draw();
})();
