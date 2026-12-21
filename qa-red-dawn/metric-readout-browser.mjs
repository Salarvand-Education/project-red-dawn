import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { STAGES } from '../src/gameplay/TerraformBalance.js';

// npm run build:standalone && node qa-red-dawn/metric-readout-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const server = createServer((request, response) => {
  response.writeHead(request.url === '/' ? 200 : 404, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  response.end(request.url === '/' ? html : null);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const key = 'project-red-dawn:save:v1';
const desktop = { viewport: { width: 1280, height: 720 } };
const compact = { viewport: { width: 640, height: 300 }, screen: { width: 640, height: 300 }, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function session(profile, save, test) {
    const context = await browser.newContext(profile);
    try {
      await context.addInitScript(({ key, save }) => {
        if (save) localStorage.setItem(key, JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, shadows: false, mute: true }));
      }, { key, save });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(10_000);
      await page.goto(url);
      const hit = locator => profile.hasTouch ? locator.tap() : locator.click();
      const result = await test(page, hit);
      assert.deepEqual(errors, []);
      return result;
    } finally {
      await context.close();
    }
  }

  const realSave = await session(desktop, null, async (page, hit) => {
    await hit(page.getByTestId('deploy'));
    await hit(page.getByTestId('open-pause'));
    await hit(page.getByTestId('save-game'));
    const result = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.equal(result.terraform.stage, 0);
    return result;
  });

  async function check({ name, profile, progress, terminal, expected }) {
    const save = structuredClone(realSave);
    if (terminal) {
      save.terraform.stage = STAGES.length - 1;
      Object.assign(save.terraform.values, ...STAGES.slice(0, -1).map(stage => stage.gate));
    } else {
      for (const [metric, threshold] of Object.entries(STAGES[0].gate)) {
        save.terraform.values[metric] = threshold * progress;
      }
      // Make two metrics differ to prove the readout follows the slower one, not an average.
      save.terraform.values.pressure = STAGES[0].gate.pressure;
    }
    await session(profile, save, async (page, hit) => {
      await hit(page.getByTestId('continue-game'));
      const summary = page.locator('#mission-details summary');
      const readout = page.locator('#stage-metric-readout');
      const bar = page.locator('#stage-progress');
      await summary.waitFor();
      assert.equal(await readout.isVisible(), false, 'Collapsed view is unchanged');
      await hit(summary);
      assert(Math.abs(await bar.evaluate(node => node.value) - (terminal ? 1 : progress)) < 1e-8);
      if (terminal) {
        assert.equal(await page.getByTestId('next-stage').innerText(), 'Planet complete');
        assert.equal(await readout.isVisible(), false);
        assert.equal(await bar.isVisible(), false, 'Planet complete has no next-stage meter');
        assert.equal(await bar.getAttribute('aria-describedby'), null);
      } else {
        assert.equal(await readout.innerText(), expected);
        assert.equal(await bar.getAttribute('aria-label'), 'Next-stage metric progress');
        assert.equal(await bar.getAttribute('aria-describedby'), progress === 1 ? 'stage-metric-readout' : null);
        if (progress === 1) {
          assert.equal(await page.getByTestId('next-stage').innerText(), STAGES[1].name, 'The stage did not advance with the metrics alone');
          assert(await page.locator('#stage-checklist [data-done=false]').count() > 0);
        }
        await page.locator('#stage-metric-meter').scrollIntoViewIfNeeded();
        assert(await readout.evaluate(node => node.scrollWidth <= node.clientWidth));
        for (const part of [readout, bar]) {
          assert(await part.evaluate(node => new Promise(resolve => {
            const observer = new IntersectionObserver(([entry]) => {
              observer.disconnect();
              resolve(entry.intersectionRatio >= 0.95);
            });
            observer.observe(node);
          })), 'The text and filled bar must both fit within the visible panel');
        }
      }
      if (name) await page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled' });
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), JSON.stringify(save));
    });
  }
  await check({ name: 'metric-50-desktop', profile: desktop, progress: 0.5, expected: 'Metric progress: 50%' });
  await check({ profile: desktop, progress: 0.999, expected: 'Metric progress: 99%' });
  if (process.env.RD_DESKTOP_ONLY !== '1') await check({ name: 'metric-full-touch', profile: compact, progress: 1, expected: 'Metric targets met. Complete one operation this phase.' });
  else await check({ name: 'metric-full-desktop', profile: desktop, progress: 1, expected: 'Metric targets met. Complete one operation this phase.' });
  await check({ profile: desktop, terminal: true });
  console.log('Terraforming metric readout verified at 50%, just below full, full with other requirements, and at the terminal stage; saves unchanged.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
