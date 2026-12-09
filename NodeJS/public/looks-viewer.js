'use strict';
(function () {
  const L = window.MazeLooks;
  const grid = document.getElementById('looks-grid');
  const status = document.getElementById('looks-status');

  function card(look) {
    const skin = L.buildSkin(look.recipe, look.name);
    const el = document.createElement('article');
    el.className = 'look-card';
    el.style.setProperty('--card-font', skin.ui.font);
    const canvas = document.createElement('canvas');
    canvas.width = 360; canvas.height = 270;
    canvas.setAttribute('aria-label', 'Preview of ' + look.name);
    const name = document.createElement('h2');
    name.textContent = look.name;
    const row = document.createElement('div');
    row.className = 'look-card-buttons';
    const add = document.createElement('button');
    const use = document.createElement('button');
    use.textContent = 'Use now';
    use.className = 'primary';
    const sync = () => { add.textContent = L.mine.has(look.id) ? '✓ In my looks (remove)' : 'Add to my looks'; };
    add.addEventListener('click', () => { L.mine.has(look.id) ? L.mine.remove(look.id) : L.mine.add(look.recipe, look.name); sync(); });
    use.addEventListener('click', () => {
      L.mine.add(look.recipe, look.name);
      try { localStorage.setItem('mazorium.skin', 'c:' + look.id); } catch (e) { /* ignore */ }
      location.href = '/maze';
    });
    sync();
    row.append(add, use);
    el.append(canvas, name, row);
    window.LookPreview.draw(canvas, skin);
    return el;
  }

  fetch('/api/looks').then((r) => r.json()).then(({ looks }) => {
    status.textContent = looks.length ? '' : 'No looks have been contributed yet. Be the first!';
    grid.replaceChildren(...looks.filter((l) => !L.check(l.recipe).length).map(card));
  }).catch(() => { status.textContent = 'Could not load the looks. Try again in a moment.'; });
})();
