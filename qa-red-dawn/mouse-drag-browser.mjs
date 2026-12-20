import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Scene, Vector3 } from 'three';
import { Terrain } from '../src/world/Terrain.js';
import { Resources } from '../src/gameplay/Resources.js';

// npm run build:standalone && node qa-red-dawn/mouse-drag-browser.mjs
// Optional RD_BASELINE_SOLO shows the expected failure in the original build.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const baseline = process.env.RD_BASELINE_SOLO ? await readFile(process.env.RD_BASELINE_SOLO) : null;
const screenshots = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(screenshots, { recursive: true });
const server = createServer((request, response) => {
  const body = request.url === '/candidate' ? html : request.url === '/baseline' ? baseline : null;
  response.writeHead(body ? 200 : 404, { 'content-type': 'text/html', 'cache-control': 'no-store' });
  response.end(body);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const key = 'project-red-dawn:save:v1';
const fixture = {
  version: 4, savedAt: 1700000000000,
  player: { x: 18, z: 24, yaw: 0, pitch: -0.13 },
  environment: { dayTime: 0.5, dayCount: 1 },
  stats: { oxygen: 85, hydration: 85, health: 100 },
  terraform: { schema: 1, stage: 0, values: { pressure: 0, heat: 0, oxygen: 0, water: 0, biomass: 0 } },
  buildings: [{ kind: 'drill_t1', x: 18, z: 21, rotY: 0 }],
  expeditions: { schema: 1, active: null, progress: {} }, resources: [], inventory: { items: {} },
};

// Pick a real generated Iron target using the stock terrain and raycast offline. Browser
// input then uses the regular reticle and mouse hold, not an installed debug hook.
function ironPose() {
  const terrain = new Terrain();
  const scene = new Scene();
  const nodes = new Resources(scene, { emit() {} }, terrain);
  scene.updateMatrixWorld(true);
  for (const iron of nodes.nodes.filter(node => node.type === 'iron' && Math.hypot(node.x, node.z) > 12)) {
    for (const [dx, dz] of [[0, 3], [0, -3], [3, 0], [-3, 0]]) {
      const x = iron.x + dx;
      const z = iron.z + dz;
      const from = new Vector3(x, terrain.getHeightAt(x, z) + 1.7, z);
      const dir = new Vector3(iron.x, iron.y + 0.45, iron.z).sub(from).normalize();
      if (nodes.pick(from, dir, 4.8)?.node.id === iron.id) {
        return { x, z, yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(dir.y) };
      }
    }
  }
  throw new Error('No valid generated iron pose');
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function run(route, save, test) {
    const context = await browser.newContext({ viewport: { width: 980, height: 620 } });
    try {
      await context.addInitScript(({ save, key }) => {
        localStorage.setItem(key, JSON.stringify(save));
        localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, shadows: false, mute: true }));
      }, { save, key });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(10_000);
      await page.goto(`${url}/${route}`);
      await page.getByTestId('continue-game').click();
      assert.equal(await page.evaluate(() => document.pointerLockElement === null), true);
      await test(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
  const waitForPrompt = (page, text) => page.waitForFunction(text => document.querySelector('#prompt')?.innerText.includes(text), text);
  const frame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const shot = (page, name) => page.screenshot({ path: join(screenshots, `${name}.png`), animations: 'disabled' });
  if (baseline) await run('baseline', fixture, async page => {
    await waitForPrompt(page, 'Drill T1');
    await page.mouse.move(490, 310);
    await page.mouse.down();
    await page.getByTestId('retrofit-menu').waitFor({ state: 'visible' });
    await page.mouse.move(570, 310, { steps: 10 });
    await page.mouse.up();
    await shot(page, 'before-drag-opens-retrofit');
  });
  await run('candidate', fixture, async page => {
    await waitForPrompt(page, 'Drill T1');
    const heading = page.locator('#heading');
    const before = await heading.getAttribute('aria-label');
    await shot(page, 'after-ready-to-look');
    const retrofit = page.getByTestId('retrofit-menu');
    await page.mouse.move(490, 310);
    await page.mouse.down();
    await frame(page);
    assert.equal(await retrofit.isVisible(), false, 'Press must not open the Drill dialog');
    await page.mouse.move(575, 310, { steps: 10 });
    await page.waitForFunction(before => document.querySelector('#heading')?.getAttribute('aria-label') !== before, before);
    await page.mouse.up();
    await frame(page);
    assert.equal(await retrofit.isVisible(), false, 'Drag must not interact on release');
    await shot(page, 'after-drag-turns-camera');
    await page.mouse.move(575, 310);
    await page.mouse.down();
    await page.mouse.move(490, 310, { steps: 10 });
    await page.mouse.up();
    await waitForPrompt(page, 'Drill T1');
    await page.mouse.down();
    await page.mouse.move(491, 311);
    await frame(page);
    assert.equal(await retrofit.isVisible(), false);
    await page.mouse.up();
    await retrofit.waitFor({ state: 'visible' });
    await shot(page, 'after-click-still-opens-retrofit');
    await page.getByTestId('close-menu').click();
    await waitForPrompt(page, 'Drill T1');
    await page.keyboard.press('e');
    await retrofit.waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), JSON.stringify(fixture));
  });
  const ironSave = { ...fixture, player: ironPose(), buildings: [] };
  await run('candidate', ironSave, async page => {
    await waitForPrompt(page, '· Iron');
    const prompt = page.locator('#prompt');
    const before = await prompt.innerText();
    await page.mouse.move(490, 310);
    await page.mouse.down();
    await page.waitForFunction(before => document.querySelector('#prompt')?.innerText !== before, before);
    await page.mouse.up();
    await page.getByTestId('open-pause').click();
    await page.getByTestId('save-game').click();
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert(saved.inventory.items.iron >= 1, 'A stationary mouse hold still mines ore');
  });
  const placementSave = { ...fixture, player: { ...fixture.player, yaw: Math.PI / 2 }, buildings: [],
    inventory: { items: { iron: 7, silicon: 3 } } };
  await run('candidate', placementSave, async page => {
    await page.getByTestId('open-build').click();
    await page.locator('#select-structure').click();
    await waitForPrompt(page, 'Valid spot');
    await page.mouse.move(490, 310);
    await page.mouse.down();
    await frame(page);
    assert.equal(await page.locator('#placement-controls').isVisible(), true);
    await page.mouse.move(535, 310, { steps: 6 });
    await page.mouse.move(490, 310, { steps: 6 });
    await page.mouse.up();
    await frame(page);
    assert.equal(await page.locator('#placement-controls').isVisible(), true, 'A completed look drag cannot confirm placement');
    await waitForPrompt(page, 'Valid spot');
    await page.mouse.click(490, 310);
    await page.waitForFunction(() => document.querySelector('#toast')?.textContent.includes('Built Wind Turbine'));
    await page.getByTestId('open-pause').click();
    await page.getByTestId('save-game').click();
    const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.deepEqual(save.inventory.items, { iron: 3, silicon: 2 });
    assert.deepEqual(save.buildings.map(building => building.kind), ['wind_turbine']);
    await shot(page, 'after-deliberate-click-paid-once');
  });
  console.log('Uncaptured desktop drag, click, E, paid placement, and stationary mouse mining all passed.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
