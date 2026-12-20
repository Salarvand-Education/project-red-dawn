import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// npm run build:standalone && node qa-red-dawn/steady-camera-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const server = createServer((request, response) => {
  const isPage = new URL(request.url, 'http://local').pathname === '/';
  response.writeHead(isPage ? 200 : 404, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  response.end(isPage ? html : null);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const saveKey = 'project-red-dawn:save:v1';
const settingsKey = 'project-red-dawn:settings:v1';
const profiles = [
  ['desktop', { viewport: { width: 1280, height: 720 } }],
  ['touch', { viewport: { width: 640, height: 300 }, screen: { width: 640, height: 300 }, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' }],
];
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [size, profile] of profiles) {
    if (process.env.RD_DESKTOP_ONLY === '1' && size !== 'desktop') continue;
    const context = await browser.newContext(profile);
    try {
      await context.addInitScript(key => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ pointerLock: false, shadows: false, mute: true }));
      }, settingsKey);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(10_000);
      const hit = locator => profile.hasTouch ? locator.tap() : locator.click();
      const pause = () => hit(page.getByTestId('open-pause'));
      const read = key => page.evaluate(key => localStorage.getItem(key), key);
      const setting = page.getByRole('checkbox', { name: 'Steady camera' });
      const label = page.locator('#steady-camera-setting label');
      await page.goto(url);
      await hit(page.getByTestId('deploy'));
      await pause();
      assert.equal(await setting.isChecked(), false, 'Legacy settings preserve original behavior by default');
      await hit(page.getByTestId('save-game'));
      const save = await read(saveKey);
      assert(save);
      await hit(label);
      assert.equal(await setting.isChecked(), true);
      assert.equal(await setting.getAttribute('aria-describedby'), 'steady-camera-help');
      assert.equal(JSON.parse(await read(settingsKey)).steadyCamera, true);
      assert.equal(await read(saveKey), save);
      const box = page.locator('#steady-camera-setting');
      await box.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(screenshots, `steady-camera-${size}.png`), animations: 'disabled' });
      await page.reload();
      await hit(page.getByTestId('continue-game'));
      await pause();
      assert.equal(await setting.isChecked(), true);
      await hit(label);
      assert.equal(await setting.isChecked(), false);
      assert.equal(JSON.parse(await read(settingsKey)).steadyCamera, false);
      assert.equal(await read(saveKey), save);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  const crewPreview = await browser.newContext(profiles[0][1]);
  try {
    await crewPreview.addInitScript(key => localStorage.setItem(key, JSON.stringify({
      pointerLock: false, shadows: false, mute: true, steadyCamera: true,
    })), settingsKey);
    const page = await crewPreview.newPage();
    page.setDefaultTimeout(10_000);
    await page.goto(`${url}?coop-preview=1`);
    await page.getByTestId('deploy').click();
    await page.getByTestId('open-pause').click();
    await page.locator('#pause-actions').waitFor();
    assert.equal(await page.locator('#steady-camera-setting').isVisible(), false);
  } finally {
    await crewPreview.close();
  }
  console.log('Steady camera verified in the tested solo settings viewports: off by default, on/off survive reload, no world save writes, and absent on co-op preview.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
