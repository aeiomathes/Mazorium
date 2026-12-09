'use strict';
// Maze of the day: everyone who asks on the same (UTC) date gets the same maze, so results
// can be compared. Size, style and seed are a pure function of the date.
const { STYLES } = require('./generators');

// Big on purpose: at least 50 x 50, width and height chosen separately.
const MIN_SIZE = 50;
const SIZE_SPAN = 26; // 50..75

function hash(str, salt) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// 'YYYY-MM-DD' in UTC.
const utcDate = (now = new Date()) => now.toISOString().slice(0, 10);
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

function dailyFor(date) {
  return {
    date,
    width: MIN_SIZE + (hash(date, 1) % SIZE_SPAN),
    height: MIN_SIZE + (hash(date, 4) % SIZE_SPAN),
    style: STYLES[hash(date, 2) % STYLES.length].id,
    seed: 1 + (hash(date, 3) % 999999999),
  };
}

module.exports = { dailyFor, utcDate, isDate, MIN_SIZE, SIZE_SPAN };
