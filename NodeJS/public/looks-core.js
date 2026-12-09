'use strict';
// Shared looks. A visitor-made look is a small "recipe" (a few colours and choices) rather than
// free-form data; this file validates a recipe, checks it is readable, names it, and expands it
// into a full skin for the renderer. It runs in the browser and on the server (which re-checks
// every submission), so nobody can publish anything but a well-formed, legible look.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MazeLooks = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const HEX = /^#[0-9a-f]{6}$/;
  const COLOR_KEYS = ['paper', 'wall', 'trail', 'thread', 'cursor', 'accent'];
  const CHOICES = {
    texture: ['plain', 'grid', 'dots', 'glow'],
    glow: ['none', 'soft', 'neon'],
    weight: ['thin', 'normal', 'bold'],
    wobble: ['none', 'light', 'hand'],
    font: ['serif', 'sans', 'mono', 'hand'],
  };
  const FONTS = {
    serif: 'Georgia, "Palatino Linotype", serif',
    sans: '"Trebuchet MS", "Segoe UI", sans-serif',
    mono: '"Courier New", Consolas, monospace',
    hand: '"Comic Sans MS", "Chalkboard SE", cursive',
  };
  const LABELS = { paper: 'Background', wall: 'Walls', trail: 'Explored trail', thread: 'Current route', cursor: 'You', accent: 'Accent' };

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const hex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const rgba = (c, a) => `rgba(${c.map(Math.round).join(',')},${a})`;
  function lum(c) {
    const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  }
  function contrast(h1, h2) {
    const a = lum(rgb(h1)), b = lum(rgb(h2));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }
  const bestText = (h) => (contrast(h, '#ffffff') >= contrast(h, '#111111') ? '#ffffff' : '#111111');
  const dist = (h1, h2) => Math.hypot(...rgb(h1).map((v, i) => v - rgb(h2)[i]));

  // Returns a list of problems; empty means the recipe is acceptable.
  function check(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return ['Not a look.'];
    const keys = [...COLOR_KEYS, ...Object.keys(CHOICES)];
    if (Object.keys(r).length !== keys.length || !keys.every((k) => k in r)) return ['A look has exactly these settings: ' + keys.join(', ') + '.'];
    for (const k of COLOR_KEYS) if (typeof r[k] !== 'string' || !HEX.test(r[k])) return [`${LABELS[k]} must be a colour.`];
    for (const [k, list] of Object.entries(CHOICES)) if (!list.includes(r[k])) return [`Unknown ${k}.`];
    const bad = [];
    if (contrast(r.wall, r.paper) < 4.5) bad.push('Walls are hard to see against the background.');
    if (contrast(r.trail, r.paper) < 3) bad.push('The explored trail is hard to see against the background.');
    if (contrast(r.thread, r.paper) < 3) bad.push('The current route is hard to see against the background.');
    if (contrast(r.cursor, r.paper) < 3) bad.push('You (the cursor) are hard to see against the background.');
    if (dist(r.trail, r.wall) < 70) bad.push('The explored trail looks too much like the walls.');
    if (dist(r.thread, r.trail) < 70) bad.push('The current route looks too much like the explored trail.');
    return bad;
  }

  // Canonical form (fixed key order) and a short stable id from it.
  const canon = (r) => [...COLOR_KEYS, ...Object.keys(CHOICES)].map((k) => r[k]).join('|');
  function idOf(r) {
    let h = 2166136261;
    for (const ch of canon(r)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    let h2 = 5381;
    for (const ch of canon(r)) h2 = (Math.imul(h2, 33) + ch.charCodeAt(0)) >>> 0;
    return h.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0').slice(0, 4);
  }
  const ADJ = ['Mossy', 'Velvet', 'Quiet', 'Golden', 'Hollow', 'Sleepy', 'Brave', 'Misty', 'Dusty', 'Electric', 'Gentle', 'Wild', 'Crisp', 'Faded', 'Lucky', 'Sunny', 'Midnight', 'Cosmic', 'Cozy', 'Salty', 'Silver', 'Amber', 'Frosty', 'Rusty'];
  const NOUN = ['Lantern', 'Orchard', 'Compass', 'Harbor', 'Pebble', 'Meadow', 'Attic', 'Comet', 'Teacup', 'Canyon', 'Library', 'Lagoon', 'Workshop', 'Ember', 'Garden', 'Cellar', 'Journey', 'Parade', 'Thicket', 'Signal', 'Voyage', 'Kitchen', 'Moonrise', 'Labyrinth'];
  function nameOf(r) {
    const id = idOf(r);
    const a = parseInt(id.slice(0, 4), 16), n = parseInt(id.slice(4, 8), 16);
    return ADJ[a % ADJ.length] + ' ' + NOUN[n % NOUN.length];
  }

  // A name a visitor typed: letters, digits, spaces, apostrophes and hyphens, up to 24 characters.
  // Returns the cleaned name, or '' when nothing usable is left (the generated name is used then).
  const MAX_NAME = 24;
  function cleanName(s) {
    if (typeof s !== 'string') return '';
    return s.normalize('NFC').replace(/[^\p{L}\p{N} '\u2019-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  }

  // Expand a recipe into the full skin object maze.js and the previews draw with.
  function buildSkin(r, name) {
    const paper = rgb(r.paper), wall = rgb(r.wall), trail = rgb(r.trail), cursor = rgb(r.cursor), accent = rgb(r.accent);
    const dark = lum(paper) < 0.3;
    const w = { thin: 0.8, normal: 1, bold: 1.5 }[r.weight];
    let walls;
    if (r.glow === 'none') walls = [{ color: r.wall, widthMul: w, glow: null, blurMul: 0 }];
    else if (r.glow === 'soft') walls = [{ color: r.wall, widthMul: w, glow: rgba(wall, 0.4), blurMul: 0.1 }];
    else walls = [
      { color: r.wall, widthMul: w * 1.1, glow: r.wall, blurMul: 0.3 },
      { color: hex(mix(wall, [255, 255, 255], 0.7)), widthMul: w * 0.35, glow: null, blurMul: 0 },
    ];
    const darker = mix(paper, [0, 0, 0], 0.55);
    return {
      label: cleanName(name) || nameOf(r),
      custom: true,
      ui: {
        bg: rgba(paper, 0.94), border: r.wall, text: bestText(r.paper), accent: r.accent,
        btn: r.accent, btnText: bestText(r.accent), glow: rgba(accent, 0.4), font: FONTS[r.font],
        page: `radial-gradient(ellipse at top, ${hex(mix(paper, dark ? [255, 255, 255] : [0, 0, 0], dark ? 0.1 : 0.15))} 0%, ${hex(mix(paper, [0, 0, 0], 0.55))} 70%)`,
      },
      texture: r.texture, paper: r.paper,
      wobble: { none: 0, light: 0.5, hand: 1.2 }[r.wobble],
      walls,
      mark: r.wall,
      shade: mix(paper, dark ? [255, 255, 255] : [0, 0, 0], 0.6).map(Math.round), pellet: rgba(trail, 0.85),
      explored: rgba(trail, 0.75),
      halo: rgba(paper, 0.6), thread: r.thread,
      cursor: [r.cursor, hex(mix(cursor, [0, 0, 0], 0.35))], cursorGlow: dark ? rgba(cursor, 0.7) : 'rgba(0,0,0,0.45)',
      fog: darker.map(Math.round),
      firework: [r.accent, r.thread, r.cursor, r.wall, r.trail],
    };
  }

  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  function randomRecipe() {
    for (let i = 0; i < 500; i++) {
      const hue = Math.random() * 360;
      const dark = Math.random() < 0.6;
      const hsl = (h, s, l) => {
        s /= 100; l /= 100;
        const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
        const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
        return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
      };
      const r = {
        paper: hsl(hue, 20 + Math.random() * 40, dark ? 8 + Math.random() * 14 : 82 + Math.random() * 12),
        wall: hsl(hue + (Math.random() < 0.5 ? 0 : 180), 40 + Math.random() * 50, dark ? 70 + Math.random() * 15 : 18 + Math.random() * 12),
        trail: hsl(hue + 120 + Math.random() * 60, 50 + Math.random() * 40, dark ? 50 + Math.random() * 15 : 40 + Math.random() * 10),
        thread: hsl(hue + 40 + Math.random() * 40, 70 + Math.random() * 30, dark ? 62 + Math.random() * 12 : 38 + Math.random() * 10),
        cursor: hsl(hue + 60, 80, dark ? 70 : 40),
        accent: hsl(hue + 20, 60 + Math.random() * 30, dark ? 60 : 38),
        texture: pick(CHOICES.texture), glow: pick(CHOICES.glow), weight: pick(CHOICES.weight),
        wobble: pick(CHOICES.wobble), font: pick(CHOICES.font),
      };
      if (!check(r).length) return r;
    }
    return { paper: '#16261a', wall: '#b4ff8a', trail: '#e6c35c', thread: '#ffaa3c', cursor: '#f4f1e8', accent: '#ffc86b', texture: 'plain', glow: 'soft', weight: 'normal', wobble: 'light', font: 'serif' };
  }

  // The visitor's own list of added looks, kept in this browser only.
  const MINE_KEY = 'mazorium.looks';
  const mine = {
    get() {
      try { const l = JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); return Array.isArray(l) ? l.filter((x) => x && typeof x.id === 'string' && !check(x.recipe).length) : []; } catch (e) { return []; }
    },
    set(list) { try { localStorage.setItem(MINE_KEY, JSON.stringify(list)); } catch (e) { /* storage unavailable */ } },
    add(recipe, name) {
      const id = idOf(recipe), list = mine.get();
      const found = list.find((x) => x.id === id);
      if (!found) { list.push({ id, recipe, name: cleanName(name) || nameOf(recipe) }); mine.set(list.slice(-50)); }
      return id;
    },
    remove(id) { mine.set(mine.get().filter((x) => x.id !== id)); },
    has(id) { return mine.get().some((x) => x.id === id); },
  };

  return { MAX_NAME, cleanName, COLOR_KEYS, CHOICES, FONTS, LABELS, check, idOf, nameOf, buildSkin, randomRecipe, contrast, mine };
});
