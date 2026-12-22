const screenElement = document.querySelector('.screen');
const power = document.querySelector('.power');
const manager = new WindowManager(
  document.querySelector('.desktop'),
  document.querySelector('.tasks')
);

function enableDesktop() {
  power.remove();
  screenElement.inert = false;
}

// Reveal a complete frame even if the wallpaper arrives after the scripts.
Promise.allSettled([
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
