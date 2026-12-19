// CHROME_PATH=/usr/bin/google-chrome PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node qa-red-dawn/orbit-browser.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { PRIME_WORLD, RELAY_WORLD } from '../src/core/OrbitStore.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/qa-orbit-blank`;
let browser;
const prime = { inventory: { items: { iron: 8, water_bottle: 4 } }, buildings: [{ kind: 'wind_turbine' }], terraform: { stage: 1 } };
const call = (page, method, args = []) => page.evaluate(async ({ method, args }) => {
  const { OrbitStore } = await import('/src/core/OrbitStore.js');
  try { return { state: await new OrbitStore()[method](...args) }; }
  catch (error) { return { code: error.code, message: error.message }; }
}, { method, args });

try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  const context = await browser.newContext();
  await context.route('**/qa-orbit-blank', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Orbit test</title>' }));
  const page = await context.newPage();
  await page.goto(url);
  const { state: start } = await call(page, 'create', [prime]);
  const { state: orbit } = await call(page, 'launch', [{ revision: start.revision, from: PRIME_WORLD, to: RELAY_WORLD, snapshot: prime, cargo: { iron: 7 } }]);
  await page.close(); // Terminate launch realm rather than carrying JS state through the rest of the test.
  const a = await context.newPage(), b = await context.newPage();
  await Promise.all([a.goto(url), b.goto(url)]);
  assert.deepEqual((await call(a, 'read')).state, orbit);
  const request = { revision: orbit.revision, transferId: orbit.transfer.id, action: 'land' };
  const results = await Promise.all([call(a, 'settle', [request]), call(b, 'settle', [request])]);
  assert.equal(results.filter(result => result.state).length, 1);
  assert.equal(results.filter(result => result.code === 'stale').length, 1);
  const { state: relay } = await call(b, 'read');
  assert.deepEqual(relay.worlds[RELAY_WORLD].snapshot.inventory.items, { iron: 7 });
  const { state: back } = await call(b, 'launch', [{ revision: relay.revision, from: RELAY_WORLD, to: PRIME_WORLD, snapshot: relay.worlds[RELAY_WORLD].snapshot, cargo: { iron: 7 }, blueprintPolicy: 'reset' }]);
  await b.reload();
  assert.deepEqual((await call(b, 'read')).state, back);
  const { state: home } = await call(b, 'settle', [{ revision: back.revision, transferId: back.transfer.id, action: 'land' }]);
  assert.deepEqual(home.worlds[PRIME_WORLD].snapshot, prime);
  assert.deepEqual(home.worlds[RELAY_WORLD].snapshot.inventory.items, {});
  assert.equal(home.activeWorld, PRIME_WORLD);
  assert.equal(home.transfer, null);
  console.log('PASS: Chromium closed and reloaded in orbit, blocked duplicate landing across tabs, and restored the exact Prime snapshot on return.');
} finally {
  try { await browser?.close(); }
  finally { await server.close(); }
}
