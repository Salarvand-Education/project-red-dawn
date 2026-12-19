import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Terrain } from '../src/world/Terrain.js';
import { EDGE, LOCKER } from '../src/gameplay/HabitatLayout.js';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const output=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3005/solo-standalone.html';
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const terrain=new Terrain(), x=28, z=22;
const floor=Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09;
const room={id:1,x,z,y:floor,turn:0,shell:true,seal:true,window:true};
const fixture={version:4,savedAt:1700000000000,
  player:{x,z:16.9,yaw:Math.PI,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:81,hydration:81,health:95},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:{iron:7,titanium:3,water_bottle:3,field_ration:2}},habitats:{schema:1,nextId:2,rooms:[room]}};
await mkdir(output,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['rotated-touch',{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    const touch=label==='rotated-touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const action=(key,selector)=>touch?press(page.locator(selector)):page.keyboard.press(key);
    const text=(selector,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.innerText.includes(expected),{selector,expected});
    const load=async data=>{
      await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'networkidle'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause'));
      await press(id('save-game'));
      const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return data;
    };
    await load(fixture);
    await text('#prompt','Sealed Window');
    await press(id('open-build'));
    await press(id('build-habitat-locker'));
    await text('#prompt','Ready to place');
    await action('e','#place');
    await text('#toast','Built Habitat Locker');
    const installed=await save();
    assert.deepEqual(installed.habitats.rooms,[{...room,locker:{}}]);
    assert.deepEqual(installed.inventory.items,{...fixture.inventory.items,iron:5,titanium:2});
    // Resume from a known clear interior pose; all inventory actions are real user inputs.
    await load({...installed,player:{...installed.player,x,z:z+LOCKER.z,yaw:-Math.PI/2,pitch:-.15}});
    await text('#prompt','Habitat Locker');
    await page.screenshot({path:resolve(output,`red-dawn-locker-${label}-world.png`)});
    await action('e','#touch-interact');
    await text('#menu-title','Habitat Locker');
    await press(id('locker-deposit-water_bottle'));
    await press(id('locker-deposit-water_bottle'));
    await text('[data-testid=locker-water_bottle]','Suit: 1 · Locker: 2');
    await text('[data-testid=locker-capacity]','2 / 24');
    await page.screenshot({path:resolve(output,`red-dawn-locker-${label}-menu.png`)});
    await press(page.locator('#menu-tabs [data-open=inventory]'));
    await text('#menu-title','Suit inventory');
    assert.equal(await id('locker-capacity').count(),0);
    await press(id('close-menu'));
    await press(id('open-inventory'));
    await text('#menu-title','Suit inventory');
    assert.equal(await id('locker-capacity').count(),0);
    await press(id('close-menu'));
    await text('#prompt','Empty before removal');
    await action('f','#touch-deconstruct');
    await text('#toast','Empty the locker before dismantling');
    const stocked=await save();
    assert.deepEqual(stocked.habitats.rooms,[{...room,locker:{water_bottle:2}}]);
    assert.deepEqual(stocked.inventory.items,{...installed.inventory.items,water_bottle:1});
    await load(stocked);
    await text('#prompt','2/24 items');
    await action('e','#touch-interact');
    await text('[data-testid=locker-water_bottle]','Suit: 1 · Locker: 2');
    await press(id('locker-withdraw-water_bottle'));
    await press(id('locker-withdraw-water_bottle'));
    await text('[data-testid=locker-capacity]','0 / 24');
    await text('[data-testid=locker-water_bottle]','Suit: 3 · Locker: 0');
    await press(id('close-menu'));
    await action('f','#touch-deconstruct');
    await text('#toast','Habitat part dismantled');
    const removed=await save();
    assert.deepEqual(removed.habitats,fixture.habitats);
    assert.deepEqual(removed.inventory,fixture.inventory);
    assert.deepEqual(errors,[]);
    await ctx.close();
    console.log(`${label}: real catalog placement, local menu isolation, two deposits, reload, stocked removal refusal, two withdrawals, and full refund`);
  }
} finally { await browser.close(); }
