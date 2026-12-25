const assert = require('node:assert/strict');

module.exports = async function checkPlayer(page, action) {
  const icon = page.locator('.shortcut[aria-controls="video"]');
  const player = page.locator('#video');
  const task = page.locator('.tasks [aria-controls="video"]');
  const control = (key) => action(player.locator('[data-media="' + key + '"]'));
  const windowAction = (key) => action(player.locator('[data-action="' + key + '"]'));
  const seek = player.locator('.timeline input');
  const time = async () => Number(await seek.inputValue());
  const volume = player.locator('.volume');
  const waitForPlay = () =>
    page.waitForFunction(() => document.querySelector('.timeline input').valueAsNumber > 0.1);

  assert(await player.isHidden());
  await action(icon);
  await player.waitFor({ state: 'visible' });
  assert.equal(await task.count(), 1);
  assert.equal(await time(), 0);
  const original = await player.boundingBox();
  assert(
    await player.evaluate(
      (el) =>
        el.scrollHeight <= el.clientHeight + 1 &&
        el.querySelector('video').clientHeight > 50 &&
        [...el.querySelectorAll('svg')].every((svg) => svg.getBBox().width > 0)
    )
  );
  await control('play');
  await waitForPlay();
  await control('pause');
  const paused = await time();
  await page.waitForTimeout(120);
  assert.equal(await time(), paused);
  await control('forward');
  assert(Math.abs((await time()) - paused - 5) < 0.02);
  await control('rewind');
  assert(Math.abs((await time()) - paused) < 0.02);
  await control('last');
  assert.equal(await time(), Number(await seek.getAttribute('max')));
  await control('first');
  assert.equal(await time(), 0);
  await action(seek);
  assert(Math.abs((await time()) - Number(await seek.getAttribute('max')) / 2) < 0.3);
  await volume.focus();
  await page.keyboard.press('End');
  assert.equal(await player.locator('video').evaluate((el) => el.volume), 1);
  await page.keyboard.press('Home');
  assert(await player.locator('video').evaluate((el) => el.muted));
  await control('stop');
  assert.equal(await time(), 0);
  await windowAction('maximize');
  assert.deepEqual(await player.boundingBox(), await page.locator('.desktop').boundingBox());
  await windowAction('minimize');
  await player.waitFor({ state: 'hidden' });
  await action(task);
  await page.waitForSelector('#video:not([inert])');
  assert.deepEqual(await player.boundingBox(), await page.locator('.desktop').boundingBox());
  await windowAction('maximize');
  assert.deepEqual(await player.boundingBox(), original);
  await control('play');
  await waitForPlay();
  await windowAction('close');
  assert(await player.isHidden());
  assert.equal(await task.count(), 0);
  await action(icon);
  assert.equal(await time(), 0);
  await windowAction('close');
};
