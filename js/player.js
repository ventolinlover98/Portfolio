// With a video source the browser owns the clock. Until then only the slider moves.
export function setupPlayer(win) {
  const media = win.querySelector('video');
  const timeline = win.querySelector('.timeline input');
  const clock = win.querySelector('output');
  const volume = win.querySelector('.volume');
  const preview = !media.hasAttribute('src') && !media.querySelector('source');
  let position = 0,
    started = null,
    frame;
  let displayedSecond, displayedDuration;
  const duration = () => (preview ? Number(media.dataset.previewDuration) : media.duration || 0);
  const playing = () => (preview ? started !== null : !media.paused);
  const time = () =>
    preview
      ? position + (started === null ? 0 : (performance.now() - started) / 1000)
      : media.currentTime;
  const format = (seconds) =>
    [Math.floor(seconds / 60), Math.floor(seconds % 60)]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');

  function render() {
    cancelAnimationFrame(frame);
    const end = duration();
    const now = Math.min(end, time());
    if (preview && now >= end) {
      started = null;
      position = end;
    }
    timeline.value = now;
    // The slider moves every frame, but its accessible label changes only once per second.
    const second = Math.floor(now);
    if (displayedSecond !== second || displayedDuration !== end) {
      displayedSecond = second;
      displayedDuration = end;
      const label = format(second) + ' / ' + format(end);
      clock.value = label;
      timeline.setAttribute('aria-valuetext', label);
    }
    if (!win.hidden && playing()) frame = requestAnimationFrame(render);
  }

  function play() {
    if (playing() || !duration()) return;
    if (time() >= duration()) seek(0);
    if (preview) started = performance.now();
    else media.play().catch(render);
    render();
  }

  function pause() {
    if (preview) {
      position = time();
      started = null;
    } else media.pause();
    render();
  }

  function seek(seconds) {
    const next = Math.max(0, Math.min(duration(), seconds));
    if (preview) {
      position = next;
      if (playing()) started = performance.now();
    } else if (media.readyState) media.currentTime = next;
    render();
  }

  function stop() {
    pause();
    seek(0);
  }
  function toggle() {
    if (playing()) pause();
    else play();
  }
  function setVolume() {
    media.volume = volume.valueAsNumber / 100;
    media.muted = media.volume === 0;
    volume.setAttribute('aria-valuetext', volume.value + ' %');
  }
  function syncDuration() {
    timeline.max = duration();
    render();
  }

  const controls = {
    play,
    pause,
    stop,
    first: () => seek(0),
    last: () => seek(duration()),
    rewind: () => seek(time() - 5),
    forward: () => seek(time() + 5),
  };
  for (const button of win.querySelectorAll('[data-media]')) {
    button.addEventListener('click', controls[button.dataset.media]);
  }
  media.addEventListener('click', toggle);
  timeline.addEventListener('input', () => seek(timeline.valueAsNumber));
  volume.addEventListener('input', setVolume);
  win.addEventListener('windowclose', stop);
  win.addEventListener('keydown', (e) => {
    if (e.target.closest('button, .titlebar, .volume')) return;
    const action = { ArrowLeft: controls.rewind, ArrowRight: controls.forward, ' ': toggle }[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  });
  media.addEventListener('durationchange', syncDuration);
  for (const type of ['play', 'pause', 'ended', 'seeked']) media.addEventListener(type, render);
  // Resume drawing on restore without redrawing a minimized window.
  new MutationObserver(render).observe(win, { attributes: true, attributeFilter: ['hidden'] });
  syncDuration();
  setVolume();
}
