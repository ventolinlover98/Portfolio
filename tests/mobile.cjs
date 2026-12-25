// node tests/mobile.cjs http://127.0.0.1:4173/ webkit
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('playwright-core');
const [, , url = 'http://127.0.0.1:4173/', engine = 'chromium'] = process.argv;

async function run() {
  const browserType = { chromium, firefox, webkit }[engine];
  assert(browserType, 'Choose chromium, firefox or webkit');
  const browser = await browserType.launch({
    executablePath: engine === 'chromium' ? process.env.CHROME_BIN : undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
      hasTouch: true,
      isMobile: engine !== 'firefox',
      reducedMotion: 'reduce',
    });
    const errors = [];
    const requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => requests.push(new URL(request.url()).pathname));
    await page.goto(url);
    // Both WebGL and the still fallback should allow entry into the desktop.
    await page.waitForFunction(
      () =>
        document.body.classList.contains('rendering') ||
        document.querySelector('.still img')?.naturalWidth > 0
    );
    assert(
      !requests.some((path) => path.includes('/classic-fitness/')),
      'Project requested in the room'
    );

    await page.locator('.monitor').tap();
    await page.waitForSelector('body[data-view="desktop"] .screen:not([inert])');
    await page.locator('.shortcut[aria-controls="graphics"]').tap();
    const card = page.locator('[data-project="classic-fitness"]');
    await card.locator('img').evaluate((image) => image.decode());
    await card.tap();
    const reader = page.locator('#project-reader');
    await reader
      .locator('img')
      .first()
      .evaluate((image) => image.decode());
    await page.locator('#graphics [aria-label="Posunout dolů"]').tap();
    await page.waitForFunction(() => document.querySelector('#project-reader').scrollTop > 0);

    await page.setViewportSize({ width: 800, height: 360 });
    await page.waitForFunction(
      () => innerWidth > innerHeight && document.querySelector('#project-reader').clientWidth > 600
    );
    await page.locator('#graphics .page-next').tap();
    await page.waitForFunction(
      () => document.querySelector('#graphics .page-picker select').selectedIndex > 0
    );
    await page.locator('#graphics .projects-back').tap();
    await card.waitFor();
    await page.locator('#graphics .close').tap();
    await page.keyboard.press('Escape');
    await page.waitForSelector('body[data-view="room"] .monitor');
    assert.deepEqual(errors, []);
    console.log('Passed touch and rotation smoke test:', engine);
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
