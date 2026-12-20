import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';

// npm run build:standalone && node qa-red-dawn/narrow-quickbar-browser.mjs
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const baseline = process.env.RD_QUICKBAR_BASELINE ? await readFile(process.env.RD_QUICKBAR_BASELINE) : null;
const server = createServer((req, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(req.url === '/baseline' ? baseline : html));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/`;
const saveKey = 'project-red-dawn:save:v1';
const desktop = { viewport: { width: 1280, height: 720 } };
const touch = (width, height) => ({ viewport: { width, height }, screen: { width, height },
  isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
const terrain = new Terrain();
const x = 27, z = 19, towerZ = 16;
const pitch = Math.atan2(terrain.getHeightAt(x, towerZ) + 0.9 - (terrain.getHeightAt(x, z) + 1.7), z - towerZ);
const save = { version: 4, savedAt: 1700000000000, player: { x, z, yaw: 0, pitch, jetpackUnlocked: false },
  environment: { dayTime: 0.41, dayCount: 2 }, stats: { oxygen: 100, hydration: 100, health: 100 },
  terraforming: { schema: 1, stage: 0, values: {} }, buildings: [{ kind: 'vegetube_t1', x, z: towerZ }],
  inventory: { items: { iron: 2, silicon: 5 } }, resources: [] };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const profiles = [['desktop', desktop], ['wide', touch(560, 280)], ['native-510', touch(510, 260)], ['native-480', touch(480, 260)],
    ['rotated-480', touch(260, 480)], ['rotated-440', touch(260, 440)]];
  if (baseline) profiles.unshift(['baseline-native-480', touch(480, 260)], ['baseline-rotated-480', touch(260, 480)], ['baseline-rotated-440', touch(260, 440)]);
  const promptGaps = new Map();
  for (const [name, profile] of profiles) {
    const context = await browser.newContext(profile);
    try {
      await context.addInitScript(({ saveKey, save }) => {
        if (localStorage.getItem(saveKey) === null) localStorage.setItem(saveKey, JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, mute: true, shadows: false }));
      }, { saveKey, save });
      const page = await context.newPage();
      page.setDefaultTimeout(26_000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      const hit = locator => profile.hasTouch ? locator.tap() : locator.click();
      const proceed = () => hit(page.getByTestId('continue-game'));
      const shortcuts = page.locator('#shortcuts');
      const isBaseline = name.startsWith('baseline-');
      await page.goto(isBaseline ? `${url}baseline` : url);
      await proceed();
      await shortcuts.locator('#open-expeditions').waitFor();
      await page.locator('#prompt').waitFor();
      const result = await shortcuts.evaluate(el => {
        const rotated = matchMedia('(orientation:portrait)').matches;
        const items = [...el.querySelectorAll('button:not([hidden])')].map(button => {
          const short = button.querySelector('.shortcut-short');
          const text = short && getComputedStyle(short).display !== 'none' ? short.firstChild :
            button.querySelector('.shortcut-full')?.firstChild ?? [...button.childNodes].find(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
          const range = document.createRange();
          range.selectNodeContents(text);
          const name = range.getBoundingClientRect();
          const rect = button.getBoundingClientRect();
          return { label: text.textContent.trim(), rect, name,
            spill: rotated ? Math.max(rect.top - name.top, name.bottom - rect.bottom) : Math.max(rect.left - name.left, name.right - rect.right),
            icon: getComputedStyle(button.querySelector('.hud-icon')).display,
            hitWidth: button.offsetWidth, hitHeight: button.offsetHeight };
        });
        const bar = el.getBoundingClientRect(), pad = document.querySelector('#rd-touch-tools').getBoundingClientRect();
        const stick = document.querySelector('#joystick').getBoundingClientRect();
        const clearance = rotated ? Math.min(bar.top - stick.bottom, pad.top - bar.bottom) : Math.min(bar.left - stick.right, pad.left - bar.right);
        const overlap = items.some((a, i) => items.slice(i + 1).some(b => a.name.right > b.name.left && a.name.left < b.name.right && a.name.bottom > b.name.top && a.name.top < b.name.bottom));
        const within = items.every(({ rect }) => rect.left >= bar.left && rect.right <= bar.right && rect.top >= bar.top && rect.bottom <= bar.bottom);
        const prompt = document.querySelector('#prompt').getBoundingClientRect();
        const promptGap = rotated ? prompt.left - bar.right : bar.top - prompt.bottom;
        const singleRow = new Set(items.map(({ rect }) => rotated ? rect.left : rect.top)).size === 1;
        return { items: items.map(({ rect, name, ...item }) => item), clearance, overlap, within, promptGap, singleRow };
      });
      console.log(name, result);
      const compact = !isBaseline && (name.endsWith('480') || name === 'rotated-440');
      assert.deepEqual(result.items.map(item => item.label), compact ? ['Build', 'Pack', 'Routes'] : ['Build', 'Inventory', 'Expeditions']);
      if (isBaseline) {
        promptGaps.set(name.slice('baseline-'.length), result.promptGap);
        assert.ok(result.items.some(item => item.spill > 2) || result.overlap, 'original label collides or extends out of its button');
      }
      else if (compact || name === 'native-510') {
        assert.equal(result.overlap, false);
        assert.equal(result.within, true);
        assert.equal(result.singleRow, true);
        if (promptGaps.has(name)) assert.ok(result.promptGap >= promptGaps.get(name) - .5, 'single row does not encroach on the machine prompt');
        await shortcuts.getByRole('button', { name: 'Inventory', exact: true }).waitFor();
        await shortcuts.getByRole('button', { name: 'Expeditions', exact: true }).waitFor();
        assert.ok(result.clearance >= 6);
        assert.ok(result.items.every(item => item.icon === 'none' && item.spill <= -1 && item.hitWidth >= 40 && item.hitHeight >= 40));
      } else assert.ok(result.items.every(item => item.icon !== 'none'));
      await page.screenshot({ path: join(screenshots, `narrow-quickbar-${name}.png`) });
      if (compact) {
        for (const [id, title] of [['open-build','Build catalog'], ['open-inventory','Suit inventory'], ['open-expeditions','Field expeditions']]) {
          await hit(page.getByTestId(id));
          await page.getByRole('heading', { name: title, exact: true }).waitFor();
          await hit(page.getByTestId('close-menu'));
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  const preview = await browser.newPage(touch(260, 480));
  await preview.addInitScript(() => localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, mute: true, shadows: false })));
  await preview.goto(`${url}?coop-preview=1`);
  await preview.getByTestId('deploy').tap();
  const previewBuildIcon = preview.getByTestId('open-build').locator('svg');
  await previewBuildIcon.waitFor();
  assert.notEqual(await previewBuildIcon.evaluate(el => getComputedStyle(el).display), 'none');
  await preview.close();
  console.log('Narrow solo touch keeps three compact labels in one clear row with full accessible names. Desktop, wider touch and co-op preview preserve their icons.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
