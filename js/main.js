const screenElement = document.querySelector('.screen');
const power = document.querySelector('.power');
const manager = new WindowManager(
  document.querySelector('.desktop'),
  document.querySelector('.tasks')
);

for (const shortcut of document.querySelectorAll('.shortcut[aria-controls]')) {
  const win = document.getElementById(shortcut.getAttribute('aria-controls'));
  shortcut.addEventListener('click', () => {
    manager.open(win);
    win.querySelector('.titlebar').focus({ preventScroll: true });
  });
}

// Prepare the same desktop once in the background. Its horizontal CRT sweep
// starts only when the camera reaches the glass for the first time.
const desktopReady = Promise.allSettled([
  iconsReady,
  document.fonts.load('30px "World Pixel"', 'Hello world!'),
  document.querySelector('.wallpaper').decode(),
  document.fonts.ready
]);
let boot;
function startDesktop() {
  return boot ??= desktopReady.then(() => new Promise(resolve => {
    screenElement.after(power);
    function enableDesktop() {
      power.removeEventListener('animationend', enableDesktop);
      power.removeEventListener('animationcancel', enableDesktop);
      power.remove();
      screenElement.inert = false;
      resolve();
    }
    document.body.classList.add('ready');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enableDesktop();
    } else {
      power.addEventListener('animationend', enableDesktop, { once: true });
      power.addEventListener('animationcancel', enableDesktop, { once: true });
    }
  }));
}

// Escape only leaves the seat. The two power commands actually end the session.
async function stopDesktop(restart) {
  const body = document.body;
  if (body.hasAttribute('data-switching') || screenElement.inert) return;
  body.setAttribute('data-switching', '');
  screenElement.inert = true;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const collapse = screenElement.animate([
      { transform: 'scale(1)', filter: 'brightness(1)' },
      { transform: 'scale(1,.005)', filter: 'brightness(4)', offset: .62 },
      { transform: 'scale(.018,.005)', filter: 'brightness(6)', offset: .89 },
      { transform: 'scale(0)', opacity: 0 }
    ], { duration: 450, easing: 'ease-in', fill: 'forwards' });
    await collapse.finished.catch(() => {});
    collapse.cancel();
  }
  body.classList.remove('ready');
  manager.closeAll();
  window.dispatchEvent(new Event('desktop-reset'));
  boot = null;
  if (restart) {
    await startDesktop();
    screenElement.focus({ preventScroll: true });
  } else {
    window.dispatchEvent(new Event('desktop-off'));
  }
  body.removeAttribute('data-switching');
}
