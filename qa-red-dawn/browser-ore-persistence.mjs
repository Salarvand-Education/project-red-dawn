import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { Scene } from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { Terrain } from '../src/world/Terrain.js';
import { PRIMARY_SOLO_KEY } from '../src/core/SoloRecovery.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const html = await readFile(process.env.RD_EXACT_SOLO || 'dist/solo-standalone.html');
const depletion = process.env.RD_ORE_DEPLETION === '1';
const terrain = new Terrain();
const ores = new Resources(new Scene(), { emit() {} }, terrain);
const target = ores.nodes.find(node => node.type === 'iron' && Math.hypot(node.x, node.z) > 16);
assert.ok(target);
const remaining = depletion ? 1 : target.remaining;
const terrainEye = terrain.getHeightAt(target.x + 3, target.z) + 1.7;
const fixture = {
  version: 4, environment: { dayTime: 0.41, dayCount: 2 },
  stats: { oxygen: 100, hydration: 100, health: 100 },
  player: { x: target.x + 3, z: target.z, yaw: Math.PI / 2, pitch: Math.atan2(target.y + 0.5 - terrainEye, 3) },
  inventory: { items: { iron: 4 } }, buildings: [],
  resources: depletion ? [{id: target.id, remaining}] : [],
};
const server = createServer((request, response) => {
  if (request.url !== '/') { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(html);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: [
    '--no-sandbox', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
  const context = await browser.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 0.75 });
  await context.addInitScript(({ fixture, key }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(fixture));
    localStorage.setItem('project-red-dawn:settings:v1', JSON.stringify({ pointerLock: false, mute: true, shadows: false, touch: false }));
  }, { fixture, key: PRIMARY_SOLO_KEY });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const id = locator => page.getByTestId(locator);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await id('continue-game').click();
  const prompt = page.locator('#prompt');
  await prompt.getByText(/Hold E.*Iron/).waitFor();
  assert.match(await prompt.innerText(), new RegExp(`${remaining} left`));
  const after = `${remaining - 1} left`;
  await page.keyboard.down('e');
  try {
    if (depletion) await prompt.getByText(/Hold E.*Iron/).waitFor({state:'hidden',timeout:12000});
    else await prompt.getByText(after, { exact: true }).waitFor({ timeout: 12000 });
  }
  finally { await page.keyboard.up('e'); }
  if (process.env.RED_DAWN_SCREENSHOT_DIR) {
    await mkdir(process.env.RED_DAWN_SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: resolve(process.env.RED_DAWN_SCREENSHOT_DIR, 'ore-mining-persisted.png') });
  }
  await id('open-pause').click();
  await id('save-game').click();
  const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), PRIMARY_SOLO_KEY);
  assert.equal(save.inventory.items.iron, 5);
  assert.equal(save.resources.find(node => node.id === target.id)?.remaining, remaining - 1);
  await page.reload();
  await id('continue-game').click();
  if (depletion) {
    await id('open-pause').waitFor();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.equal(await prompt.getByText(/Hold E.*Iron/).isVisible(),false);
  } else await prompt.getByText(after, { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log(`Hold-to-mine passed: ${target.id}, 1 Iron collected, ${depletion ? 'depleted seam stays absent' : after} after reload. No uncaught errors.`);
} finally {
  await browser?.close();
  server.close();
}
