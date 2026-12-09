'use strict';
// Draws a small sample maze in a look's colours, for the viewer cards and the editor.
(function (root) {
  // A fixed 8 x 5 sample: wall segments as [x1, y1, x2, y2] in cell units.
  const WALLS = [
    [0, 0, 8, 0], [0, 5, 8, 5], [0, 0, 0, 5], [8, 0, 8, 5],
    [1, 0, 1, 3], [2, 1, 2, 4], [3, 0, 3, 2], [3, 3, 3, 5], [4, 1, 6, 1], [4, 2, 4, 4],
    [5, 2, 7, 2], [5, 3, 5, 5], [6, 3, 7, 3], [7, 3, 7, 4], [1, 4, 2, 4], [6, 1, 6, 0.0],
  ];
  const ROUTE = [[0.5, 0.5], [0.5, 3.5], [1.5, 3.5], [1.5, 0.5], [2.5, 0.5], [2.5, 4.5], [3.5, 4.5], [3.5, 0.5]];
  const TRAIL = [[3.5, 0.5], [4.5, 0.5], [4.5, 1.5]];

  function draw(canvas, skin) {
    const w = canvas.width, fullH = canvas.height, g = canvas.getContext('2d');
    const strip = Math.round(fullH * 0.2); // room below the maze for the accent sample
    const h = fullH - strip;
    const cs = Math.min((w - 16) / 8, (h - 12) / 5), ox = (w - cs * 8) / 2, oy = (h - cs * 5) / 2;
    g.clearRect(0, 0, w, fullH);
    g.fillStyle = skin.paper;
    g.fillRect(0, 0, w, fullH);
    if (skin.texture === 'grid') {
      g.strokeStyle = skin.mark; g.globalAlpha = 0.08; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x < w; x += 14) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
      for (let y = 0; y < h; y += 14) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
      g.stroke(); g.globalAlpha = 1;
    } else if (skin.texture === 'dots') {
      g.fillStyle = skin.mark; g.globalAlpha = 0.07;
      for (let i = 0; i < w * h / 160; i++) g.fillRect(((i * 7919) % w), ((i * 104729) % h), 1.5, 1.5);
      g.globalAlpha = 1;
    } else if (skin.texture === 'glow') {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    const P = ([x, y]) => [ox + x * cs, oy + y * cs];
    const line = (pts) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); };
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = skin.explored; g.lineWidth = cs * 0.12; g.setLineDash([cs * 0.12, cs * 0.12]); line(TRAIL); g.setLineDash([]);
    g.strokeStyle = skin.halo; g.lineWidth = cs * 0.24; line(ROUTE);
    g.strokeStyle = skin.thread; g.lineWidth = cs * 0.14; line(ROUTE);
    for (const layer of skin.walls) {
      g.save();
      g.strokeStyle = layer.color; g.lineWidth = cs * 0.1 * layer.widthMul;
      if (layer.glow) { g.shadowColor = layer.glow; g.shadowBlur = cs * layer.blurMul * 1.2; }
      for (const [x1, y1, x2, y2] of WALLS) line([[x1, y1], [x2, y2]]);
      g.restore();
    }
    const [cx, cy] = P(ROUTE[ROUTE.length - 1]);
    g.save();
    g.shadowColor = skin.cursorGlow; g.shadowBlur = cs * 0.3;
    const gr = g.createRadialGradient(cx - cs * 0.06, cy - cs * 0.06, 0, cx, cy, cs * 0.24);
    gr.addColorStop(0, skin.cursor[0]); gr.addColorStop(1, skin.cursor[1]);
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, cs * 0.22, 0, Math.PI * 2); g.fill();
    g.restore();
    const [ex, ey] = P([7.5, 4.5]);
    g.strokeStyle = skin.mark; g.lineWidth = cs * 0.07;
    g.beginPath(); g.moveTo(ex - cs * 0.12, ey - cs * 0.12); g.lineTo(ex + cs * 0.12, ey + cs * 0.12); g.moveTo(ex + cs * 0.12, ey - cs * 0.12); g.lineTo(ex - cs * 0.12, ey + cs * 0.12); g.stroke();

    // The accent colour: the "You escaped!" heading and the buttons on the results card.
    const my = h + strip / 2;
    g.fillStyle = skin.ui.border; g.globalAlpha = 0.35; g.fillRect(ox, h + 2, cs * 8, 1); g.globalAlpha = 1;
    g.fillStyle = skin.ui.accent;
    g.font = '600 ' + Math.round(strip * 0.5) + 'px ' + skin.ui.font;
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.save(); g.shadowColor = skin.ui.glow; g.shadowBlur = 8; g.fillText('You escaped!', ox, my + 2); g.restore();
    const bw = cs * 1.9, bh = strip * 0.6, bx = ox + cs * 8 - bw;
    g.fillStyle = skin.ui.btn;
    g.beginPath(); g.roundRect ? g.roundRect(bx, my - bh / 2 + 2, bw, bh, bh / 2) : g.rect(bx, my - bh / 2 + 2, bw, bh); g.fill();
    g.fillStyle = skin.ui.btnText; g.font = Math.round(strip * 0.32) + 'px ' + skin.ui.font; g.textAlign = 'center';
    g.fillText('Play again', bx + bw / 2, my + 2);
  }
  root.LookPreview = { draw };
})(window);
