export function setupSound(screenElement) {
  const soundToggle = screenElement.querySelector('.sound-toggle');
  const muteKey = 'portfolio.clickMuted';
  let muted = false;
  let context;
  let output;
  let sample;

  try {
    muted = localStorage.getItem(muteKey) === 'true';
  } catch {
    /* Storage is optional in private browsing. */
  }

  function updateSound() {
    soundToggle.setAttribute('aria-pressed', String(!muted));
    soundToggle.title = muted ? 'Zapnout zvuk' : 'Ztlumit zvuk';
    if (output) output.gain.value = muted ? 0 : 1;
  }

  updateSound();
  soundToggle.addEventListener('click', () => {
    muted = !muted;
    updateSound();
    try {
      localStorage.setItem(muteKey, String(muted));
    } catch {
      /* The toggle still works for the current page. */
    }
  });

  // Fetch once, then unlock the audio device with the first user gesture.
  // Separate sources share one decoded sample, so rapid clicks can overlap.
  const clickFile = fetch('./assets/click.mp3')
    .then((response) => response.arrayBuffer())
    .catch(() => null);

  async function playClick() {
    if (muted || !window.AudioContext) return;
    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.connect(context.destination);
        sample = clickFile.then((bytes) => bytes && context.decodeAudioData(bytes));
      }
      const [buffer] = await Promise.all([sample, context.resume()]);
      if (!buffer || muted) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.start();
    } catch {
      /* The desktop remains usable if the browser blocks audio. */
    }
  }

  screenElement.addEventListener('click', playClick);
  screenElement.addEventListener('auxclick', playClick);
}
