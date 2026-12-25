const assert = require('node:assert/strict');

const motions = {
  school_hat: ['swing'],
  youtube: ['press', 'switch-symbol'],
  globe: [],
  paper_picture: ['draw'],
};

module.exports = async function checkIcons(page, touch, reduced) {
  const panel = page.locator('.shortcuts');
  const icons = panel.locator('.shortcut');
  const active = panel.locator('[data-active]');
  const names = Object.keys(motions);
  assert.deepEqual(await icons.evaluateAll((list) => list.map((el) => el.dataset.icon)), names);
  assert.deepEqual(await panel.locator('.caption').allTextContents(), [
    'Školní projekty',
    'Video',
    'Hello World',
    'Grafika',
  ]);
  assert.equal(await panel.locator('svg').count(), 3);
  assert.equal(await panel.locator('img').count(), 1);
  assert(await page.evaluate(() => document.fonts.check('600 18px "Pixelify Sans"', 'Školní projekty')));
  const labelStyle = (el) => {
    const { backgroundColor, color, boxShadow, textShadow, outlineStyle } = getComputedStyle(el);
    return [backgroundColor, color, boxShadow, textShadow, outlineStyle];
  };
  const speaker = await page.locator('.sound-toggle').boundingBox();
  const bar = await page.locator('.taskbar').boundingBox();
  const hand = await page.locator('.sound-toggle').evaluate((el) => getComputedStyle(el).cursor);
  assert.match(hand, /hand_pointer\.png/);
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  let previous;
  for (const [i, name] of names.entries()) {
    const icon = icons.nth(i);
    const label = icon.locator('.caption');
    const before = await label.boundingBox();
    const style = await label.evaluate(labelStyle);
    const box = await icon.boundingBox();
    assert(box.y >= speaker.y + speaker.height || box.x >= speaker.x + speaker.width);
    assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    assert(box.y + box.height <= bar.y && before.width <= box.width);
    if (previous) assert(previous.x < box.x || previous.y < box.y);
    previous = box;
    assert.equal(await label.evaluate((el) => getComputedStyle(el).cursor), hand);
    assert.equal(await icon.evaluate((el) => getComputedStyle(el).cursor), hand);
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
      });
    } else {
      await page.mouse.move(before.x + 5, before.y + 4);
    }
    await panel.locator('[data-icon="' + name + '"][data-active]').waitFor();
    assert.equal(await active.count(), 1);
    const animations = await icon.evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSAnimation)
        .map((a) => a.animationName)
    );
    if (reduced) assert.deepEqual(animations, []);
    else {
      for (const motion of ['levitate', ...motions[name]]) assert(animations.includes(motion), motion);
      if (name === 'globe') assert.equal(await icon.locator('canvas').count(), 1);
      if (name === 'youtube') {
        const symbols = await icon.locator('.video-key').evaluate((key) => {
          const animations = key.getAnimations({ subtree: true });
          return [0.19, 0.21, 0.69, 0.71].map((progress) => {
            for (const a of animations) {
              a.pause();
              a.currentTime = a.effect.getTiming().duration * progress;
            }
            return [...key.children].map((path) => getComputedStyle(path).visibility === 'visible');
          });
        });
        assert.deepEqual(symbols, [
          [true, false],
          [false, true],
          [false, true],
          [true, false],
        ]);
      }
    }
    assert.deepEqual(await label.boundingBox(), before);
    assert.deepEqual(await label.evaluate(labelStyle), style);
    if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  }
  if (touch) {
    await cdp.detach();
  } else {
    // Re-enter while the return animations of the previous pass are still alive.
    for (let i = 0; i < 16; i++) {
      const box = await icons.nth(i % names.length).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    }
    await page.mouse.move(2, 2);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert(await icons.first().evaluate((el) => el.matches(':focus-visible.running')));
    await page.keyboard.press('Shift+Tab');
  }
  await page.waitForFunction(() => {
    const grid = document.querySelector('.shortcuts');
    return !grid.querySelector('[data-active]') && !grid.getAnimations({ subtree: true }).length;
  });
  assert.equal(await page.locator('.tasks button').count(), 0);
  await checkDrag(page, touch);
};

async function checkDrag(page, touch) {
  const globe = page.locator('[data-icon="globe"]');
  const start = await globe.boundingBox();
  const x = Math.round(start.x + start.width / 2 - 9);
  const y = Math.round(start.y + start.height / 2 - 7);
  const dx = Math.floor(page.viewportSize().width - start.x - start.width) - 6;
  const dy =
    Math.floor((await page.locator('.desktop').boundingBox()).height - start.y - start.height) - 8;
  const cdp = touch && (await page.context().newCDPSession(page));
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  if (touch) {
    await send('touchStart', { x, y });
    await send('touchMove', { x: x + dx, y: y + dy });
    await send('touchEnd');
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 2, y + 1);
    assert.deepEqual(await globe.boundingBox(), start);
    await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  }
  const moved = await globe.boundingBox();
  assert(
    Math.abs(moved.x - start.x - dx) < 1 && Math.abs(moved.y - start.y - dy) < 1,
    JSON.stringify({ moved, start, dx, dy })
  );
  assert.equal(await page.locator('.tasks button, .shortcut[data-dragging]').count(), 0);
}
