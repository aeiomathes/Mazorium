'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dailyFor, utcDate, isDate, MIN_SIZE, SIZE_SPAN } = require('../src/daily');
const { isStyle } = require('../src/generators');

test('the same date always gives the same maze', () => {
  assert.deepEqual(dailyFor('2026-12-09'), dailyFor('2026-12-09'));
});

test('different dates give different mazes, all valid', () => {
  const seen = new Set(), sizes = new Set();
  const base = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 400; i++) {
    const d = dailyFor(utcDate(new Date(base + i * 86400000)));
    assert.ok(isStyle(d.style));
    assert.ok(d.width >= 50 && d.height >= 50 && d.width < MIN_SIZE + SIZE_SPAN && d.height < MIN_SIZE + SIZE_SPAN);
    sizes.add(d.width + 'x' + d.height);
    assert.ok(Number.isInteger(d.seed) && d.seed >= 1 && d.seed <= 999999999);
    seen.add(d.seed);
  }
  assert.ok(seen.size > 395);
  assert.ok(sizes.size > 100, 'sizes vary, and are not always square');
});

test('dates are UTC and validated', () => {
  assert.equal(utcDate(new Date('2026-12-09T23:59:59Z')), '2026-12-09');
  assert.equal(isDate('2026-12-09'), true);
  assert.equal(isDate('2026-13-45'), false);
  assert.equal(isDate('tomorrow'), false);
});
