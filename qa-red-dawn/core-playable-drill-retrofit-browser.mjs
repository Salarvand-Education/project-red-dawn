import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? pathToFileURL(resolve('dist/solo-standalone.html')).href;
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const stock={filter_mesh:2,titanium:6,cobalt:5,silicate:4,silicon:4,iron:8};
const initial={version:4,savedAt:1700000000000,
  player:{x:18,z:24,yaw:0,pitch:-.13,jetpackUnlocked:false,jetpackFuel:1},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:85,hydration:85,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:50,pressure:64,biomass:0,water:0},stage:1,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{'shelf-core':{step:4}}},
  buildings:[{kind:'drill_t1',x:18,z:21,rotY:0},{kind:'drill_t1',x:22,z:21,rotY:0},{kind:'wind_turbine',x:24,z:24,rotY:0}],
  inventory:{items:stock}};
await mkdir(out,{recursive:true});
try {
  for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['touch',{viewport:{width:932,height:430},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if (process.env.RED_DAWN_TEST_MODE && process.env.RED_DAWN_TEST_MODE!==label) continue;
    const touch=label==='touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const faults=[], http=[];
    page.on('pageerror',err=>faults.push(err.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) http.push(r.url());});
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const interact=()=>touch?press(page.locator('#touch-interact')):page.keyboard.press('e');
    const deconstruct=()=>touch?press(page.locator('#touch-deconstruct')):page.keyboard.press('f');
    const close=()=>press(id('close-menu'));
    const load=async data=>{
      await page.evaluate(({key,settingsKey,data,touch})=>{
        localStorage.setItem(key,JSON.stringify(data));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,touch});
      await page.reload({waitUntil:'domcontentloaded'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause')); await press(id('save-game'));
      return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    };
    const text=async (sel,part)=>{
      try { await page.waitForFunction(({sel,part})=>document.querySelector(sel)?.textContent.includes(part),{sel,part},{timeout:6500}); }
      catch(e) { throw new Error(`${label}: ${sel} should contain ${part}, got ${await page.locator(sel).textContent()}`,{cause:e}); }
    };
    const shot=name=>page.screenshot({path:resolve(out,`red-dawn-drill-${label}-${name}.png`)});
    const openRetrofit=async title=>{
      await text('#prompt',title); await interact(); await id('retrofit-menu').waitFor({state:'visible'});
    };
    const eco=id('drill-retrofit-eco'), high=id('drill-retrofit-high_flow'), installed=id('drill-retrofit-installed');
    await load({...initial,expeditions:{schema:1,progress:{'shelf-core':{step:3}}}});
    await openRetrofit('Drill T1');
    assert.match(await eco.innerText(),/Complete a Barren Wasteland expedition/);
    assert.equal(await eco.getByRole('button').isDisabled(),true);
    await close();
    await load(initial);
    await openRetrofit('Drill T1');
    assert.match(await high.innerText(),/Place a dry Retrofit Bench/);
    assert.equal(await high.getByRole('button').isDisabled(),true);
    await close();
    // To isolate placement in both input modes, the pose is seeded facing the same dry patch.
    await load({...initial,player:{...initial.player,yaw:Math.PI/2}});
    await press(id('open-build'));
    await press(id('build-advanced_crafting'));
    await press(page.locator('#select-structure'));
    await text('#prompt','Valid spot');
    if(touch) await press(page.locator('#place')); else await interact();
    await text('#toast','Built Retrofit Bench');
    const placed=await save();
    assert.equal(placed.buildings.at(-1)?.kind,'advanced_crafting');
    assert.deepEqual(placed.inventory.items,{...stock,iron:4,silicon:2,silicate:2});
    console.log(`${label}: bench construction and exact debit passed`);
    const ready={...placed,player:{...initial.player}};
    await load(ready);
    await openRetrofit('Drill T1');
    assert.match(await eco.innerText(),/2 kW · 0\.075 nPa\/s raw/);
    assert.match(await high.innerText(),/5 kW · 0\.120 nPa\/s raw/);
    await shot('choices');
    await press(high.getByRole('button',{name:'Fit kit'}));
    assert.match(await installed.innerText(),/High-flow Drill Mk II fitted/);
    assert.equal(await eco.count(),0);
    await close();
    await text('#power-number','5 / 8 kW');
    await text('#prompt','High-flow Drill Mk II');
    await shot('high-flow');
    await deconstruct();
    await text('#toast','Remove the Mk II retrofit before dismantling');
    const fitted=await save();
    assert.deepEqual(fitted.inventory.items,{...placed.inventory.items,filter_mesh:1,titanium:3,cobalt:3});
    assert.deepEqual(fitted.buildings,[{...initial.buildings[0],retrofit:'high_flow'},...placed.buildings.slice(1)]);
    await load(fitted);
    await text('#prompt','High-flow Drill Mk II');
    await text('#power-number','5 / 8 kW');
    const roundtrip=await save();
    assert.deepEqual(roundtrip.buildings,fitted.buildings);
    await load({...fitted,player:{...initial.player,x:22}});
    await text('#prompt','Drill T1');
    assert.match(await page.locator('#prompt').innerText(),/3 kW · 0\.075 nPa\/s raw/);
    await load({...fitted,inventory:{items:{...fitted.inventory.items,filter_mesh:999}}});
    await openRetrofit('High-flow Drill Mk II');
    assert.match(await installed.innerText(),/Make room for Filter Mesh first/);
    assert.equal(await installed.getByRole('button').isDisabled(),true);
    await close();
    await load(fitted);
    await openRetrofit('High-flow Drill Mk II');
    await press(installed.getByRole('button',{name:'Remove kit'}));
    assert.match(await page.locator('#menu-note').innerText(),/Materials returned/);
    await press(eco.getByRole('button',{name:'Fit kit'}));
    await close();
    await text('#power-number','5 / 5 kW');
    await text('#prompt','Eco Drill Mk II');
    await shot('eco');
    const fittedEco=await save();
    assert.deepEqual(fittedEco.inventory.items,{...placed.inventory.items,filter_mesh:1,titanium:4,silicate:1});
    assert.deepEqual(fittedEco.buildings,[{...initial.buildings[0],retrofit:'eco'},...placed.buildings.slice(1)]);
    console.log(`${label}: both variants and separate high-flow restore passed; proceeding to removal`);
    await load(fittedEco);
    await openRetrofit('Eco Drill Mk II');
    await press(installed.getByRole('button',{name:'Remove kit'}));
    await close(); await text('#prompt','Drill T1');
    await deconstruct(); await text('#toast','Removed Drill T1');
    const removed=await save();
    assert.deepEqual(removed.buildings,placed.buildings.slice(1));
    assert.deepEqual(removed.inventory.items,{...placed.inventory.items,iron:8,titanium:8,cobalt:6});
    assert.deepEqual(faults,[]);
    if (url.startsWith('file:')) assert.deepEqual(http,[]);
    await ctx.close();
    console.log(`${label}: valid bench built; gate refusals, both retrofit actions, actual demand change, distinct restore, refund guards, manual save roundtrip and no browser errors`);
  }
} finally { await browser.close(); }
