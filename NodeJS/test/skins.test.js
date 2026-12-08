'use strict';
const test = require('node:test');
const assert = require('node:assert');

global.window = {};
require('../public/skins.js');
const { SKINS, ORDER, DEFAULT } = global.window.MazeSkins;

test('every skin in the order list is complete', () => {
  assert.ok(SKINS[DEFAULT]);
  for (const id of ORDER) {
    const s = SKINS[id];
    assert.ok(s, id);
    for (const k of ['label', 'texture', 'paper', 'wobble', 'mark', 'shade', 'pellet', 'explored', 'halo', 'thread', 'cursor', 'cursorGlow', 'fog', 'firework']) {
      assert.ok(k in s, `${id} lacks ${k}`);
    }
    assert.ok(s.walls.length >= 1);
    assert.strictEqual(s.fog.length, 3);
    assert.strictEqual(s.cursor.length, 2);
    assert.ok(s.firework.length >= 3);
  }
  assert.strictEqual(Object.keys(SKINS).length, ORDER.length);
});
