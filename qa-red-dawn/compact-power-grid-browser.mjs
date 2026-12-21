import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { EXPEDITIONS } from '../src/gameplay/TerraformBalance.js';

// Build with npm run build:standalone before running this Chromium check.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const baseline = process.env.RD_POWER_BASELINE ? await readFile(process.env.RD_POWER_BASELINE) : null;
const server = createServer((req, res) => {
  const body = req.url === '/baseline' ? baseline : html;
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const desktop = { viewport: { width: 1280, height: 720 } };
const touch = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const saveKey = 'project-red-dawn:save:v1';
const save = { version: 4, savedAt: 1700000000000, player: { x: 27, z: 19, yaw: 0, pitch: -.13, jetpackUnlocked: true, jetpackFuel: 100 },
  environment: { dayTime: .82, dayCount: 2 }, stats: { oxygen: 100, hydration: 100, health: 100 },
  terraform: { schema: 1, stage: 0, values: { oxygen: 0, heat: 0, pressure: 0, biomass: 0, water: 0 } },
  buildings: [{ kind: 'wind_turbine', x: 27, z: 16 }], resources: [], inventory: { items: {} },
  expeditions: { schema: 1, progress: { 'mast-baseline': { step: EXPEDITIONS.find(route => route.id === 'mast-baseline').steps.length } } } };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const touchProfiles = [['native-640', touch(640, 300)], ['native-560', touch(560, 280)],
    ['native-440', touch(440, 260)], ['rotated-480', touch(260, 480)], ['rotated-440', touch(260, 440)]];
  const profiles = process.env.RD_POWER_BASELINE_ONLY
    ? touchProfiles.map(([name, profile]) => [`baseline-${name}`, profile, true])
    : [['desktop', desktop, false], ...touchProfiles, ...(baseline ? touchProfiles.filter(([name]) => name.endsWith('-440')).map(([name, profile]) => [`baseline-${name}`, profile, true]) : [])];
  for (const [name, profile, isBaseline] of profiles) {
    const context = await browser.newContext(profile);
    try {
      await context.addInitScript(({ saveKey, save }) => {
        localStorage.setItem(saveKey, JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, mute: true, shadows: false }));
      }, { saveKey, save });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(15_000);
      await page.goto(isBaseline ? `${url}baseline` : url);
      const resume = page.getByTestId('continue-game');
      if (profile.hasTouch) await resume.tap();
      else await resume.click();
      const row = page.getByTestId('power-status');
      await row.getByText('5.7 / 0 kW', { exact: true }).waitFor();
      const inspect = (extended = '') => row.evaluate((el, extended) => {
        const rotated = matchMedia('(orientation:portrait)').matches;
        const title = el.querySelector('#power-label'), number = el.querySelector('#power-number');
        const previous = number.textContent;
        if (extended) number.textContent = extended;
        const box = el.getBoundingClientRect();
        const glyphRects = node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()];
        };
        const visibleTitle = title.querySelector('.power-label-short')?.offsetWidth ? title.querySelector('.power-label-short') : title.querySelector('.power-label-full') ?? title;
        const titleRects = glyphRects(visibleTitle), numberRects = glyphRects(number);
        const overlap = titleRects.some(a => numberRects.some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
        const overflow = [...titleRects, ...numberRects].some(rect => rotated
          ? rect.top < box.top - .5 || rect.bottom > box.bottom + .5
          : rect.left < box.left - .5 || rect.right > box.right + .5);
        const laterRow = rotated ? numberRects[0].right <= titleRects[0].left + 1 : numberRects[0].top >= titleRects[0].bottom - 1;
        const display = getComputedStyle(el).display;
        if (extended) number.textContent = previous;
        return { overlap, overflow, laterRow, display };
      }, extended);
      await page.locator('#fuel-row').waitFor();
      const measure = await inspect();
      console.log(name, measure, await row.locator('#power-note').innerText());
      await page.screenshot({ path: join(screenshots, `compact-grid-${name}.png`) });
      if (isBaseline) {
        if (name.endsWith('-440')) assert.equal(measure.overlap, true, 'baseline should reproduce the overlap at 440px');
      } else {
        assert.equal(measure.overlap, false);
        assert.equal(measure.overflow, false);
        assert.equal(measure.display, profile.hasTouch ? 'flex' : 'grid');
        assert.match(await row.locator('#power-note').innerText(), /\+5\.7 kW reserve/);
        assert.equal(await row.locator('#power-solar').isVisible(), false, 'wind-only grid does not get a solar warning');
        if (profile.hasTouch) {
          assert.match(await row.locator('#power-label').ariaSnapshot(), /Power grid/);
          const extended = await inspect('1,234.5 / 6,789.1 kW');
          assert.equal(extended.overlap, false);
          assert.equal(extended.overflow, false);
          assert.equal(extended.laterRow, true, 'very long numbers move below the heading');
          const telemetry = await page.locator('#telemetry').boundingBox();
          const joystick = await page.locator('#joystick').boundingBox();
          const rotated = profile.viewport.height > profile.viewport.width;
          const controlGap = rotated ? telemetry.x - joystick.x - joystick.width : joystick.y - telemetry.y - telemetry.height;
          console.log(name, 'control gap', controlGap);
          assert.ok(controlGap >= 4, 'ordinary telemetry does not obstruct movement');
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  if (!process.env.RD_POWER_BASELINE_ONLY) {
    const page = await browser.newPage(touch(260, 440));
    try {
      await page.addInitScript(() => localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, mute: true, shadows: false })));
      await page.goto(`${url}?coop-preview=1`);
      await page.getByTestId('deploy').tap();
      const grid = page.getByTestId('power-status');
      await grid.waitFor();
      assert.equal(await grid.evaluate(el => getComputedStyle(el).display), 'grid');
      assert.equal(await grid.locator('.power-label-full').evaluate(el => getComputedStyle(el).position), 'static');
    } finally { await page.close(); }
    console.log('Compact solo readings no longer overlap, even with stress values; desktop and co-op preview retain their layout.');
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
