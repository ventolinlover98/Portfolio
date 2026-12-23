const assert = require('node:assert/strict');

const motions = {
  brush: ['stroke', 'ink'],
  school_hat: ['swing'],
  coding: ['erase-right', 'erase-slash', 'erase-left', 'type'],
  youtube: ['tips', 'square'],
  globe: [],
  robot: ['work', 'steam'],
  paper_picture: ['draw']
};

module.exports = async function checkIcons(page, touch, reduced) {
  const panel = page.locator('.shortcuts');
  const icons = panel.locator('.shortcut');
  const active = panel.locator('[data-active]');
  const names = Object.keys(motions);
  assert.deepEqual(await icons.evaluateAll(list => list.map(el => el.dataset.icon)), names);
  assert.equal(await panel.locator('svg').count(), 6);
  assert.equal(await panel.locator('img').count(), 1);
  assert(await page.evaluate(() => document.fonts.check('600 18px "Pixelify Sans"', 'Kódování')));
  const speaker = await page.locator('.sound-toggle').boundingBox();
  const bar = await page.locator('.taskbar').boundingBox();
  const hand = await page.locator('.sound-toggle').evaluate(el => getComputedStyle(el).cursor);
  assert.match(hand, /hand_pointer\.png/);
  const cdp = touch ? await page.context().newCDPSession(page) : null;
  let previous;
  for (const [i, name] of names.entries()) {
    const icon = icons.nth(i);
    const label = icon.locator('.caption');
    const before = await label.boundingBox();
    const box = await icon.boundingBox();
    assert(box.y >= speaker.y + speaker.height || box.x >= speaker.x + speaker.width);
    assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    assert(box.y + box.height <= bar.y && before.width <= box.width);
    if (previous) assert(previous.x < box.x || previous.y < box.y);
    previous = box;
    assert.equal(await label.evaluate(el => getComputedStyle(el).cursor), hand);
    assert.equal(await icon.evaluate(el => getComputedStyle(el).cursor), hand);
    if (touch) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]
      });
    } else {
      await page.mouse.move(before.x + 5, before.y + 4);
    }
    await panel.locator('[data-icon="' + name + '"][data-active]').waitFor();
    assert.equal(await active.count(), 1);
    const animations = await icon.evaluate(el => el.getAnimations({ subtree: true })
      .filter(a => a instanceof CSSAnimation).map(a => a.animationName));
    if (reduced) assert.deepEqual(animations, []);
    else {
      for (const motion of ['levitate', ...motions[name]]) assert(animations.includes(motion), motion);
      if (name === 'globe') assert.equal(await icon.locator('canvas').count(), 1);
    }
    assert.deepEqual(await label.boundingBox(), before);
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
    assert(await icons.first().evaluate(el => el.matches(':focus-visible.running')));
    await page.keyboard.press('Shift+Tab');
  }
  await page.waitForFunction(() => {
    const grid = document.querySelector('.shortcuts');
    return !grid.querySelector('[data-active]') && !grid.getAnimations({ subtree: true }).length;
  });
  assert.equal(await page.locator('.tasks button').count(), 0);
};
