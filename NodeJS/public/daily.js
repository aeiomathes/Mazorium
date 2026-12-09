'use strict';
// Today's best times for the maze of the day: a small anonymous top-10 under the banner. After
// you finish, it refreshes and highlights your own run and says where you placed.
(function () {
  const box = document.querySelector('#daily-best .daily-best-body');
  if (!box) return;
  const G = window.MazeGame;
  const monstersNow = () => { // false, or the lineup like "1-1-1-1"
    try {
      if (localStorage.getItem('mazorium.monsters') !== '1') return false;
      const l = localStorage.getItem('mazorium.lineup');
      return l && /^[0-5](-[0-5]){3}$/.test(l) && l !== '0-0-0-0' ? l : '1-1-1-1';
    } catch (e) { return false; }
  };

  async function load(me) {
    const monsters = me ? me.monsters : monstersNow();
    const q = new URLSearchParams({ monsters: monsters || '0' });
    if (me) q.set('mine', String(me.timeMs));
    try {
      const out = await (await fetch('/api/daily/best?' + q)).json();
      render(out, me, monsters);
    } catch (e) {
      box.textContent = 'Could not load today\'s times.';
    }
  }

  function render(out, me, monsters) {
    const parts = [];
    const label = monsters ? ' (with monsters)' : '';
    if (!out.total) {
      box.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Nobody has finished today\'s maze' + label + ' yet. Be the first!' }));
      return;
    }
    const head = document.createElement('p');
    head.textContent = `${out.total} ${out.total === 1 ? 'finisher' : 'finishers'} today${label}.`;
    parts.push(head);
    if (me && out.rank) {
      const you = document.createElement('p');
      you.innerHTML = '<strong></strong>';
      you.firstChild.textContent = `You placed #${out.rank} of ${out.total} today.`;
      parts.push(you);
    }
    const list = document.createElement('ol');
    let marked = false;
    out.best.forEach((r, i) => {
      const li = document.createElement('li');
      const isMe = me && !marked && r.timeMs === me.timeMs && r.steps === me.steps && r.hints === me.hints;
      if (isMe) { li.className = 'me'; marked = true; }
      const rank = Object.assign(document.createElement('span'), { textContent: '#' + (i + 1) });
      const time = Object.assign(document.createElement('span'), { textContent: G.formatTime(r.timeMs) });
      const rest = Object.assign(document.createElement('span'), { className: 'dim', textContent: `${r.steps} steps · ${r.hints} ${r.hints === 1 ? 'hint' : 'hints'}` });
      li.append(rank, time, rest);
      list.append(li);
    });
    parts.push(list);
    box.replaceChildren(...parts);
  }

  window.addEventListener('mazorium:finished', (e) => load(e.detail));
  load(null);
})();
