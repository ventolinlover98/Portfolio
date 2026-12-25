// One manager per desktop. Each window owns its last position, including while hidden.
export class WindowManager {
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
    for (const el of desktop.querySelectorAll('.window:not([hidden])')) this.open(el);

    window.addEventListener('blur', () => this.#stopDrag());
    window.addEventListener('desktop-leave', () => this.#stopDrag());
  }

  closeAll() {
    this.#stopDrag();
    for (const win of [...this.#windows.values()]) {
      if (win.motion) {
        win.motion.onfinish = null;
        win.motion.cancel();
        win.motion = null;
        win.el.inert = false;
      }
      this.#hide(win, true);
    }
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

    const win = {
      el,
      bar,
      task,
      position: null,
      minimized: false,
      motion: null,
      maximized: el.hasAttribute('data-maximized'),
      listeners: new AbortController(),
    };
    const options = { signal: win.listeners.signal };
    this.#windows.set(el, win);
    this.#sizes.observe(el);
    this.#activate(win);
    el.dispatchEvent(new Event('windowopen'));

    task.addEventListener(
      'click',
      () => {
        if (this.#active === win) this.#hide(win);
        else {
          this.#activate(win);
          bar.focus({ preventScroll: true });
        }
      },
      options
    );

    el.addEventListener(
      'click',
      (event) => {
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (action === 'minimize' || action === 'close') this.#hide(win, action === 'close');
        if (action === 'maximize') this.#maximize(win);
      },
      options
    );
    bar.addEventListener(
      'dblclick',
      (event) => {
        if (!event.target.closest('button')) this.#maximize(win);
      },
      options
    );
    el.addEventListener('pointerdown', () => this.#activate(win), { ...options, capture: true });
    el.addEventListener('focusin', () => this.#activate(win), options);

    bar.addEventListener(
      'keydown',
      (event) => {
        if (event.target !== bar || win.maximized) return;
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
          event.key
        ];
        if (!delta) return;
        event.preventDefault();
        const step = event.shiftKey ? 1 : 10;
        this.#place(win, win.x + delta[0] * step, win.y + delta[1] * step);
      },
      options
    );

    bar.addEventListener('pointerdown', (event) => this.#startDrag(event, win), options);
    bar.addEventListener('pointermove', (event) => this.#move(event), options);
    // A quick drag can otherwise be classified as a fling and swallow the next tap.
    bar.addEventListener(
      'touchmove',
      (event) => {
        if (event.cancelable && this.#drag?.win === win) event.preventDefault();
      },
      { ...options, passive: false }
    );
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      bar.addEventListener(
        type,
        (event) => {
          if (event.pointerId === this.#drag?.id) this.#stopDrag();
        },
        options
      );
    }
  }

  #maximize(win) {
    const button = win.bar.querySelector('[data-action="maximize"]');
    if (!button || win.motion) return;
    win.maximized = !win.maximized;
    win.el.toggleAttribute('data-maximized', win.maximized);
    button.setAttribute('aria-label', win.maximized ? 'Obnovit velikost' : 'Maximalizovat');
    if (!win.el.hidden) this.#layout(win);
  }

  #activate(win) {
    if (this.#active === win) return;
    this.#active = win;
    if (win) {
      win.el.hidden = false;
      this.#layout(win);
      if (win.minimized) this.#setMinimized(win, false);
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
    if (close) {
      win.el.hidden = true;
      win.el.removeAttribute('data-active');
      if (win.maximized) this.#maximize(win);
      win.el.dispatchEvent(new Event('windowclose'));
      win.listeners.abort();
      this.#sizes.unobserve(win.el);
      this.#windows.delete(win.el);
      win.task.remove();
    } else {
      this.#setMinimized(win, true);
    }
    const next = [...this.#windows.values()].reverse().find((item) => !item.minimized);
    this.#activate(next);
    const target = close ? next?.bar || this.#tasks.lastElementChild : win.task;
    target?.focus({ preventScroll: true });
  }

  #setMinimized(win, minimized) {
    win.minimized = minimized;
    const { el, task } = win;
    if (win.motion) {
      // Repeated clicks reverse the current movement without snapping to either end.
      win.motion.reverse();
      return;
    }
    if (!el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.hidden = minimized;
      return;
    }

    const box = el.getBoundingClientRect();
    const target = task.getBoundingClientRect();
    const dx = target.left + target.width / 2 - (box.left + box.width / 2);
    const dy = target.top + target.height / 2 - (box.top + box.height / 2);
    const sx = target.width / box.width;
    const sy = target.height / box.height;
    const frame = (progress, scaleX, scaleY) => ({
      transform: `translate(${win.x + dx * progress}px, ${win.y + dy * progress}px) scale(${scaleX}, ${scaleY})`,
    });

    // Narrow the window a little faster than it shortens as it slips behind the bar.
    el.inert = true;
    win.motion = el.animate(
      [frame(0, 1, 1), frame(0.5, 0.35 + 0.65 * sx, 0.58 + 0.42 * sy), frame(1, sx, sy)],
      {
        duration: 340,
        easing: 'cubic-bezier(.42, 0, .22, 1)',
        direction: minimized ? 'normal' : 'reverse',
        fill: 'both',
      }
    );
    win.motion.onfinish = () => {
      el.hidden = win.minimized;
      win.motion.cancel();
      win.motion = null;
      el.inert = false;
      if (!el.hidden) {
        this.#layout(win);
        if (document.activeElement === task) win.bar.focus({ preventScroll: true });
      }
    };
  }

  #layout(win) {
    // The animation's scaled bounds must never replace the saved window geometry.
    if (win.motion) return;
    // Maximized windows fill the desktop in CSS. No layout reads are necessary.
    if (win.maximized) {
      win.maxX = win.maxY = 0;
      this.#place(win, 0, 0, false);
      return;
    }
    // Read geometry on resize and restore, never inside the pointermove loop.
    // CSS sizes exclude the perspective transform when viewing the PC from afar.
    const desk = getComputedStyle(this.#desktop);
    const box = getComputedStyle(win.el);
    win.maxX = Math.max(0, Math.floor(parseFloat(desk.width) - parseFloat(box.width)));
    win.maxY = Math.max(0, Math.floor(parseFloat(desk.height) - parseFloat(box.height)));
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
    if (
      win.maximized ||
      this.#drag ||
      !event.isPrimary ||
      event.button !== 0 ||
      event.target.closest('button, a, input, select, textarea, [data-no-drag]')
    )
      return;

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
