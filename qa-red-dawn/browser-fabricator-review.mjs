import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Terrain } from '../src/world/Terrain.js';

const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const html=await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const server=createServer((req,res)=>{
  if (req.url!=='/') { res.writeHead(404).end(); return; }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}); res.end(html);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const url=`http://127.0.0.1:${server.address().port}/`, storage='project-red-dawn:save:v1';
const output=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(output,{recursive:true});
const terrain=new Terrain(), errors=[];
const crate={kind:'field_crate',x:30,z:8.4,rotY:0};
const crateAnchor='field_crate:3000:840';
const base={version:4,player:{x:25,z:13,yaw:0,pitch:-0.10},environment:{dayTime:.40,dayCount:1},stats:{oxygen:100,hydration:100,health:100},
  inventory:{items:{iron:30,brine:4,silicon:12,cobalt:2,ice:2}},
  buildings:[{kind:'wind_turbine',x:18,z:22,rotY:0},crate],resources:[],
  terraform:{schema:1,stage:2,values:{pressure:830,heat:690}},
  automation:{schema:1,discovered:[],structures:[{anchor:crateAnchor,vein:null,items:{cobalt:5,ice:4},progress:0,enabled:true}]}};
const id=(p,s)=>p.getByTestId(s);
const pose=(b,center,dist=3)=>({x:b.x,z:b.z+dist,yaw:0,pitch:Math.atan2(terrain.getHeightAt(b.x,b.z)+center-terrain.getHeightAt(b.x,b.z+dist)-1.7,dist)});
const seed=async(p,data,touch=false)=>{
  await p.evaluate(({storage,data,touch})=>{localStorage.setItem(storage,JSON.stringify(data));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,shadows:false,mute:true}));},{storage,data,touch});
  await p.reload({waitUntil:'domcontentloaded'});await id(p,'continue-game').click();
};
const save=async(p)=>{
  if(await id(p,'automation-menu').isVisible())await id(p,'close-menu').click();
  await id(p,'open-pause').click();await id(p,'save-game').click();
  return p.evaluate(key=>JSON.parse(localStorage.getItem(key)),storage);
};
const snap=(p,name)=>p.screenshot({path:resolve(output,`${name}.png`)});
const watch=p=>{p.setDefaultTimeout(22000);p.on('pageerror',e=>errors.push(e.message));};
const inspect=async(p,label)=>{
  await p.locator('#prompt').getByText(`Inspect ${label}`,{exact:false}).waitFor();
  await p.keyboard.press('e');await id(p,'automation-menu').waitFor();
};
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});watch(page);await page.goto(url);
  const blue=structuredClone(base);blue.terraform={schema:1,stage:1,values:{pressure:64,heat:50}};
  await seed(page,blue);await id(page,'open-build').click();
  assert.equal(await id(page,'build-fabricator_t1').getAttribute('data-locked'),'true');
  await seed(page,base);await id(page,'open-build').click();
  assert.equal(await id(page,'build-fabricator_t1').getAttribute('data-locked'),'false');
  await id(page,'build-fabricator_t1').click();
  await page.getByRole('button',{name:'Select Fabricator T1'}).click();
  await page.waitForFunction(()=>!document.querySelector('#place').disabled);
  await page.keyboard.press('e');await page.getByText('Built Fabricator T1',{exact:true}).waitFor();
  const paid=await save(page), fab=paid.buildings.find(b=>b.kind==='fabricator_t1'); assert.ok(fab);
  assert.equal(paid.inventory.items.iron,25);assert.equal(paid.inventory.items.silicon,9);assert.equal(paid.inventory.items.brine,3);
  paid.player=pose(fab,.95);
  await seed(page,paid);await inspect(page,'Fabricator T1');
  await id(page,'fab-source').selectOption(crateAnchor);
  await id(page,'fab-recipe').selectOption('oxygen_capsule');
  await id(page,'fab-target').selectOption('1');
  assert.match(await id(page,'fab-input-cobalt').innerText(),/2 per batch · 5 in crate/);
  await id(page,'close-menu').click();await page.waitForTimeout(1600);
  await inspect(page,'Fabricator T1');
  assert.match(await id(page,'fab-status').innerText(),/Ingredients reserved/);
  await snap(page,'rd-fabricator-desktop-reservation');
  const held=await save(page);
  assert.ok(held.fabrication.structures[0].signature);
  assert.equal(held.automation.structures[0].items.cobalt,5,'reservation does not spend ingredients early');
  const withCrate=structuredClone(held);withCrate.player=pose(crate,.46);
  await seed(page,withCrate);await inspect(page,'Field Crate');
  assert.match(await id(page,'automation-cobalt').innerText(),/2 reserved/);
  await id(page,'automation-take-cobalt').click();
  assert.equal(await id(page,'automation-take-cobalt').isDisabled(),true);
  const withdrawn=await save(page);
  assert.equal(withdrawn.automation.structures[0].items.cobalt,2);assert.equal(withdrawn.inventory.items.cobalt,5);
  // Only the countdown is advanced near completion; all stock, holds and output use the real game after load.
  const near=structuredClone(withdrawn);near.player=pose(fab,.93);near.fabrication.structures[0].progress=15.99999;
  await seed(page,near);await inspect(page,'Fabricator T1');
  await id(page,'fab-output-oxygen_capsule').waitFor();
  assert.match(await id(page,'fab-status').innerText(),/Output target reached/);
  await id(page,'fab-take-oxygen_capsule').click();
  const collected=await save(page);
  assert.equal(collected.automation.structures[0].items.cobalt,undefined);
  assert.equal(collected.inventory.items.oxygen_capsule,1);
  assert.equal(collected.inventory.items.cobalt,5);
  assert.equal(collected.fabrication.structures[0].signature,null);
  await page.close();

  const phone=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});watch(phone);await phone.goto(url);
  const paused=structuredClone(held);paused.player=pose(fab,.92);paused.fabrication.structures[0].enabled=false;
  await seed(phone,paused,true);
  await phone.locator('#prompt .prompt-sub').getByText('Open storage',{exact:true}).waitFor();
  await phone.locator('#touch-interact').tap();await id(phone,'automation-menu').waitFor();
  assert.match(await id(phone,'fab-status').innerText(),/Paused by player/);
  await id(phone,'fab-cancel').tap();
  assert.match(await id(phone,'fab-status').innerText(),/No ingredients reserved/);
  assert.equal(await id(phone,'fab-recipe').isDisabled(),false);
  await id(phone,'fab-recipe').selectOption('water_bottle');
  assert.match(await id(phone,'fab-input-ice').innerText(),/1 per batch · 4 in crate · 0 held · keep 1/);
  await snap(phone,'rd-fabricator-landscape-cancel');
  await id(phone,'fab-input-ice').scrollIntoViewIfNeeded();
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await snap(phone,'rd-fabricator-landscape-input');
  const cancelled=await save(phone);
  assert.equal(cancelled.automation.structures[0].items.cobalt,5);
  assert.equal(cancelled.fabrication.structures[0].signature,null);
  assert.equal(cancelled.fabrication.structures[0].recipe,'water_bottle');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({paidPlacement:true,stageLock:true,explicitLink:true,heldStockProtectedAcrossReload:true,realSettlementAndCollection:true,nearFinishFixture:true,touchCancelReleasedWithoutSpending:true,uncaughtPageErrors:errors.length},null,2));
} finally {await browser.close();await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
