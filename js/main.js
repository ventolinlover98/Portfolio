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

function enableDesktop() {
  power.remove();
  screenElement.inert = false;
}

// Reveal a complete frame even if the wallpaper arrives after the scripts.
Promise.allSettled([
  iconsReady,
  document.fonts.load('30px "World Pixel"', 'Hello world!'),
  document.querySelector('.wallpaper').decode(),
  document.fonts.ready
]).then(() => {
  document.body.classList.add('ready');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    enableDesktop();
  } else {
    power.addEventListener('animationend', enableDesktop, { once: true });
    power.addEventListener('animationcancel', enableDesktop, { once: true });
  }
});
