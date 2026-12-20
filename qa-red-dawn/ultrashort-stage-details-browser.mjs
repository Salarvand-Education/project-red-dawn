import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

// npm run build:standalone && node qa-red-dawn/ultrashort-stage-details-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const candidate = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const baseline = process.env.RD_STAGE_BASELINE ? await readFile(process.env.RD_STAGE_BASELINE) : null;
const artifactDir = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(artifactDir, { recursive: true });
const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' })
  .end(req.url.startsWith('/baseline') ? baseline : candidate));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const baseURL = `http://127.0.0.1:${server.address().port}`;
const touch = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const save = { version: 4, savedAt: 1700000000000,
  player: { x: 27, z: 19, yaw: 0, pitch: 0, jetpackUnlocked: true, jetpackFuel: 100 },
  environment: { dayTime: .41, dayCount: 2 }, stats: { oxygen: 100, hydration: 12, health: 18 },
  terraform: { schema: 1, stage: 0, values: {} }, buildings: [], inventory: { items: {} }, resources: [] };
const cases = [
  { name: 'rotated-480', profile: touch(260, 480), path: '/' },
  { name: 'native-480', profile: touch(480, 260), path: '/' },
  { name: 'rotated-500', profile: touch(280, 500), path: '/' },
  { name: 'rotated-560', profile: touch(280, 560), path: '/' },
  { name: 'desktop', profile: { viewport: { width: 1280, height: 720 } }, path: '/' },
];
if (baseline) cases.unshift({ name: 'baseline-480', profile: touch(260, 480), path: '/baseline', expectIntercept: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const { name, profile, path, expectIntercept } of cases) {
    const page = await browser.newPage(profile);
    try {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(save => {
        localStorage.setItem('project-red-dawn:save:v1', JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ mute: true, pointerLock: false, shadows: false }));
      }, save);
      await page.goto(baseURL + path);
      const activate = locator => profile.hasTouch ? locator.tap() : locator.click();
      await activate(page.getByTestId('continue-game'));
      const stage = page.locator('#mission-details summary');
      await stage.waitFor();
      await page.locator('#fuel-row').waitFor();
      const inspect = () => stage.evaluate(summary => {
        const stageBox = summary.getBoundingClientRect();
        const { x, y } = { x: stageBox.left + stageBox.width / 2, y: stageBox.top + stageBox.height / 2 };
        const target = document.elementFromPoint(x, y);
        const rotated = matchMedia('(orientation:portrait)').matches;
        const suit = document.querySelector('#telemetry');
        const suitBox = suit.getBoundingClientRect();
        const toast = document.querySelector('#toast').getBoundingClientRect();
        const mission = summary.closest('#mission').getBoundingClientRect();
        const numbers = [...suit.querySelectorAll('.vital strong')].map(node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const text = range.getBoundingClientRect();
          return { label: node.textContent, padding: rotated ? suitBox.bottom - text.bottom : suitBox.right - text.right };
        });
        return { x, y, hit: target?.closest('button')?.id ?? '', stageReceivesCenter: summary.contains(target),
          missionGap: rotated ? mission.top - suitBox.bottom : mission.left - suitBox.right, numbers,
          toastGap: rotated ? Math.min(toast.top - suitBox.bottom, mission.top - toast.bottom)
            : Math.min(toast.left - suitBox.right, mission.left - toast.right),
          hitWidth: summary.offsetWidth, hitHeight: summary.offsetHeight };
      });
      if (name.endsWith('-480')) await page.locator('#toast').filter({ hasText: 'Expedition loaded.' }).waitFor();
      const closed = await inspect();
      console.log(name, closed);
      if (name === 'rotated-480' || name === 'native-480') assert.ok(closed.toastGap >= 5, 'load toast clears both cards');
      assert.equal(closed.numbers.length, 4);
      assert.ok(closed.numbers.every(number => number.padding >= 7), 'preserve readability of shipped suit telemetry');
      await page.screenshot({ path: join(artifactDir, `${name}-closed.png`) });
      if (expectIntercept) {
        assert.equal(closed.hit, 'touch-reset-view');
        await page.touchscreen.tap(closed.x, closed.y);
        assert.equal(await stage.evaluate(summary => summary.parentElement.open), false);
        continue;
      }
      assert.equal(closed.stageReceivesCenter, true);
      if (profile.hasTouch) {
        assert.ok(closed.hitWidth >= 44 && closed.hitHeight >= 44);
        await page.touchscreen.tap(closed.x, closed.y);
      } else await activate(stage);
      await page.waitForFunction(() => document.querySelector('#mission-details').open);
      const expanded = await inspect();
      if (profile.hasTouch) assert.ok(expanded.missionGap >= 7);
      await page.screenshot({ path: join(artifactDir, `${name}-opened.png`) });
      if (profile.hasTouch) await page.touchscreen.tap(expanded.x, expanded.y);
      else await activate(stage);
      await page.waitForFunction(() => !document.querySelector('#mission-details').open);
      await activate(page.locator('#objective-build'));
      await page.getByTestId('build-menu').waitFor();
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  if (baseline) {
    const previewLayout = async path => {
      const page = await browser.newPage(touch(260, 480));
      try {
        await page.addInitScript(() => localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ mute: true, pointerLock: false, shadows: false })));
        await page.goto(`${baseURL}${path}?coop-preview=1`);
        await page.getByTestId('deploy').tap();
        const mission = page.locator('#mission');
        await mission.waitFor();
        return await mission.evaluate(el => ({ width: el.offsetWidth, height: el.offsetHeight, display: getComputedStyle(el).display }));
      } finally { await page.close(); }
    };
    const before = await previewLayout('/baseline'), after = await previewLayout('/');
    console.log('co-op preview at 260x480', { before, after });
    assert.deepEqual(after, before, 'co-op preview remains on its original layout');
  }

} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
