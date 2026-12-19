import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fixture } from './basin-replay.mjs';
import { settledBasin,shelfPose } from './pollinator-replay.mjs';
import { SHELF } from '../src/gameplay/ecology/PollinatorLink.js';
import { BASIN } from '../src/gameplay/ecology/BasinPilot.js';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const out=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(out,{recursive:true});
const url='http://127.0.0.1:3018/?ecology=basin';
const key='project-red-dawn:save:ecology-basin-local:v1';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','3018','--strictPort'],{stdio:'inherit'});
let browser,snapshotServer;
try {
  let ready=false;
  for(let i=0;i<60;i++){
    try{if((await fetch(url)).ok){ready=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,150));
  }
  assert.ok(ready);
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
    args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  const init={...fixture(settledBasin()),player:shelfPose};
  async function make(initial){
    const context=await browser.newContext({viewport:{width:1140,height:720},deviceScaleFactor:1});
    await context.addInitScript(({key,initial})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));
      localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false}));
    },{key,initial});
    const page=await context.newPage(); page.on('pageerror',e=>errors.push(e.message));
    await load(page);
    return page;
  }
  async function load(page){await page.goto(url,{waitUntil:'networkidle'}); await page.getByTestId('continue-game').click();}
  const waitForView=(page,checks,timeout=42000)=>page.waitForFunction(checks=>{
    const e=document.getElementById('ecology-basin');
    return e&&!e.hidden&&Object.entries(checks).every(([k,v])=>e.dataset[k]===v);
  },checks,{timeout});
  const getSave=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  async function persist(page){
    await page.getByTestId('open-pause').click();
    await page.getByTestId('save-game').click();
    return getSave(page);
  }
  async function walk(page,direction,zone){
    await page.keyboard.down(direction);
    try { await waitForView(page,{zone}); }
    finally { await page.keyboard.up(direction); }
  }
  const capture=(page,name)=>page.screenshot({path:resolve(out,name)});
  const page=await make(init);
  await waitForView(page,{zone:SHELF.id,habitat:'bare'});
  await page.getByRole('button',{name:'Plant shelf'}).click();
  await waitForView(page,{zone:SHELF.id,habitat:'isolated',flowers:'40',pollinators:'0'});
  await capture(page,'e2-shelf-isolated.png');
  await walk(page,'a',BASIN.id);
  await page.getByRole('button',{name:'Open pollinator corridor'}).click();
  await walk(page,'d',SHELF.id);
  await waitForView(page,{zone:SHELF.id,habitat:'pods',flowers:'100',pollinators:'100',pondOxygen:'45',pondAlgae:'66'});
  const visible=await persist(page);
  assert.equal(visible.inventory.items.water_bottle,1);
  assert.equal(visible.ecologyBasin.pollination.podTicks,3);
  // Re-open at the exact control camera for comparison. The retained ecology is read from the real game save.
  const comparison=await make({...visible,player:shelfPose});
  await waitForView(comparison,{zone:SHELF.id,habitat:'pods',flowers:'100',pollinators:'100',pondOxygen:'45',pondAlgae:'66'});
  await capture(comparison,'e2-shelf-connected.png');
  await comparison.close();
  await load(page);
  await waitForView(page,{zone:SHELF.id,habitat:'pods'});
  await page.getByRole('button',{name:'Harvest pollinated pods'}).click();
  await waitForView(page,{zone:SHELF.id,habitat:'harvested'});
  const saved=await persist(page);
  assert.equal(saved.inventory.items.water_bottle,3);
  const expected=saved.ecologyBasin;
  assert.equal(expected.pollination.harvested,true);
  await load(page);
  await waitForView(page,{zone:SHELF.id,habitat:'harvested'});
  assert.equal(await page.getByRole('button',{name:'Harvest pollinated pods'}).isVisible(),false);
  const reloaded=await persist(page);
  assert.deepEqual(reloaded.ecologyBasin,expected);
  assert.equal(await page.evaluate(()=>localStorage.getItem('project-red-dawn:save:v1')),null);
  const wire=JSON.stringify(saved);
  snapshotServer=createServer((_req,res)=>{res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(wire);});
  snapshotServer.listen(0,'127.0.0.1');
  await once(snapshotServer,'listening');
  const fetchContext=await browser.newContext();
  const response=await fetchContext.request.get(`http://127.0.0.1:${snapshotServer.address().port}/snapshot`);
  assert.equal(await response.text(),wire);
  const newcomer=await make(await response.json());
  await fetchContext.close();
  await waitForView(newcomer,{zone:SHELF.id,habitat:'harvested',flowers:'100',pollinators:'100'});
  assert.deepEqual((await persist(newcomer)).ecologyBasin,expected);
  assert.deepEqual(errors,[]);
  const summary={ realKeyboardTraversals:['shelf to basin','basin to shelf'], actions:['plant shelf','open corridor','harvest pods'],
    withdrawnWaterBottles:1,rewardWaterBottles:2,control:{flowers:40,pollinators:0},connected:{flowers:100,pollinators:100},
    sameCameraCaptures:['e2-shelf-isolated.png','e2-shelf-connected.png'],
    exactReloadAndFixtureNewReader:true,normalSaveSlotUntouched:true,finalState:expected,uncaughtPageErrors:errors,
    scope:'Local WebGL and fixture snapshot read, not live co-op.' };
  await writeFile(resolve(out,'e2-pollinator-browser.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
}finally{snapshotServer?.close();if(browser)await browser.close();server.kill();}
