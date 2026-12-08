'use strict';

/**
 * Small seedable PRNG (mulberry32). Same seed => same sequence, so a maze
 * can be reproduced from its seed. Returns a function yielding floats in [0, 1).
 */
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random integer in [0, max). */
function randInt(rng, max) {
  return Math.floor(rng() * max);
}

/** A non-zero seed derived from the clock, for "random" mazes. */
function randomSeed() {
  return (Date.now() % 2147483647) || 1;
}

module.exports = { createRng, randInt, randomSeed };
