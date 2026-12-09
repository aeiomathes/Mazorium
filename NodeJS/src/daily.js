'use strict';
// Maze of the day: everyone who asks on the same (UTC) date gets the same maze, so results
// can be compared. Size, style and seed are a pure function of the date.
const { STYLES } = require('./generators');

const SIZES = [15, 20, 25, 30];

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
  const size = SIZES[hash(date, 1) % SIZES.length];
  return {
    date,
    width: size,
    height: size,
    style: STYLES[hash(date, 2) % STYLES.length].id,
    seed: 1 + (hash(date, 3) % 999999999),
  };
}

module.exports = { dailyFor, utcDate, isDate, SIZES };
