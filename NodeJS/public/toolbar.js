'use strict';
// Drop-down menus in the toolbar (New maze settings, Help). Pure page furniture: it knows
// nothing about the maze. One menu is open at a time; click outside or Escape closes it.
(function () {
  const pairs = [
    ['new-menu-btn', 'new-menu'],
    ['lineup-btn', 'lineup-menu'],
    ['help-menu-btn', 'help-menu'],
  ].map(([b, m]) => ({ btn: document.getElementById(b), menu: document.getElementById(m) }))
    .filter((p) => p.btn && p.menu);

  function setOpen(p, open) {
    p.menu.hidden = !open;
    p.btn.setAttribute('aria-expanded', String(open));
  }

  const closeAll = (except) => pairs.forEach((p) => { if (p !== except) setOpen(p, false); });

  for (const p of pairs) {
    p.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = p.menu.hidden;
      closeAll(p);
      setOpen(p, open);
      if (open) {
        const first = p.menu.querySelector('input, select, a, button');
        if (first && p.menu.classList.contains('settings')) first.focus();
      }
    });
    p.menu.addEventListener('click', (e) => e.stopPropagation());
    p.menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(p, false); });
  }

  document.addEventListener('click', () => closeAll(null));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const wasOpen = pairs.find((p) => !p.menu.hidden);
    closeAll(null);
    if (wasOpen) wasOpen.btn.focus();
  });
})();
