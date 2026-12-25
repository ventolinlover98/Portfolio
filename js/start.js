// The labels and dividers are the original SVG. Each row is a native button.
export function setupStartMenu(manager, stopDesktop) {
  const start = document.querySelector('.start-mark');
  const menu = document.getElementById('start-menu');
  const rows = [...menu.querySelectorAll('button')];
  const credits = document.getElementById('credits');

  function show(open, index = 0) {
    menu.hidden = !open;
    start.setAttribute('aria-expanded', String(open));
    if (open) rows[index].focus({ preventScroll: true });
  }
  function dismiss(e) {
    if (!menu.hidden && !menu.contains(e.target) && !start.contains(e.target)) show(false);
  }
  start.addEventListener('click', () => show(menu.hidden));
  start.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      show(true, e.key === 'ArrowUp' ? rows.length - 1 : 0);
    }
  });
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('focusin', dismiss);
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      show(false);
      start.focus();
      return;
    }
    const index = rows.indexOf(document.activeElement);
    const next = {
      ArrowDown: (index + 1) % rows.length,
      ArrowUp: (index + rows.length - 1) % rows.length,
      Home: 0,
      End: rows.length - 1,
    }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      rows[next].focus();
    }
  });
  menu.addEventListener('click', (e) => {
    const command = e.target.dataset.command;
    if (!command) return;
    show(false);
    if (command === 'credits') {
      manager.open(credits);
      credits.querySelector('.titlebar').focus({ preventScroll: true });
    } else {
      stopDesktop(command === 'restart');
    }
  });
  window.addEventListener('desktop-leave', () => show(false));
}
