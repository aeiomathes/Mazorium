'use strict';
// Skins: every colour and stroke the maze renderer uses lives here, so a new look is just
// another entry. `texture` picks the background painter in maze.js.
(function (root) {
  const SKINS = {
    parchment: {
      label: 'Parchment & ink',
      texture: 'parchment', paper: '#efdfb5',
      wobble: 1,
      // Wall strokes, painted in order: widthMul scales the base line width.
      walls: [{ color: '#2a1a0c', widthMul: 1, glow: 'rgba(42,26,12,0.35)', blurMul: 0.06 }],
      mark: '#2a1a0c',
      shade: [150, 95, 35], pellet: 'rgba(52,34,16,0.75)',
      explored: 'rgba(48,68,102,0.75)',
      halo: 'rgba(244,232,205,0.7)', thread: 'rgba(160,28,28,0.9)',
      cursor: ['#c0392b', '#6e1515'], cursorGlow: 'rgba(40,10,5,0.45)',
      fog: [40, 28, 17],
      firework: ['#b3261e', '#d9822b', '#2f5d8a', '#6b3fa0', '#2e7d4f'],
    },
    neon: {
      label: 'Neon',
      texture: 'neon', paper: '#07050f',
      wobble: 0,
      walls: [
        { color: '#ff2bd6', widthMul: 1.1, glow: '#ff2bd6', blurMul: 0.35 },
        { color: '#ffd6f7', widthMul: 0.35, glow: null, blurMul: 0 },
      ],
      mark: '#3df5ff',
      shade: [0, 220, 255], pellet: 'rgba(120,255,255,0.85)',
      explored: 'rgba(61,245,255,0.55)',
      halo: 'rgba(61,245,255,0.25)', thread: 'rgba(255,240,90,0.95)',
      cursor: ['#ffffff', '#3df5ff'], cursorGlow: '#3df5ff',
      fog: [4, 2, 12],
      firework: ['#ff2bd6', '#3df5ff', '#fff25a', '#8cff5a', '#ffffff'],
    },
    blueprint: {
      label: 'Blueprint',
      texture: 'blueprint', paper: '#14407a',
      wobble: 0.25,
      walls: [{ color: '#e8f2ff', widthMul: 0.8, glow: null, blurMul: 0 }],
      mark: '#e8f2ff',
      shade: [150, 200, 255], pellet: 'rgba(232,242,255,0.8)',
      explored: 'rgba(255,214,102,0.75)',
      halo: 'rgba(8,30,70,0.6)', thread: 'rgba(255,255,255,0.95)',
      cursor: ['#ffe28a', '#e0a92b'], cursorGlow: 'rgba(0,10,40,0.5)',
      fog: [8, 26, 60],
      firework: ['#ffffff', '#ffe28a', '#8fc7ff', '#ff9bb0', '#a8ffd1'],
    },
    chalkboard: {
      label: 'Chalkboard',
      texture: 'chalk', paper: '#2b3a37',
      wobble: 1.3,
      walls: [{ color: 'rgba(245,245,238,0.92)', widthMul: 1, glow: 'rgba(255,255,255,0.25)', blurMul: 0.12 }],
      mark: 'rgba(245,245,238,0.92)',
      shade: [255, 255, 255], pellet: 'rgba(250,250,240,0.7)',
      explored: 'rgba(143,200,232,0.7)',
      halo: 'rgba(20,30,28,0.45)', thread: 'rgba(255,214,102,0.92)',
      cursor: ['#fff3b0', '#e6b93a'], cursorGlow: 'rgba(0,0,0,0.5)',
      fog: [16, 24, 22],
      firework: ['#fff3b0', '#ffb3c1', '#a8e6cf', '#9fd3ff', '#ffffff'],
    },
    garden: {
      label: 'Night garden',
      texture: 'garden', paper: '#16261a',
      wobble: 0.8,
      walls: [
        { color: '#0d2a12', widthMul: 3.4, glow: 'rgba(0,0,0,0.55)', blurMul: 0.12 },
        { color: '#2f7a3a', widthMul: 2.5, glow: null, blurMul: 0 },
        { color: '#6fbf5e', widthMul: 1.0, glow: null, blurMul: 0 },
      ],
      mark: '#e9e2a6',
      shade: [190, 160, 90], pellet: 'rgba(230,205,150,0.85)',
      explored: 'rgba(200,215,120,0.7)',
      halo: 'rgba(8,20,10,0.55)', thread: 'rgba(255,170,60,0.95)',
      cursor: ['#f4f1e8', '#b9b19a'], cursorGlow: 'rgba(0,0,0,0.55)',
      fog: [5, 12, 7],
      firework: ['#ffe56b', '#ff8c5a', '#9be564', '#7fd6ff', '#f6b3ff'],
    },
  };
  const ORDER = ['parchment', 'neon', 'blueprint', 'chalkboard', 'garden'];
  root.MazeSkins = { SKINS, ORDER, DEFAULT: 'parchment' };
})(window);
