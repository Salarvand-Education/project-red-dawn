import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BALANCE } from '../src/gameplay/TerraformBalance.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url=process.env.RED_DAWN_URL??pathToFileURL(resolve('dist/solo-standalone.html')).href;
const out=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
const key='project-red-dawn:save:v1';
const fleet=[{kind:'drill_t1',x:18,z:21,rotY:0,retrofit:'eco'},
  {kind:'drill_t1',x:22,z:21,rotY:0,retrofit:'high_flow'},{kind:'heater_t1',x:29,z:23,rotY:0}];
const fixture={version:4,player:{x:18,z:24,yaw:0,pitch:-.13},
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:85,hydration:85,health:90},
  terraform:{schema:1,values:{oxygen:0,heat:50,pressure:64,biomass:0,water:0},stage:1},
  resources:[],expeditions:{schema:1,active:null,progress:{'shelf-core':{step:4}}},
  buildings:fleet,gridBattery:{schema:1,installed:true,energy:150},
  gridPriority:{schema:1,enabled:true,overrides:{heater_t1:'essential'}},inventory:{items:{iron:8}}};
await mkdir(out,{recursive:true});
const active=(a,b)=>((b.environment.dayTime-a.environment.dayTime)+(b.environment.dayCount-a.environment.dayCount))*BALANCE.day.length;
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} != ${b}`);
try {
 for(const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['touch',{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
  if(process.env.RED_DAWN_TEST_MODE&&process.env.RED_DAWN_TEST_MODE!==label)continue;
  const touch=label==='touch', context=await browser.newContext({...opts,offline:true}), page=await context.newPage();
  const errors=[],network=[]; page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());}); page.on('websocket',s=>network.push(s.url()));
  page.setDefaultTimeout(20000); await page.goto(url);
  const id=k=>page.getByTestId(k), press=loc=>touch?loc.tap():loc.click();
  const tab=k=>page.locator(`button[data-open=${k}]`);
  const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const save=async()=>{
    if(!await page.locator('#game-menu').isVisible())await press(id('open-pause'));
    else if(!await id('pause-menu').isVisible())await press(tab('pause'));
    await press(id('save-game'));return await read();
  };
  const openGrid=()=>press(id('open-grid-priority'));
  const playInterval=async()=>{
    const start=await page.locator('#clock').innerText();
    await press(id('close-menu'));
    await page.waitForFunction(start=>document.querySelector('#clock')?.innerText!==start,start);
    return await save();
  };
  const compare=(a,b,mode)=>{
    const dt=active(a,b);assert(dt>0);
    const factors=mode==='priority'?{drill:2/7,heater:1}:{drill:.5,heater:.5};
    const battery=a.gridBattery.energy-b.gridBattery.energy;
    const pressure=b.terraform.values.pressure-a.terraform.values.pressure;
    const heat=b.terraform.values.heat-a.terraform.values.heat;
    near(battery,5*dt);near(pressure,(.075+.120)*factors.drill*dt);near(heat,.060*factors.heater*dt);
    assert.deepEqual(b.buildings,fleet);assert.deepEqual(b.inventory,fixture.inventory);
    return {dt,battery,pressure,heat};
  };
  await page.evaluate(({key,fixture,touch})=>{
    localStorage.setItem(key,JSON.stringify(fixture));
    localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,shadows:false,mute:true}));
  },{key,fixture,touch});
  await page.reload();await press(id('continue-game'));
  const first=await save(); await openGrid();
  assert.match(await id('grid-priority-summary').innerText(),/5 kW available \/ 10 kW requested · 50% grid supply/);
  assert.match(await id('grid-group-drill_t1').innerText(),/2 installed · 2 \/ 7 kW delivered · 29% power/);
  assert.match(await id('grid-group-heater_t1').innerText(),/3 \/ 3 kW delivered · 100% power/);
  await id('grid-group-drill_t1').scrollIntoViewIfNeeded();
  await page.screenshot({path:resolve(out,`drill-grid-${label}-priority.png`)});
  const initial=compare(first,await playInterval(),'priority');
  await page.reload();await press(id('continue-game'));const loaded=await save();await openGrid();
  assert.equal(await id('grid-priority-heater_t1').inputValue(),'essential');
  const reloaded=compare(loaded,await playInterval(),'priority');
  await openGrid();await press(id('grid-priority-toggle'));
  const disabled=await save();assert.equal(disabled.gridPriority.enabled,false);
  const proportional=compare(disabled,await playInterval(),'proportional');
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log(JSON.stringify({label,initial,reloaded,proportional}));await context.close();
 }
} finally {await browser.close();}
