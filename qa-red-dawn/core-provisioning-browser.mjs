import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH, args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key = 'project-red-dawn:save:v1';
const settingsKey = 'project-red-dawn:settings:v1';
const stage0 = {schema:1, values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]};
const fixture = {
  version:4, savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-0.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:0.41,dayCount:2}, stats:{oxygen:75,hydration:18,health:90},
  terraform:stage0, resources:[], expeditions:{ schema:1, active:null, progress:{} },
  buildings:[{kind:'crafting_station',x:18,z:21,rotY:0}],
  inventory:{items:{ice:2,brine:2,water_bottle:999,iron:999,titanium:5,cobalt:4,magnesium:4,silicon:5}},
};
await mkdir(output,{recursive:true});
const pageSets = [
  ['desktop',{viewport:{width:1280,height:800}}],
  ['rotated-touch',{viewport:{width:430,height:932}, isMobile:true, hasTouch:true, deviceScaleFactor:1}],
];
try {
  for (const [label, opts] of pageSets) {
    const touch = label === 'rotated-touch';
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror',error => pageErrors.push(error.message));
    page.setDefaultTimeout(10000);
    const testId = id => page.getByTestId(id);
    await page.goto(url);
    const load = async data => {
      await page.evaluate(({ key, settingsKey, data, touch }) => { localStorage.setItem(key,JSON.stringify(data)); localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false})); },{ key, settingsKey, data, touch });
      await page.reload({waitUntil:'networkidle'});
      await testId('continue-game').click();
    };
    const activate = async (locator) => touch ? locator.tap() : locator.click();
    const openCraft = async () => {
      if (touch) await page.locator('#touch-interact').tap();
      else await page.keyboard.press('e');
      await testId('craft-menu').waitFor({state:'visible'});
    };
    const save = async () => {
      await activate(testId('open-pause'));
      await activate(testId('save-game'));
      return page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    };
    await load(fixture);
    await openCraft();
    const row = testId('craft-desalinate_brine');
    const craft = page.locator('#craft-selected');
    await activate(row);
    assert.match(await row.innerText(),/Full/);
    assert.match(await page.locator('#item-detail').innerText(),/Make room for Water Bottle/);
    assert(await craft.isDisabled());
    await activate(testId('craft-water_bottle'));
    assert(await craft.isDisabled());
    await activate(row);
    await page.screenshot({path:resolve(output,`red-dawn-crafted-supplies-${label}-capacity.png`)});
    await activate(testId('close-menu'));
    await activate(testId('slot-2'));
    await activate(testId('slot-2'));
    await openCraft();
    await activate(row);
    assert(await craft.isEnabled());
    await activate(craft);
    assert.match(await page.locator('#menu-note').innerText(),/Crafted 2 × Water Bottle/);
    assert(await craft.isDisabled());
    await page.screenshot({path:resolve(output,`red-dawn-crafted-supplies-${label}-complete.png`)});
    await activate(testId('close-menu'));
    const crafted = await save();
    assert(!Object.hasOwn(crafted.inventory.items,'brine'));
    assert.equal(crafted.inventory.items.ice,2);
    assert.equal(crafted.inventory.items.water_bottle,999);
    assert.deepEqual(crafted.buildings,fixture.buildings);
    assert.deepEqual(pageErrors,[]);
    await ctx.close();
    console.log(`${label}: capacity guard, station use, two-bottle alternate recipe and persisted stock verified`);
  }
} finally { await browser.close(); }
