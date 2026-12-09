'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Looks = require('../public/looks-core.js');
const { createLookStore, MAX_LOOKS } = require('../src/looks');

const good = { paper: '#16261a', wall: '#b4ff8a', trail: '#e6c35c', thread: '#ff5a3c', cursor: '#f4f1e8', accent: '#ffc86b', texture: 'plain', glow: 'soft', weight: 'normal', wobble: 'light', font: 'serif' };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mz-looks-'));

test('a sensible recipe passes and expands to a full skin', () => {
  assert.deepEqual(Looks.check(good), []);
  const s = Looks.buildSkin(good);
  for (const k of ['ui', 'texture', 'paper', 'wobble', 'walls', 'mark', 'shade', 'pellet', 'explored', 'halo', 'thread', 'cursor', 'cursorGlow', 'fog', 'firework']) assert.ok(k in s, k);
  assert.equal(s.walls.length, 1);
  assert.equal(Looks.buildSkin({ ...good, glow: 'neon' }).walls.length, 2);
});

test('malformed or unreadable recipes are refused', () => {
  assert.ok(Looks.check(null).length);
  assert.ok(Looks.check({ ...good, extra: 1 }).length);
  assert.ok(Looks.check({ ...good, wall: 'red' }).length);
  assert.ok(Looks.check({ ...good, font: 'comic' }).length);
  assert.match(Looks.check({ ...good, wall: '#16261a' })[0], /Walls/);
  assert.ok(Looks.check({ ...good, trail: '#b4ff8a' }).length); // trail same as walls
  assert.ok(Looks.check({ ...good, thread: '#e6c35c' }).length); // route same as trail
});

test('names and ids are stable and random recipes are always acceptable', () => {
  assert.equal(Looks.idOf(good), Looks.idOf({ ...good }));
  assert.notEqual(Looks.idOf(good), Looks.idOf({ ...good, font: 'mono' }));
  assert.match(Looks.nameOf(good), /^\w+ \w+$/);
  for (let i = 0; i < 100; i++) assert.deepEqual(Looks.check(Looks.randomRecipe()), []);
});

test('the store keeps looks, dedupes, persists and lists newest first', async () => {
  const dir = tmp();
  const store = createLookStore({ dir });
  const a = await store.add(good);
  assert.equal(a.added, true);
  assert.equal((await store.add({ ...good })).added, false);
  const b = await store.add({ ...good, font: 'mono' });
  assert.deepEqual(store.list().map((l) => l.id), [b.look.id, a.look.id]);
  assert.ok((await store.add({ ...good, wall: '#000000' })).problems);
  const again = createLookStore({ dir });
  assert.equal(again.size(), 2);
  fs.appendFileSync(path.join(dir, 'looks.jsonl'), 'garbage\n["x",{}]\n');
  assert.equal(createLookStore({ dir }).size(), 2);
  assert.ok(MAX_LOOKS > 10);
});

test('names: cleaned, editable and made unique with a number', async () => {
  assert.equal(Looks.cleanName('  Mossy   <b>Lantern</b>!! '), 'Mossy bLanternb');
  assert.equal(Looks.cleanName('😀'), '');
  assert.equal(Looks.cleanName("Dave's look-1"), "Dave's look-1");
  assert.ok(Looks.cleanName('x'.repeat(60)).length <= Looks.MAX_NAME);

  const store = createLookStore({ dir: tmp() });
  const a = await store.add(good, 'Moonrise');
  const b = await store.add({ ...good, font: 'mono' }, 'moonrise'); // same name ignoring case
  const c = await store.add({ ...good, font: 'sans' }, 'Moonrise');
  const d = await store.add({ ...good, font: 'hand' }); // no name: generated
  assert.equal(a.look.name, 'Moonrise');
  assert.equal(b.look.name, 'moonrise 2');
  assert.equal(c.look.name, 'Moonrise 3');
  assert.equal(d.look.name, Looks.nameOf({ ...good, font: 'hand' }));
  assert.equal((await store.add(good, 'Other')).look.name, 'Moonrise'); // same look again: keeps its name
});

test('names survive a restart, and old lines without a name get one', async () => {
  const dir = tmp();
  const s1 = createLookStore({ dir });
  await s1.add(good, 'Teal Dream');
  fs.appendFileSync(path.join(dir, 'looks.jsonl'), JSON.stringify([Looks.idOf({ ...good, font: 'mono' }), { ...good, font: 'mono' }]) + '\n');
  const s2 = createLookStore({ dir });
  const names = s2.list().map((l) => l.name);
  assert.ok(names.includes('Teal Dream'));
  assert.equal(names.length, 2);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 2);
});
