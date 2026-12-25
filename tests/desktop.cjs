// Run against the local server or the published Pages subdirectory. No test code ships.
const assert = require('node:assert/strict');
const checkIcons = require('./icons.cjs');
const checkPlayer = require('./player.cjs');
const { chromium } = require('playwright-core');

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const sizes = [
  [1920, 1080],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [360, 800],
];

async function checkManual(page, win, action) {
  const reader = win.locator('.reader');
  const rail = win.locator('.gallery-rail');
  const thumb = rail.locator('.scroll-thumb');
  const top = () => reader.evaluate((el) => el.scrollTop);
  await action(win.locator('[data-project="classic-fitness"]'));
  const glass = win.locator('.crt');
  assert(await glass.isVisible());
  assert.deepEqual(await glass.boundingBox(), await win.boundingBox());
  assert(
    await reader.evaluate((el) => {
      const overlay = el.closest('.gallery').querySelector('.crt');
      const styles = getComputedStyle(el);
      return (
        styles.backgroundColor === 'rgba(0, 0, 0, 0)' &&
        Number(styles.zIndex) > Number(getComputedStyle(overlay).zIndex)
      );
    })
  );
  assert.equal(await reader.locator('.reader-page').count(), 17);
  const labels = await win.locator('.page-picker option').allTextContents();
  assert.deepEqual(labels.slice(9), [
    '10. Barlow',
    '11. Permanentka',
    '12. Vizualizace permanentky',
    '13. Instagram',
    '14. Tričko a lahev',
    '15. Animace – rotace znaku',
    '16. Animace – písmena a koruna',
    '17. Tiráž',
  ]);
  assert.equal(await win.locator('.page-picker span').textContent(), '1 / 17');
  const cover = reader.locator('img').first();
  assert.match(await cover.evaluate((img) => new URL(img.src).pathname), /\/01\.avif$/);
  assert.equal(
    await cover.evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth;
    }),
    1800
  );
  assert(
    await reader
      .locator('video')
      .evaluateAll(
        (videos) =>
          videos.length === 2 && videos.every((v) => !v.src && v.loop && v.muted && v.playsInline)
      )
  );
  const initial = await thumb.boundingBox();
  await action(rail.getByLabel('Posunout dolů'));
  assert((await top()) > 0);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  assert((await top()) > 0);
  await page.keyboard.press('ArrowUp');
  assert.equal(await top(), 0);
  if (page.viewportSize().width === 1366) {
    const x = initial.x + initial.width / 2;
    await page.mouse.move(x, initial.y + 8);
    await page.mouse.down();
    await page.mouse.move(x - 80, initial.y + 205);
    await page.mouse.up();
    assert((await top()) > 500);
  }
  for (const index of [14, 15]) {
    await win.locator('.page-picker select').selectOption({ index });
    await page.waitForFunction(
      (i) => {
        const v = document.querySelectorAll('#graphics video')[i];
        return v.currentTime > 0 && !v.paused && v.videoWidth === 1800;
      },
      index - 14,
      { timeout: 15000 }
    );
    assert.equal(await win.locator('.page-picker span').textContent(), index + 1 + ' / 17');
    assert((await thumb.boundingBox()).y > initial.y + 100);
  }
  await action(win.locator('.page-next'));
  assert.equal(await win.locator('.page-picker span').textContent(), '17 / 17');
  assert(await win.locator('.page-next').isDisabled());
  await action(win.locator('.projects-back'));
  assert(await page.locator('.screen > .crt').isVisible());
  assert.equal(await reader.locator('video').count(), 0);
  assert(await win.locator('.project-grid').isVisible());
}

// Exercise the grid before there are enough published projects to fill a screen.
async function checkLongGrid(page, win, action) {
  await win.locator('.project-grid').evaluate((grid) => {
    for (let i = 0; i < 24; i++) {
      const card = grid.firstElementChild.cloneNode(true);
      card.dataset.testCopy = '';
      grid.append(card);
    }
  });
  const rail = win.locator('.gallery-rail');
  await rail.locator('[aria-disabled="false"]').waitFor();
  await action(rail.getByLabel('Posunout dolů'));
  assert(await win.locator('.window-body').evaluate((el) => el.scrollTop > 0));
  await page.keyboard.press('End');
  await rail.locator('[aria-valuenow="100"]').waitFor();
  // Leave the grid scrolled down for the close/reopen check.
}

