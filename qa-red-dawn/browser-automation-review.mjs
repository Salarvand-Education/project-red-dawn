import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { Resources } from '../src/gameplay/Resources.js';
import { Terrain } from '../src/world/Terrain.js';
import { EventBus } from '../src/core/EventBus.js';

// Run against the built adapter in a disposable loopback server and browser contexts.
const html=await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const old=process.env.RD_PRE_AUTOMATION ? await readFile(process.env.RD_PRE_AUTOMATION) : null;
const server=createServer((req,res)=>{
  const asset=req.url==='/' ? html : req.url==='/previous/' ? old : null;
  if (!asset) {res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(asset);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`;
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const key='project-red-dawn:save:v1';
const settings='project-red-dawn:settings:v1';
const output=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(output,{recursive:true});
const sources=new Resources(new THREE.Scene(),new EventBus(),new Terrain());
const node=sources.nodes.find(n=>n.id==='iron_1');
const terrain=new Terrain();
const x=node.x, z=node.z+2.4;
const pitch=Math.atan2(node.y+0.37-terrain.getHeightAt(x,z)-1.7,2.4);
const base={version:4,player:{x,z,yaw:0,pitch},stats:{oxygen:100,hydration:100,health:100},environment:{dayTime:0.38,dayCount:1},
 inventory:{items:{iron:20,titanium:10,silicon:10,cobalt:7}},
 buildings:[{kind:'wind_turbine',x:18,z:21,rotY:0}],resources:[],
 terraform:{schema:1,stage:1,values:{pressure:64,heat:50}}};
const saveAs=async page=>{
  await page.getByTestId('open-pause').click();
  await page.getByTestId('save-game').click();
  return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
};
const seed=async (page,data,touch=false)=>{
  await page.evaluate(({key,data,settings,touch})=>{
    localStorage.setItem(key,JSON.stringify(data));
    localStorage.setItem(settings,JSON.stringify({pointerLock:false,shadows:false,touch,mute:true}));
  },{key,data,settings,touch});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByTestId('continue-game').click();
};
const errors=[];
const watch=page=>page.on('pageerror',e=>errors.push(e.message));
const snap=(page,name)=>page.screenshot({path:resolve(output,`${name}.png`)});
try {
  if (process.env.RD_MOBILE_ONLY!=='1') {
    const desktop=await browser.newPage({viewport:{width:1280,height:800}});
    desktop.setDefaultTimeout(20000); watch(desktop);
    await desktop.goto(url);
    await desktop.locator('#pointer-lock').uncheck();
    await desktop.getByTestId('deploy').click();
    await desktop.getByTestId('open-build').click();
    for (const kind of ['field_crate','extractor_t1']) assert.equal(await desktop.getByTestId(`build-${kind}`).getAttribute('data-locked'),'true');
    await seed(desktop,base);
    await desktop.getByTestId('open-build').click();
    assert.equal(await desktop.getByTestId('build-extractor_t1').getAttribute('data-locked'),'false');
    assert.ok(await desktop.getByTestId('build-drill_t1').isVisible());
    await desktop.getByTestId('build-extractor_t1').click();
    await snap(desktop,'rd-automation-blue-sky-catalog');
    await desktop.getByRole('button',{name:'Select Extractor T1'}).click();
    await desktop.getByText('Mine a basic ore vein by hand first', {exact:false}).waitFor();
    assert.equal(await desktop.locator('#place').isDisabled(),true);
    await desktop.keyboard.press('b');
    await desktop.locator('#mine-progress').waitFor();
    await desktop.keyboard.down('e');
    await desktop.waitForFunction(()=>Number(document.querySelector('#mine-progress')?.value)>0.5);
    await desktop.waitForFunction(()=>Number(document.querySelector('#mine-progress')?.value)<0.2);
    await desktop.keyboard.up('e');
    await desktop.getByTestId('open-build').click();
    await desktop.getByTestId('build-extractor_t1').click();
    await desktop.getByRole('button',{name:'Select Extractor T1'}).click();
    await desktop.getByText('Links to Iron.',{exact:true}).waitFor();
    await desktop.keyboard.press('e');
    await desktop.getByText('Built Extractor T1',{exact:true}).waitFor();
    const staged=await saveAs(desktop);
    assert.ok(staged.automation.discovered.includes(node.id));
    assert.equal(staged.automation.structures[0].vein,node.id);
    assert.equal(staged.inventory.items.titanium,8);
    assert.equal(staged.inventory.items.silicon,7);
    assert.ok(staged.automation.structures[0].progress<36);
    assert.ok(staged.buildings.some(b=>b.kind==='extractor_t1'));
    const e=staged.buildings.find(b=>b.kind==='extractor_t1');
    // Seed near the end of the same authentic batch rather than spend 36 active seconds in software WebGL.
    const near=structuredClone(staged);
    near.automation.structures[0].progress=35.99999;
    near.player={...staged.player,x:e.x,z:e.z+3,yaw:0,pitch:-0.18};
    await seed(desktop,near);
    await desktop.getByText('Inspect Extractor T1',{exact:false}).waitFor();
    await desktop.keyboard.press('e');
    await desktop.getByTestId('automation-menu').waitFor({state:'visible'});
    // Open/close once if this fast interaction preceded the final active tick.
    if (await desktop.getByTestId('automation-take-iron').isDisabled()) {
      await desktop.getByTestId('close-menu').click();
      await desktop.waitForTimeout(1500);
      await desktop.keyboard.press('e');
    }
    assert.match(await desktop.getByTestId('automation-status').innerText(),/1\/6 units stored/);
    await snap(desktop,'rd-automation-extractor-output');
    await desktop.getByTestId('automation-toggle').click();
    assert.match(await desktop.getByTestId('automation-status').innerText(),/Paused by player/);
    await desktop.getByTestId('automation-take-iron').click();
    assert.match(await desktop.getByTestId('automation-status').innerText(),/0\/6 units stored/);
    await desktop.getByTestId('close-menu').click();
    const after=await saveAs(desktop);
    assert.equal(after.inventory.items.iron,near.inventory.items.iron+1);
    assert.equal(after.resources.find(r=>r.id===node.id).remaining,near.resources.find(r=>r.id===node.id).remaining-1);
    assert.equal(after.automation.structures[0].enabled,false);
    await desktop.reload();
    await desktop.getByTestId('continue-game').click();
    await desktop.getByText('Inspect Extractor T1',{exact:false}).waitFor();
    await desktop.keyboard.press('e');
    assert.match(await desktop.getByTestId('automation-status').innerText(),/Paused by player/);

    await desktop.close();
    console.log('Desktop mining, paid placement, finite extraction and save/reload passed.');
  }

  const phone=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  phone.setDefaultTimeout(20000); watch(phone);
  await phone.goto(url);
  const storage=structuredClone(base);
  const bx=25,bz=10;
  storage.player={...storage.player,x:bx,z:bz+3.0,yaw:0,pitch:Math.atan2(terrain.getHeightAt(bx,bz)+0.44-terrain.getHeightAt(bx,bz+3)-1.7,3)};
  storage.buildings.push({kind:'field_crate',x:bx,z:bz,rotY:0});
  await seed(phone,storage,true);
  try { await phone.locator('#prompt .prompt-sub').getByText('Open storage',{exact:true}).waitFor({timeout:8000}); }
  catch(error) { console.log(await phone.locator('#prompt').innerText()); await snap(phone,'rd-automation-mobile-diagnostics'); throw error; }
  await phone.locator('#touch-interact').tap();
  await phone.getByTestId('automation-menu').waitFor({state:'visible'});
  await phone.getByTestId('automation-put-iron').tap();
  assert.match(await phone.getByTestId('automation-iron').innerText(),/1 stored · 19 in suit/);
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await snap(phone,'rd-automation-crate-landscape');
  await phone.getByTestId('close-menu').tap();
  await phone.locator('#touch-deconstruct').tap();
  await phone.getByText('Empty this container before deconstructing it.',{exact:true}).waitFor();
  const phoneSave=await saveAs(phone);
  assert.equal(phoneSave.automation.structures[0].items.iron,1);
  assert.equal(phoneSave.inventory.items.iron,19);
  assert.ok(phoneSave.buildings.some(b=>b.kind==='field_crate'));
  const blocked=structuredClone(phoneSave);
  blocked.automation.structures[0].items={}; blocked.inventory.items.iron=999;
  await seed(phone,blocked,true);
  await phone.locator('#touch-deconstruct').tap();
  await phone.getByText('Make room for Iron before dismantling.',{exact:true}).waitFor();
  const blockedSave=await saveAs(phone);
  assert.equal(blockedSave.inventory.items.iron,999);
  assert.ok(blockedSave.buildings.some(b=>b.kind==='field_crate'));
  const room=structuredClone(blockedSave); room.inventory.items.iron=996;
  await seed(phone,room,true);
  await phone.locator('#touch-deconstruct').tap();
  await phone.getByText('Removed Field Crate (materials refunded)',{exact:true}).waitFor();
  const removed=await saveAs(phone);
  assert.equal(removed.inventory.items.iron,999);
  assert.ok(!removed.buildings.some(b=>b.kind==='field_crate'));
  assert.equal(removed.automation.structures.length,0);
  if (old) {
    const rollback=await browser.newPage({viewport:{width:1280,height:800}});
    watch(rollback);await rollback.goto(url);await seed(rollback,phoneSave);
    const beforeRollback=await rollback.evaluate(k=>localStorage.getItem(k),key);
    await rollback.goto(url+'previous/');
    await rollback.getByTestId('continue-game').click();
    assert.equal(await rollback.evaluate(k=>localStorage.getItem(k),key),beforeRollback);
    const lossy=await saveAs(rollback);
    assert.equal(lossy.automation,undefined);
    assert.ok(!lossy.buildings.some(b=>b.kind==='field_crate'));
    await rollback.evaluate(([k,raw])=>localStorage.setItem(k,raw),[key,beforeRollback]);
    await rollback.goto(url);
    await rollback.getByTestId('continue-game').click();
    assert.equal(await rollback.evaluate(k=>localStorage.getItem(k),key),beforeRollback);
    await rollback.close();
    console.log('Disposable rollback: old build continues base content but overwrites automation on Save; restoring original bytes recovers it.');
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({cleanPageErrors:errors.length,desktopRan: process.env.RD_MOBILE_ONLY!=='1',manualCrateAndFullRemovalBlockedOnTouch:true},null,2));
} finally { await browser.close(); await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())); }
