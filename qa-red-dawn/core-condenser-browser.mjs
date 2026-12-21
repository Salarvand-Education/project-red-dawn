import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const output = process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key = 'project-red-dawn:save:v1', settingsKey = 'project-red-dawn:settings:v1';
const c = {kind:'condenser',x:18,z:21,rotY:0};
const w = {kind:'wind_turbine',x:29,z:15,rotY:0};
const fixture = {version:4,savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-0.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:0.41,dayCount:2},stats:{oxygen:75,hydration:18,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:690,pressure:830,biomass:0,water:3},stage:2,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},
  buildings:[c],inventory:{items:{iron:6,silicon:4,brine:1,water_bottle:999}},
  condenserWater:{schema:1, entries:[{key:'1800:2100:0',bottles:1,progress:0}]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}], ['rotated-touch',{viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch = label === 'rotated-touch';
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id = name => page.getByTestId(name);
    const press = loc => touch ? loc.tap() : loc.click();
    const action = async name => touch ? press(page.locator(name === 'draw' ? '#touch-interact' : '#touch-deconstruct')) : page.keyboard.press(name === 'draw' ? 'e' : 'f');
    const waitText = async (selector,expected) => page.waitForFunction(({selector,expected}) => document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load = async data => {
      await page.evaluate(({key,settingsKey,data,touch}) => {
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save = async () => {
      await press(id('open-pause'));
      await press(id('save-game'));
      const result = await page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return result;
    };
    await load(fixture);
    await waitText('#prompt','Water 1/4');
    await waitText('#prompt',touch ? 'No power' : 'Collection paused');
    await action('draw');
    await waitText('#toast','Make room');
    await action('remove');
    await waitText('#toast','Draw stored water before dismantling');
    const blocked = await save();
    assert.deepEqual(blocked.condenserWater,fixture.condenserWater);
    assert.deepEqual(blocked.inventory,fixture.inventory);
    assert.deepEqual(blocked.buildings,fixture.buildings);
    await press(id('slot-2'));
    await action('draw');
    await waitText('#toast','Collected one Water Bottle');
    await waitText('#prompt','Water 0/4');
    await action('remove');
    await waitText('#toast','Removed Condenser');
    const dismantled = await save();
    assert.deepEqual(dismantled.buildings,[]);
    assert.equal(dismantled.condenserWater,undefined);
    assert.deepEqual(dismantled.inventory.items,{iron:10,silicon:6,brine:3,water_bottle:999});
    const seed = {...fixture, buildings:[c,w], inventory:{items:{water_bottle:1}}, condenserWater:{schema:1,entries:[{key:'1800:2100:0',bottles:0,progress:59.8}]}};
    await load(seed);
    await waitText('#prompt','Grid 63%');
    await waitText('#prompt','Water 1/4');
    await page.screenshot({path:resolve(output,`red-dawn-condenser-${label}-ready.png`)});
    await action('draw');
    await waitText('#toast','Collected one Water Bottle');
    const produced = await save();
    assert.equal(produced.inventory.items.water_bottle,2);
    assert.equal(produced.condenserWater.entries[0].bottles,0);
    assert(produced.condenserWater.entries[0].progress < 5);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: full-bag and stock guard, zero-power draw, exact refund and first partial-power bottle verified`);
  }
} finally { await browser.close(); }