async function checkGalleries(page, action) {
  const desktop = page.locator('.desktop');
  const before = await desktop.boundingBox();
  const screen = await page.locator('.screen').boundingBox();
  const taskbar = page.locator('.taskbar');
  const leave = page.locator('.leave');
  for (const [icon, name] of [
    ['school_hat', 'Školní projekty'],
    ['paper_picture', 'Grafika'],
  ]) {
    const shortcut = page.locator(`[data-icon="${icon}"]`);
    const id = await shortcut.getAttribute('aria-controls');
    const win = page.locator('#' + id);
    for (let attempt = 0; attempt < 2; attempt++) {
      await action(shortcut);
      assert(await page.getByRole('dialog', { name, exact: true }).isVisible());
      assert.deepEqual(await win.boundingBox(), screen);
      assert((await taskbar.isHidden()) && (await leave.isHidden()));
      const sheet = await win.locator('.window-body').boundingBox();
      assert(sheet.width >= screen.width - 48 && sheet.height >= screen.height - 94);
      assert.equal(await win.locator('.titlebar button').count(), 1);
      assert.equal(await win.locator('.gallery-menu').count(), 0);
      assert.equal(await win.locator('.window-body').evaluate((el) => el.scrollTop), 0);
      assert(
        await win
          .locator('.scroll-track')
          .evaluate(
            (track) =>
              Math.abs(
                track.firstElementChild.getBoundingClientRect().top - track.getBoundingClientRect().top
              ) < 1
          )
      );
      assert(
        await win.locator('svg').evaluateAll((nodes) => nodes.every((svg) => svg.getBBox().width > 0))
      );
      if (id === 'graphics' && !attempt) {
        await win
          .locator('.project img')
          .first()
          .evaluate((img) => img.decode());
        if ([1366, 390].includes(page.viewportSize().width)) {
          await checkManual(page, win, action);
          await checkLongGrid(page, win, action);
        }
      }
      if (attempt)
        await win
          .locator('[data-test-copy]')
          .evaluateAll((cards) => cards.forEach((card) => card.remove()));
      await action(win.getByRole('button', { name: 'Zavřít' }));
      assert.deepEqual(await desktop.boundingBox(), before);
      assert((await taskbar.isVisible()) && (await leave.isVisible()));
      assert.equal(await page.locator('.tasks button').count(), 0);
    }
  }
}

