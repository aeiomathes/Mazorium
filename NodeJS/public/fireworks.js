'use strict';
// Celebration fireworks drawn in screen space over the maze canvas. Self-contained: the
// caller supplies colours and viewport size, advances it with update(dt), and draws it.
(function (root) {
  const rand = (a, b) => a + Math.random() * (b - a);

  function create() {
    let rockets = [];
    let sparks = [];
    let launchIn = 0; // ms until the next rocket
    let showLeft = 0; // ms of launching left
    let colors = ['#fff'];
    let w = 0, h = 0;

    function launch() {
      const x = rand(w * 0.12, w * 0.88);
      const targetY = rand(h * 0.15, h * 0.5);
      rockets.push({ x, y: h + 6, px: x, py: h + 6, vy: -rand(380, 520), targetY, color: colors[Math.floor(Math.random() * colors.length)] });
    }

    function explode(r) {
      const n = Math.round(rand(70, 110));
      const accent = colors[Math.floor(Math.random() * colors.length)];
      const power = rand(190, 330);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-0.08, 0.08);
        const sp = power * (Math.random() < 0.35 ? rand(0.35, 0.7) : rand(0.85, 1));
        sparks.push({
          x: r.x, y: r.y, px: r.x, py: r.y,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0, ttl: rand(1.2, 2.1) * 1000,
          color: Math.random() < 0.7 ? r.color : accent,
          size: rand(1.8, 3.2),
        });
      }
    }

    return {
      start(palette, width, height, durationMs = 9000) {
        colors = palette && palette.length ? palette : colors;
        w = width; h = height;
        showLeft = durationMs;
        launchIn = 0;
        for (let i = 0; i < 3; i++) launch();
      },
      stop() { rockets = []; sparks = []; showLeft = 0; },
      resize(width, height) { w = width; h = height; },
      active() { return showLeft > 0 || rockets.length > 0 || sparks.length > 0; },
      update(dtMs) {
        const dt = dtMs / 1000;
        if (showLeft > 0) {
          showLeft -= dtMs;
          launchIn -= dtMs;
          if (launchIn <= 0) { launch(); launchIn = rand(220, 560); }
        }
        for (const r of rockets) {
          r.px = r.x; r.py = r.y;
          r.y += r.vy * dt;
          r.vy *= 1 - 0.6 * dt; // slows as it climbs
        }
        const live = [];
        for (const r of rockets) (r.y <= r.targetY || r.vy > -60 ? explode(r) : live.push(r));
        rockets = live;
        for (const s of sparks) {
          s.life += dtMs;
          s.px = s.x; s.py = s.y;
          s.vx *= 1 - 1.1 * dt; s.vy *= 1 - 1.1 * dt;
          s.vy += 110 * dt; // gravity
          s.x += s.vx * dt; s.y += s.vy * dt;
        }
        sparks = sparks.filter((s) => s.life < s.ttl);
      },
      draw(ctx, additive) {
        ctx.save();
        ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
        ctx.lineCap = 'round';
        for (const r of rockets) {
          ctx.strokeStyle = r.color;
          ctx.globalAlpha = 0.8;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(r.px, r.py + 10);
          ctx.lineTo(r.x, r.y);
          ctx.stroke();
        }
        for (const s of sparks) {
          const f = 1 - s.life / s.ttl;
          ctx.globalAlpha = Math.max(0, Math.min(1, f * 1.3));
          ctx.strokeStyle = s.color;
          ctx.lineWidth = s.size * (0.5 + f * 0.7);
          ctx.beginPath();
          ctx.moveTo(s.x - s.vx * 0.045, s.y - s.vy * 0.045); // short streak along the motion
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
        }
        ctx.restore();
      },
    };
  }

  root.MazeFireworks = { create };
})(window);
