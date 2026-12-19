import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Terrain } from '../src/world/Terrain.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??undefined,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const html=pathToFileURL(resolve(process.env.RD_GRID_HTML??'dist/solo-standalone.html')).href;
const beforeHtml=process.env.RD_GRID_BASE_HTML ? pathToFileURL(resolve(process.env.RD_GRID_BASE_HTML)).href : null;
const output=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';await mkdir(output,{recursive:true});
const terrain=new Terrain(), errors=[], requests=[];
const key='project-red-dawn:save:v1';
const at=(kind,x,z)=>({kind,x,z,rotY:0});
const here=(x,z)=>({x,z,yaw:0,pitch:-.1});
const condition={oxygen:50,hydration:100,health:100};
const stage2={schema:1,stage:2,values:{pressure:830,heat:690,water:0}};
const stage3={schema:1,stage:3,values:{pressure:830,heat:690,water:1570,oxygen:0,biomass:0}};
const basic={version:4,player:here(18,16),environment:{dayTime:.41,dayCount:1},stats:condition,inventory:{items:{iron:12}},resources:[]};
const short={...basic,terraform:stage2,buildings:[at('wind_turbine',22,17),at('climate_array',34,10),at('condenser',26,12)]};
const focusFor=(x,z,height,d)=>({x,z:z+d,yaw:0,pitch:Math.atan2(terrain.getHeightAt(x,z)+height-terrain.getHeightAt(x,z+d)-1.7,d)});
const watch=(p)=>{p.setDefaultTimeout(22000);p.on('pageerror',error=>errors.push(error.message));p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});};
const id=(p,k)=>p.getByTestId(k);
const snap=(p,label)=>p.screenshot({path:resolve(output,`${label}.png`)});
const menuTab=(p,k)=>p.locator(`button[data-open="${k}"]`);
const expected=(p,k,regexp)=>id(p,k).innerText().then(value=>assert.match(value,regexp));

async function boot(p,fixture,touch=false,url=html) {
  if(p.url()!==url)await p.goto(url);
  await p.evaluate(({key,fixture,touch})=>{
    localStorage.setItem(key,JSON.stringify(fixture));
    localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,shadows:false,mute:true}));
  },{key,fixture,touch});
  await p.reload({waitUntil:'domcontentloaded'});await id(p,'continue-game').click();
  await p.locator('#power-number').waitFor();
}
async function open(p) {
  if(!(await p.locator('#game-menu').isVisible()))await id(p,'open-pause').click();
  await id(p,'open-grid-priority').click();await id(p,'grid-menu').waitFor();
}
async function save(p) {
  if(!(await p.locator('#game-menu').isVisible())) await id(p,'open-pause').click();
  else if(!(await id(p,'pause-menu').isVisible()))await menuTab(p,'pause').click();
  await id(p,'save-game').click();
  return p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
}
async function resumeAndRun(p,ms=1300) {await id(p,'close-menu').click();await p.waitForTimeout(ms);}

