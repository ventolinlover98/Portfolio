// One manager per desktop. Each window owns its last position, including while hidden.
class WindowManager {
  #desktop;
  #tasks;
  #windows = new Map();
  #active;
  #drag;
  #sizes;

  constructor(desktop, tasks) {
    this.#desktop = desktop;
    this.#tasks = tasks;
    this.#sizes = new ResizeObserver(() => {
      for (const win of this.#windows.values()) {
        if (!win.el.hidden) this.#layout(win);
      }
    });
    this.#sizes.observe(desktop);
    for (const el of desktop.querySelectorAll('.window')) this.open(el);

    window.addEventListener('blur', () => this.#stopDrag());
  }

  open(el) {
    if (this.#windows.has(el)) {
      this.#activate(this.#windows.get(el));
      return;
    }
    const bar = el.querySelector('.titlebar');
    const task = document.createElement('button');
    task.type = 'button';
    task.textContent = el.dataset.task || bar.querySelector('h1').textContent;
    task.setAttribute('aria-controls', el.id);
    this.#tasks.append(task);

    const win = { el, bar, task, position: null, listeners: new AbortController() };
    const options = { signal: win.listeners.signal };
    this.#windows.set(el, win);
    this.#sizes.observe(el);
    this.#activate(win);

    task.addEventListener('click', () => {
      if (this.#active === win) this.#hide(win);
      else {
        this.#activate(win);
        bar.focus({ preventScroll: true });
      }
    }, options);

    el.addEventListener('click', event => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'minimize' || action === 'close') this.#hide(win, action === 'close');
    }, options);
    el.addEventListener('pointerdown', () => this.#activate(win), { ...options, capture: true });
    el.addEventListener('focusin', () => this.#activate(win), options);

    bar.addEventListener('keydown', event => {
      if (event.target !== bar) return;
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!delta) return;
      event.preventDefault();
      const step = event.shiftKey ? 1 : 10;
      this.#place(win, win.x + delta[0] * step, win.y + delta[1] * step);
    }, options);

    bar.addEventListener('pointerdown', event => this.#startDrag(event, win), options);
    bar.addEventListener('pointermove', event => this.#move(event), options);
    // A quick drag can otherwise be classified as a fling and swallow the next tap.
    bar.addEventListener('touchmove', event => {
      if (event.cancelable && this.#drag?.win === win) event.preventDefault();
    }, { ...options, passive: false });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      bar.addEventListener(type, event => {
        if (event.pointerId === this.#drag?.id) this.#stopDrag();
      }, options);
    }
  }

  #activate(win) {
    if (this.#active === win) return;
    this.#active = win;
    if (win) {
      win.el.hidden = false;
      this.#layout(win);
      // Keep stacking order independent of the keyboard tab order.
      this.#windows.delete(win.el);
      this.#windows.set(win.el, win);
    }
    let layer = 0;
    for (const item of this.#windows.values()) {
      item.el.style.zIndex = ++layer;
      item.el.toggleAttribute('data-active', item === win);
      item.task.setAttribute('aria-pressed', String(item === win));
    }
  }

  #hide(win, close = false) {
    if (win === this.#drag?.win) this.#stopDrag();
    win.el.hidden = true;
    if (close) {
      win.listeners.abort();
      this.#sizes.unobserve(win.el);
      this.#windows.delete(win.el);
      win.task.remove();
    }
    const next = [...this.#windows.values()].reverse().find(item => !item.el.hidden);
    this.#activate(next);
    const target = close ? next?.bar || this.#tasks.lastElementChild : win.task;
    target?.focus({ preventScroll: true });
  }

  #layout(win) {
    // Read geometry on resize and restore, never inside the pointermove loop.
    const desk = this.#desktop.getBoundingClientRect();
    const box = win.el.getBoundingClientRect();
    win.maxX = Math.max(0, Math.floor(desk.width - box.width));
    win.maxY = Math.max(0, Math.floor(desk.height - box.height));
    const pos = win.position;
    this.#place(win, pos?.x ?? win.maxX / 2, pos?.y ?? win.maxY / 2, !!pos);
  }

  #place(win, x, y, remember = true) {
    win.x = Math.min(win.maxX, Math.max(0, Math.round(x)));
    win.y = Math.min(win.maxY, Math.max(0, Math.round(y)));
    if (remember) win.position = { x: win.x, y: win.y };
    win.el.style.setProperty('--x', win.x + 'px');
    win.el.style.setProperty('--y', win.y + 'px');
  }

  #startDrag(event, win) {
    if (this.#drag || !event.isPrimary || event.button !== 0 ||
        event.target.closest('button, a, input, select, textarea, [data-no-drag]')) return;

    const { pointerId, clientX, clientY } = event;
    win.bar.setPointerCapture(pointerId);
    this.#drag = { win, id: pointerId, offsetX: clientX - win.x, offsetY: clientY - win.y };
    win.el.toggleAttribute('data-dragging', true);
    document.body.classList.add('dragging');
    if (event.pointerType === 'mouse') event.preventDefault();
  }

  #move(event) {
    if (event.pointerId !== this.#drag?.id) return;
    if (!(event.buttons & 1)) return this.#stopDrag();
    const { win, offsetX, offsetY } = this.#drag;
    this.#place(win, event.clientX - offsetX, event.clientY - offsetY);
  }

  #stopDrag() {
    if (!this.#drag) return;
    const { win, id } = this.#drag;
    this.#drag = null;
    win.el.removeAttribute('data-dragging');
    document.body.classList.remove('dragging');
    if (win.bar.hasPointerCapture(id)) win.bar.releasePointerCapture(id);
  }
}
