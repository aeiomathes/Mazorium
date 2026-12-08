'use strict';
// Scripted tour for the landing page. It drives the real maze page (key presses and button
// clicks, exactly what a player would do) at roughly human speed, switching the options on
// and off with a caption for each, then reaches the exit for the fireworks and starts over
// on a fresh random maze. Nothing here is saved: the page runs in demo mode.
(function () {
  const api = window.MazoriumDemo;
  if (!api) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const { route, step } = window.MazeNav;
  const { grid, end, data } = api;
  const caption = document.getElementById('demo-caption');

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const human = (ms) => sleep(ms * (0.8 + Math.random() * 0.5)); // never perfectly even
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

  function say(text) {
    caption.textContent = text;
    caption.classList.add('show');
  }

  function highlight(el) {
    if (!el) return;
    el.classList.add('demo-hl');
    setTimeout(() => el.classList.remove('demo-hl'), 1100);
  }

  // A little ring where a "click" lands, so mouse actions are visible.
  function ring(clientX, clientY) {
    const r = document.createElement('div');
    r.className = 'demo-ring';
    r.style.left = clientX + 'px';
    r.style.top = clientY + 'px';
    document.body.appendChild(r);
    setTimeout(() => r.remove(), 800);
  }

  async function waitIdle() {
    for (let i = 0; i < 150 && api.busy(); i++) await sleep(60);
    await sleep(120);
  }

  async function clickChip(id) {
    const el = document.getElementById(id);
    highlight(el);
    await human(500);
    el.click();
    await human(500);
  }

  async function clickCell(cell) {
    const { clientX, clientY } = api.cellToClient(cell.x, cell.y);
    ring(clientX, clientY);
    await human(350);
    document.getElementById('maze-canvas').dispatchEvent(new MouseEvent('click', { clientX, clientY, bubbles: true }));
    await waitIdle();
  }

  const on = (id) => document.getElementById(id).getAttribute('aria-pressed') === 'true';

  async function press(dir, shift = false) {
    const key = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }[dir];
    window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: shift, bubbles: true, cancelable: true }));
    await waitIdle();
    await human(650); // a person thinks between key presses
  }

  const dirBetween = (a, b) => (b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up');
  const remaining = () => route(grid, api.pos(), end) || [];

  // Press keys along the correct route. Stops early so the exit is left for the finale.
  async function walk(presses, keepCells) {
    for (let i = 0; i < presses; i++) {
      const left = remaining();
      if (left.length <= keepCells) return;
      await press(dirBetween(api.pos(), left[0]));
    }
  }

  // Take a branch off the route, then jump back to the junction with a click.
  async function detour() {
    const here = api.pos();
    const nextOnRoute = remaining()[0];
    const behind = new Set((route(grid, data.start, here) || []).map((c) => c.x + ',' + c.y));
    const options = grid.exits(here.x, here.y).filter((d) => {
      const c = step(grid, here, d);
      return c && !(nextOnRoute && c.x === nextOnRoute.x && c.y === nextOnRoute.y) && !behind.has(c.x + ',' + c.y);
    });
    if (!options.length || remaining().length <= 6) return false;
    await press(pick(options));
    say('↩️ Dead end? Click a cell you have visited to jump back to it');
    await human(900);
    await clickCell(here);
    return true;
  }

  const beats = {
    async look() {
      say('🎨 Look: pick the style you like');
      const select = document.getElementById('skin');
      highlight(select.closest('.chip'));
      for (const id of shuffle([...select.options].map((o) => o.value)).slice(0, 3)) {
        select.value = id;
        select.dispatchEvent(new Event('change'));
        await human(1300);
      }
    },
    async glide() {
      say('🛷 Glide: one key press runs to the next junction');
      await walk(3, 4);
    },
    async steps() {
      say('Glide off: one step per key press');
      await clickChip('glide');
      for (let i = 0; i < 3 && remaining().length > 5; i++) await press(dirBetween(api.pos(), remaining()[0]));
      await clickChip('glide');
      say('Glide on again. Hold Shift to flip it for a single move');
      await human(900);
    },
    async droppings() {
      await clickChip('droppings');
      say('🐭 Droppings mark every cell you have visited');
      await walk(1, 5);
      if (!(await detour())) await walk(1, 5);
    },
    async fog() {
      await clickChip('fog');
      say('☁️ Fog hides everything you have not seen yet');
      await walk(2, 4);
    },
    async hint() {
      const ahead = remaining();
      if (ahead.length <= 6) return;
      say('💡 Click anywhere new for a hint toward the exit');
      await human(700);
      await clickCell(ahead[Math.min(ahead.length - 1, 4)]);
    },
    async pause() {
      say('⏸️ Pause stops the clock and hides the maze');
      await clickChip('pause');
      await human(2000);
      await clickChip('pause');
    },
    async finish() {
      if (on('fog')) await clickChip('fog');
      say('🎆 Find the exit and the fireworks begin');
      for (let guard = 0; guard < 40 && !api.won(); guard++) {
        const left = remaining();
        if (!left.length) break;
        await press(dirBetween(api.pos(), left[0]));
      }
    },
  };

  async function nextMaze() {
    const styles = ['classic', 'backtracker', 'prim', 'wilson'];
    const seed = 1 + Math.floor(Math.random() * 2147483646);
    location.replace(`/maze?width=10&height=10&style=${pick(styles)}&seed=${seed}&demo=1`);
  }

  async function tour() {
    await sleep(1200);
    say('Watch how it plays…');
    await human(1500);
    await beats.look();
    const middle = shuffle(['glide', 'steps', 'droppings', 'fog', 'hint', 'pause']);
    for (const name of middle) {
      if (api.won()) break;
      await beats[name]();
      await human(700);
    }
    if (!api.won()) await beats.finish();
    await sleep(9500); // let the fireworks play
  }

  tour().catch(() => {}).then(() => sleep(1500)).then(nextMaze);
})();
