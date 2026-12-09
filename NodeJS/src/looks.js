'use strict';
// Contributed looks: an append-only JSON-lines file of [id, recipe]. Nothing about who sent a
// look is kept. Every recipe is validated (and checked for legibility) before it is stored.
const fs = require('node:fs');
const path = require('node:path');
const Looks = require('../public/looks-core.js');

const MAX_LOOKS = 300;

function createLookStore({ dir }) {
  const file = path.join(dir, 'looks.jsonl');
  const byId = new Map(); // id -> { recipe, name }; insertion order = oldest first
  // Names are unique (ignoring case): a clash gets a number, "Mossy Lantern 2".
  const taken = new Set();
  function uniqueName(base) {
    let name = base, n = 1;
    while (taken.has(name.toLowerCase())) name = base + ' ' + ++n;
    taken.add(name.toLowerCase());
    return name;
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    if (fs.existsSync(file)) {
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const [id, recipe, name] = JSON.parse(line);
          if (!Looks.check(recipe).length && Looks.idOf(recipe) === id && !byId.has(id)) byId.set(id, { recipe, name: uniqueName(Looks.cleanName(name) || Looks.nameOf(recipe)) });
        } catch (e) { /* skip a damaged line */ }
      }
    }
  } catch (e) { /* run without persistence */ }
  let writing = Promise.resolve();

  const entry = (id, { recipe, name }) => ({ id, name, recipe });
  return {
    size: () => byId.size,
    // Newest first.
    list: () => [...byId].reverse().map(([id, rec]) => entry(id, rec)),
    // Returns { look, added } or { problems }.
    async add(recipe, wantedName) {
      const problems = Looks.check(recipe);
      if (problems.length) return { problems };
      const clean = {};
      for (const k of [...Looks.COLOR_KEYS, ...Object.keys(Looks.CHOICES)]) clean[k] = recipe[k];
      const id = Looks.idOf(clean);
      if (byId.has(id)) return { look: entry(id, byId.get(id)), added: false };
      if (byId.size >= MAX_LOOKS) return { problems: ['The shared list is full for now.'] };
      const name = uniqueName(Looks.cleanName(wantedName) || Looks.nameOf(clean));
      const rec = { recipe: clean, name };
      byId.set(id, rec);
      writing = writing.then(() => fs.promises.appendFile(file, JSON.stringify([id, clean, name]) + '\n')).catch(() => {});
      await writing;
      return { look: entry(id, rec), added: true };
    },
  };
}

module.exports = { createLookStore, MAX_LOOKS };