async function check(browser, width, height) {
  const touch = width <= 1024;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: width === 360 ? 'reduce' : 'no-preference',
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (r) => {
    if (r.status() >= 400) {
      console.error(r.status(), r.url());
      errors.push(r.url());
    }
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.setDefaultTimeout(7000);
  const globe = page.locator('[data-icon="globe"]');
  const win = page.locator('#welcome');
  const bar = win.locator('.titlebar');
  const task = page.locator('.tasks button');
  const sound = page.locator('.sound-toggle');
  const action = (locator) => (touch ? locator.tap() : locator.click());
  const monitor = page.locator('.monitor');
  const ready = async () => {
    await action(monitor);
    await page.waitForSelector('[data-view="desktop"] .screen:not([inert])', { timeout: 15000 });
    assert(await page.locator('.leave').isVisible());
    assert.equal(
      await page.locator('.leave').evaluate((el) => getComputedStyle(el).color),
      'rgb(218, 217, 220)'
    );
  };
  const bounds = async () => {
    const w = await win.boundingBox();
    const d = await page.locator('.desktop').boundingBox();
    const t = await page.locator('.taskbar').boundingBox();
    assert(w.x >= d.x && w.y >= d.y && w.x + w.width <= d.x + d.width);
    assert(w.y + w.height <= t.y && t.y + t.height <= page.viewportSize().height);
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight
      )
    );
    return w;
  };

  const res = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  assert.equal(res.status(), 200);
  assert(await page.locator('.screen').isHidden());
  assert(await monitor.isVisible());
  const hints = () =>
    page
      .locator('.monitor, .paper')
      .evaluateAll((nodes) => nodes.map((el) => getComputedStyle(el, '::before').content !== 'none'));
  assert.deepEqual(await hints(), [true, true]);
  const paperFirst = width === 360 || width === 1366;
  if (width === 1366 || width === 1024) {
    const lamp = page.getByRole('button', { name: 'Stolní lampa' });
    const lid = page.locator('.lid'),
      disc = page.locator('.vinyl');
    const camera = page.locator('.camera'),
      keys = page.locator('.keys');
    assert(
      await page
        .locator('.props button')
        .evaluateAll((nodes) =>
          nodes.every((el) => !el.textContent && getComputedStyle(el).outlineStyle === 'none')
        )
    );
    assert.equal(await lamp.getAttribute('aria-pressed'), 'false');
    await action(lamp);
    assert.equal(await lamp.getAttribute('aria-pressed'), 'true');
    await camera.evaluate((el) =>
      el.addEventListener(
        'animationstart',
        (event) => {
          el.dataset.animation = event.animationName;
        },
        { once: true }
      )
    );
    await action(camera);
    await page.waitForSelector('.camera[data-animation="camera-flash"]');
    await action(keys);
    await page.waitForFunction(() => document.querySelector('.keys').style.getPropertyValue('--key-w'));
    await action(disc);
    assert.equal(await disc.getAttribute('aria-pressed'), 'true');
    // Both renderers must spin the clipped decoration independently of WebGL.
    const rotation = () => disc.evaluate((el) => getComputedStyle(el, '::before').animationPlayState);
    assert.match(await disc.evaluate((el) => getComputedStyle(el).clipPath), /^circle\(/);
    assert.equal(await rotation(), 'running');
    const toggleLid = () => (touch ? lid.tap({ timeout: 15000 }) : lid.click({ timeout: 15000 }));
    await toggleLid();
    assert.equal(await lid.getAttribute('aria-expanded'), 'false');
    assert(await disc.evaluate((el) => el.inert));
    await page.waitForTimeout(650);
    await page.waitForSelector('.vinyl[data-covered]');
    assert.equal(await disc.evaluate((el) => getComputedStyle(el, '::before').visibility), 'hidden');
    await toggleLid();
    assert.equal(await lid.getAttribute('aria-expanded'), 'true');
    assert.equal(await disc.getAttribute('aria-pressed'), 'true');
    await page.waitForTimeout(650);
    await page.waitForSelector('.vinyl:not([data-covered])');
    assert.equal(await rotation(), 'running');
    await action(disc);
    assert.equal(await disc.getAttribute('aria-pressed'), 'false');
    assert.equal(await rotation(), 'paused');
    assert.equal(await lamp.getAttribute('aria-pressed'), 'true');
    await action(lamp);
    assert.equal(await lamp.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('body').getAttribute('data-view'), 'room');
  }
  if (paperFirst) {
    const paper = page.locator('.paper');
    assert(await paper.evaluate((el) => el.offsetHeight > el.offsetWidth));
    if (!touch) {
      await paper.hover();
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.paper .interaction-label')).opacity === '1'
      );
      assert(
        await paper.evaluate((el) => {
          const style = getComputedStyle(el);
          return (
            style.outlineStyle === 'none' &&
            (style.boxShadow === 'none' || style.boxShadow.includes('inset'))
          );
        })
      );
    }
    await action(paper);
    await page.waitForSelector('[data-view="paper"] #about', { timeout: 15000 });
    assert.equal(await page.locator('#about').textContent(), '');
    if (touch) await action(page.locator('#about'));
    else await page.keyboard.press('Escape');
    await page.waitForSelector('[data-view="room"] .monitor', { timeout: 15000 });
  }
  assert.deepEqual(await hints(), [true, !paperFirst]);
  assert.match(await monitor.evaluate((el) => getComputedStyle(el).cursor), /dot\.svg/);
  if (!touch) {
    await monitor.hover();
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('.interaction-label')).opacity === '1'
    );
    assert(await page.evaluate(() => document.fonts.check('55px "Tereza Hand"')));
  }
  await ready();
  assert(
    await page.evaluate(
      () =>
        document.fonts.check('30px "World Pixel"') &&
        [...document.images].every(
          (img) => img.loading === 'lazy' || (img.complete && img.naturalWidth > 0)
        )
    )
  );
  assert(await win.isHidden());
  assert.equal(await task.count(), 0);
  await checkIcons(page, touch, width === 360);
  await checkGalleries(page, action);
  await action(globe);
  await win.waitFor({ state: 'visible' });
  assert.equal(await task.count(), 1);
  const start = await bounds();
  const desk = await page.locator('.desktop').boundingBox();
  assert(Math.abs(start.x * 2 + start.width - desk.width) <= 1);
  assert(Math.abs(start.y * 2 + start.height - desk.height) <= 1);
  assert.equal(await task.getAttribute('aria-pressed'), 'true');
  assert.equal(await win.locator('.greeting p').textContent(), 'Hello world!');
  assert.equal(await win.locator('.greeting button').textContent(), 'Hello!');
  if (width === 360) assert.equal(await page.evaluate(() => document.getAnimations().length), 0);

  assert.equal(await sound.getAttribute('aria-pressed'), 'true');
  await action(sound);
  assert(await sound.locator('img[src$="sound_off.svg"]').isVisible());

  const handle = await bar.boundingBox();
  const x = Math.round(handle.x + 29),
    y = Math.round(handle.y + 14);
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', { x, y });
    await page.waitForTimeout(100);
    for (let step = 1; step <= 4; step++) {
      await send('touchMove', { x: x + 2 * step, y: y + 14 * step });
    }
    await send('touchMove', { x: x + 12, y: y + 71 });
    await page.waitForTimeout(120);
    await send('touchEnd');
    await cdp.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    assert.deepEqual(await win.boundingBox(), start);
    await page.mouse.move(x + 12, y + 71);
    await page.mouse.up();
  }
  const moved = await bounds();
  assert.equal(moved.x, start.x + 12);
  assert.equal(moved.y, start.y + 71);

  if (touch) await action(page.locator('.leave'));
  else await page.keyboard.press('Escape');
  await page.waitForSelector('[data-view="room"].ready .monitor', { timeout: 15000 });
  assert.deepEqual(await hints(), [false, !paperFirst]);
  assert(await page.locator('.projection[inert]').isVisible());
  assert(await win.isVisible());
  assert(await page.locator('.leave').isHidden());
  await ready();
  assert.deepEqual(await bounds(), moved);
  assert.equal(await page.locator('.power').count(), 0);

  if (!touch) {
    // The titlebar may capture the pointer, but its controls and the body must not.
    for (const selector of ['.greeting p', '.minimize', '.close']) {
      const target = await win.locator(selector).boundingBox();
      await page.mouse.move(target.x + 10, target.y + 10);
      await page.mouse.down();
      await page.mouse.move(target.x - 100, target.y + 90);
      await page.mouse.up();
      assert.deepEqual(await bounds(), moved);
    }

    await page.mouse.move(x + 12, y + 71);
    await page.mouse.down();
    await page.mouse.move(width + 300, height + 300);
    const edge = await bounds();
    assert(desk.height - edge.y - edge.height < 1);
    assert(desk.width - edge.x - edge.width < 1);
    await page.mouse.move(x + 12, y + 71);
    await page.mouse.up();
    assert.deepEqual(await bounds(), moved);
  }
  await action(win.locator('.minimize'));
  await win.waitFor({ state: 'hidden' });
  assert.equal(await task.getAttribute('aria-pressed'), 'false');
  await action(task);
  await page.waitForSelector('#welcome:not([inert])');
  assert.deepEqual(await bounds(), moved);

  await action(task);
  await win.waitFor({ state: 'hidden' });
  await action(globe);
  await page.waitForSelector('#welcome:not([inert])');
  assert.deepEqual(await bounds(), moved);
  assert.equal(await task.count(), 1);

  if (!touch) {
    // Drag the window over the first icon and check the actual hit target.
    await page.mouse.move(x + 12, y + 71);
    await page.mouse.down();
    await page.mouse.move(30, 18);
    await page.mouse.up();
    await page.mouse.move(60, 110);
    assert(await page.evaluate(() => !!document.elementFromPoint(60, 110).closest('#welcome')));
    assert.equal(await page.locator('.shortcut.running').count(), 0);
  }
  await page.setViewportSize({ width: height, height: width });
  await page.waitForFunction(() => {
    const w = document.querySelector('#welcome').getBoundingClientRect();
    return (
      w.right <= innerWidth && w.bottom <= document.querySelector('.taskbar').getBoundingClientRect().top
    );
  });
  await bounds();
  await action(win.locator('.close'));
  await win.waitFor({ state: 'hidden' });
  assert.equal(await task.count(), 0);

  await action(globe);
  await win.waitFor({ state: 'visible' });
  assert.equal(await task.count(), 1);
  await page.reload();
  await ready();
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  await action(sound);
  assert(await sound.locator('img[src$="sound_on.svg"]').isVisible());
  await action(globe);
  await action(win.locator('.greeting button'));
  await win.waitFor({ state: 'hidden' });
  assert.equal(await task.count(), 0);
  await checkPlayer(page, action);
  const startButton = page.locator('.start-mark');
  const command = async (name) => {
    await action(startButton);
    await action(page.locator('[data-command="' + name + '"]'));
  };
  await action(startButton);
  await page.keyboard.press('Escape');
  assert(await page.locator('#start-menu').isHidden());
  await command('credits');
  assert(await page.locator('#credits').isVisible());
  const sources = page.locator('#credits li .source');
  assert.equal(await sources.count(), 25);
  const modelLinks = await sources.evaluateAll((links) => links.map((a) => a.href));
  assert.equal(new Set(modelLinks).size, 25);
  if (width === 1366) {
    const credits = await page.request.get(
      await page.locator('link[rel="author"]').evaluate((el) => el.href)
    );
    assert(credits.ok());
    const text = await credits.text();
    for (const link of modelLinks) assert(text.includes(link), link);
  }
  for (const title of ['Pokémon Cards', 'Soda & Energy Drink Pack', 'Valorant Chibi', 'Lego Ninjago']) {
    assert.match(
      await sources.filter({ hasText: title }).getAttribute('href'),
      /^https:\/\/sketchfab\.com\/3d-models\//
    );
  }
  for (const [title, id] of [
    ['Retro Table Lamp', 'oEqsp'],
    ['Hook Rack Hanger', 'pxxOA'],
    ['bag made by untying a coat', 'orFQU'],
    ['Climbing shoe: OCUN', '6Xnrw'],
    ['Carabiner', 'pv7NV'],
    ['Gaming chair', 'oE8u7'],
    ['Desktop Computer', 'oLMFq'],
  ]) {
    assert.equal(await sources.filter({ hasText: title }).getAttribute('href'), 'https://skfb.ly/' + id);
  }
  await sources.last().scrollIntoViewIfNeeded();
  assert(await sources.last().isVisible());
  if (width === 360 || width === 1366) {
    await command('restart');
    await page.waitForSelector('body.ready:not([data-switching]) .screen:not([inert])');
    assert.equal(await task.count(), 0);
    await command('off');
    await page.waitForSelector('body[data-view="room"]:not(.ready)', { timeout: 15000 });
    assert(await page.locator('.screen').isHidden());
  }
  if (width === 360) {
    // Reveal the right edge in one quick swipe. The very first tap must toggle the lamp.
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () => document.querySelector('.lamp').getBoundingClientRect().right > innerWidth
    );
    const cdp = await page.context().newCDPSession(page);
    const swipe = (type, x) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: x == null ? [] : [{ x, y: 110 }],
      });
    await swipe('touchStart', 330);
    for (const x of [270, 210, 150, 90, 30]) await swipe('touchMove', x);
    await swipe('touchEnd');
    await cdp.detach();
    const lamp = page.locator('.lamp');
    await page.waitForFunction(
      () => document.querySelector('.lamp').getBoundingClientRect().right <= innerWidth
    );
    await action(lamp);
    assert.equal(await lamp.getAttribute('aria-pressed'), 'true');
  }
  assert.deepEqual(errors, []);
  console.log('Passed', width, height, touch ? 'touch' : 'mouse');
  await page.close();
}

async function run() {
  const browser = await chromium.launch(
    process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' }
  );
  try {
    for (const [width, height] of sizes) await check(browser, width, height);
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
