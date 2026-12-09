'use strict';
(function () {
  const L = window.MazeLooks;
  const form = document.getElementById('look-form');
  const colorsBox = document.getElementById('colors');
  const canvas = document.getElementById('preview');
  const nameEl = document.getElementById('look-name');
  const problemsEl = document.getElementById('look-problems');
  const statusEl = document.getElementById('editor-status');
  const buttons = ['contribute', 'just-me'].map((id) => document.getElementById(id));

  const colorInputs = {};
  for (const k of L.COLOR_KEYS) {
    const label = document.createElement('label');
    label.className = 'color-field';
    const input = document.createElement('input');
    input.type = 'color'; input.name = k;
    colorInputs[k] = input;
    label.append(input, ' ' + L.LABELS[k]);
    colorsBox.append(label);
  }

  function read() {
    const r = {};
    for (const k of L.COLOR_KEYS) r[k] = colorInputs[k].value.toLowerCase();
    for (const k of Object.keys(L.CHOICES)) r[k] = form.elements[k].value;
    return r;
  }
  function write(r) {
    for (const k of L.COLOR_KEYS) colorInputs[k].value = r[k];
    for (const k of Object.keys(L.CHOICES)) form.elements[k].value = r[k];
    refresh();
  }
  const nameInput = document.getElementById('name');
  let nameEdited = false; // until the visitor types a name, it follows the generated one
  const lookName = (r) => L.cleanName(nameInput.value) || L.nameOf(r);
  nameInput.addEventListener('input', () => { nameEdited = true; });
  function refresh() {
    const r = read(), problems = L.check(r);
    if (!nameEdited) nameInput.value = L.nameOf(r);
    window.LookPreview.draw(canvas, L.buildSkin(r, lookName(r)));
    canvas.style.fontFamily = L.FONTS[r.font];
    nameEl.textContent = lookName(r);
    nameEl.style.fontFamily = L.FONTS[r.font];
    problemsEl.replaceChildren(...problems.map((p) => Object.assign(document.createElement('li'), { textContent: p })));
    for (const b of buttons) b.disabled = problems.length > 0;
    statusEl.textContent = '';
  }
  form.addEventListener('input', refresh);
  document.getElementById('surprise').addEventListener('click', () => write(L.randomRecipe()));

  document.getElementById('just-me').addEventListener('click', () => {
    const r0 = read();
    const id = L.mine.add(r0, lookName(r0));
    try { localStorage.setItem('mazorium.skin', 'c:' + id); } catch (e) { /* ignore */ }
    location.href = '/maze';
  });
  document.getElementById('contribute').addEventListener('click', async () => {
    const r = read();
    for (const b of buttons) b.disabled = true;
    statusEl.textContent = 'Sending…';
    try {
      const res = await fetch('/api/looks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipe: r, name: lookName(r) }) });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Could not share the look.');
      L.mine.add(r, out.look.name);
      statusEl.textContent = out.added ? `Shared as "${out.look.name}". It is in your looks too.` : `Someone already shared this exact look as "${out.look.name}". It is in your looks now.`;
      setTimeout(() => { location.href = '/looks'; }, 900);
    } catch (e) {
      statusEl.textContent = e.message;
      for (const b of buttons) b.disabled = false;
    }
  });

  write(L.randomRecipe());
})();