try {
  const desk=await browser.newPage({viewport:{width:1280,height:800}});watch(desk);
  await boot(desk,short);await open(desk);
  await expected(desk,'grid-priority-summary',/Proportional sharing/);
  assert.equal(await id(desk,'grid-priority-condenser').isDisabled(),true);
  const off=await save(desk);assert.equal(off.gridPriority,undefined);assert.deepEqual(off.buildings,short.buildings);
  let differential=false;
  if(beforeHtml){
    const base=await browser.newPage({viewport:{width:1280,height:800}});watch(base);await boot(base,short,false,beforeHtml);
    const preceding=await save(base);
    assert.equal(await desk.locator('#power-number').innerText(),await base.locator('#power-number').innerText());
    assert.equal(await desk.locator('#power-mode').innerText(),await base.locator('#power-mode').innerText());
    assert.deepEqual(Object.keys(off).sort(),Object.keys(preceding).sort());assert.deepEqual(off.buildings,preceding.buildings);
    assert.deepEqual(off.inventory,preceding.inventory);await base.close();differential=true;
  }
  await open(desk);await id(desk,'grid-priority-toggle').click();
  await id(desk,'grid-priority-climate_array').selectOption('essential');await id(desk,'grid-priority-condenser').selectOption('deferred');
  await expected(desk,'grid-tier-essential',/5 \/ 7 kW/);await expected(desk,'grid-tier-deferred',/0 \/ 8 kW/);
  await expected(desk,'grid-group-condenser',/0% power/);await expected(desk,'grid-priority-summary',/33% grid supply/);
  await snap(desk,'rd-grid-desktop-condenser-deferred');
  const selected=await save(desk);assert.deepEqual(selected.gridPriority,{schema:1,enabled:true,overrides:{climate_array:'essential',condenser:'deferred'}});
  // Same pre-completion payload is used for both tests; the actual game completes or withholds the output.
  const withCup={...selected,player:focusFor(26,12,.95,3),condenserWater:{schema:1,entries:[{key:'2600:1200:0',progress:59.97,bottles:0}]}};
  await boot(desk,withCup);await desk.waitForTimeout(1100);
  const shed=await save(desk);assert.equal(shed.condenserWater.entries[0].bottles,0);assert.equal(shed.condenserWater.entries[0].progress,59.97);
  near(shed.terraform.values.water,withCup.terraform.values.water);
  await open(desk);await id(desk,'grid-priority-climate_array').selectOption('deferred');await id(desk,'grid-priority-condenser').selectOption('essential');
  await expected(desk,'grid-group-condenser',/63% power/);
  await snap(desk,'rd-grid-desktop-condenser-essential');
  await resumeAndRun(desk);
  const powered=await save(desk);assert.equal(powered.condenserWater.entries[0].bottles,1);assert.ok(powered.terraform.values.water>shed.terraform.values.water);
  await desk.reload();await id(desk,'continue-game').click();await open(desk);
  assert.equal(await id(desk,'grid-priority-condenser').inputValue(),'essential');
  await id(desk,'grid-priority-toggle').click();await expected(desk,'grid-priority-summary',/Proportional sharing/);
  const disabled=await save(desk);assert.equal(disabled.gridPriority.enabled,false);
  await desk.reload();await id(desk,'continue-game').click();await open(desk);
  await expected(desk,'grid-priority-summary',/Proportional sharing/);
  assert.equal(await id(desk,'grid-priority-condenser').isDisabled(),true);

  // Existing battery at night, with the simulation paused throughout the repeated projections.
  const night={...short,environment:{dayTime:0,dayCount:1},buildings:short.buildings.filter(b=>b.kind!=='wind_turbine'),
    gridBattery:{schema:1,installed:true,energy:150}};
  await boot(desk,night);const before=await save(desk);
  assert.ok(before.gridBattery.energy>0&&before.gridBattery.energy<=150);
  await open(desk);await id(desk,'grid-priority-toggle').click();await id(desk,'grid-priority-condenser').selectOption('essential');
  await expected(desk,'grid-tier-essential',/5 \/ 8 kW/);
  await id(desk,'grid-priority-toggle').click();await id(desk,'grid-priority-toggle').click();
  const after=await save(desk);assert.equal(after.gridBattery.energy,before.gridBattery.energy);
  await desk.close();

  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});watch(phone);
  const air={...basic,player:here(40,22),terraform:stage3,
    buildings:[at('wind_turbine',32,22),at('climate_array',29,20),at('oxygen_outpost',40,20),at('heater_t1',35,29)],
    gridPriority:{schema:1,enabled:true,overrides:{climate_array:'essential',oxygen_outpost:'deferred'}}};
  await boot(phone,air,true);await phone.waitForTimeout(1150);await open(phone);
  await expected(phone,'grid-group-oxygen_outpost',/0% power/);
  const beforeRefill=await save(phone);assert.ok(beforeRefill.stats.oxygen<50);
  await open(phone);await id(phone,'grid-priority-climate_array').selectOption('deferred');await id(phone,'grid-priority-oxygen_outpost').selectOption('essential');
  await expected(phone,'grid-group-oxygen_outpost',/100% power/);await expected(phone,'grid-priority-summary',/42% grid supply/);
  assert.equal(await phone.evaluate(()=>document.documentElement.classList.contains('phone-landscape')),true);
  await snap(phone,'rd-grid-rotated-touch-tiers-raw');
  await id(phone,'grid-group-oxygen_outpost').scrollIntoViewIfNeeded();
  await snap(phone,'rd-grid-rotated-touch-outpost-raw');
  await id(phone,'close-menu').tap();await phone.waitForTimeout(1450);
  const refill=await save(phone);assert.ok(refill.stats.oxygen>beforeRefill.stats.oxygen+1);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log(JSON.stringify({differential,condenserUnservedBottles:0,condenserPoweredBottles:1,
    waterRateTransferredToCondenser:true,batteryPreviewEnergyUnchanged:after.gridBattery.energy,
    outpostRealOxygenBefore:beforeRefill.stats.oxygen,outpostRealOxygenAfter:refill.stats.oxygen,
    policyContinues:true,offPersists:true,rotatedTouch:true,pageErrors:errors.length,externalRequests:requests.length},null,2));
} finally {await browser.close();}

function near(a,b){assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);}
