import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fixture } from './basin-replay.mjs';
import { freshPollination } from '../src/gameplay/ecology/PollinatorLink.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
await mkdir(out,{recursive:true});
const url='http://127.0.0.1:3017/?ecology=basin';
const key='project-red-dawn:save:ecology-basin-local:v1';
const settings='project-red-dawn:settings:v1';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','3017','--strictPort'],{stdio:'inherit'});
let browser, snapshotHost;
try {
  let ready=false;
  for(let i=0;i<60;i++){
    try{ const r=await fetch(url); if(r.ok) {ready=true;break;} }catch{}
    await new Promise(r=>setTimeout(r,150));
  }
  assert.ok(ready,'local Vite reachable');
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
    args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const errors=[];
  async function make(initial) {
    const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
    await context.addInitScript(({key,initial,settings})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));
      localStorage.setItem(settings,JSON.stringify({pointerLock:false,mute:true,shadows:false}));
    },{key,initial,settings});
    const page=await context.newPage(); page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{if(msg.type()==='error')console.log('browser console:',msg.text());});
    return page;
  }
  const load=async page=>{
    await page.goto(url,{waitUntil:'networkidle'});
    await page.getByTestId('continue-game').click();
    await page.locator('#ecology-basin').waitFor({state:'visible'});
  };
  const take=async(page,name,appearance)=>{
    await page.waitForFunction(expected=>document.getElementById('ecology-basin')?.dataset.appearance===expected,appearance,{timeout:60000});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await page.screenshot({path:resolve(out,`${name}.png`)});
  };
  const page=await make(fixture());
  await load(page);
  await take(page,'e1-zal-basin-dry','dry');
  await page.getByRole('button',{name:'Thaw ice'}).click();
  await page.waitForFunction(()=>document.getElementById('ecology-basin')?.dataset.wetReady==='true');
  await take(page,'e1-zal-basin-wet','wet');
  await page.getByRole('button',{name:'Filter water'}).click();
  await page.getByRole('button',{name:'Sow native plants'}).click();
  await page.waitForFunction(()=>document.getElementById('ecology-basin')?.dataset.growthPhase==='mid');
  await page.screenshot({path:resolve(out,'e1-zal-basin-mid.png')});
  await take(page,'e1-zal-basin-green','green');
  await page.getByRole('button',{name:'Harvest water fruit'}).click();
  await page.waitForFunction(()=>document.getElementById('ecology-basin')?.dataset.pondOxygen==='45'&&document.getElementById('ecology-basin')?.dataset.pondAlgae==='66');
  await page.getByTestId('open-pause').click();
  await page.getByTestId('save-game').click();
  const readSaved= page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const saved=await readSaved(page);
  const {aquatic:pond,...e2Compatible}=saved.ecologyBasin;
  assert.deepEqual(e2Compatible,{schema:3,zoneId:'southwest-basin',stageId:'rain',wet:true,growth:4,seeded:true,harvested:true,reserve:1,accumulator:0,pollination:freshPollination()});
  assert.ok(pond.water===60 && pond.fish===0 && pond.frogs===0);
  assert.equal(saved.inventory.items.ice,1);
  assert.equal(saved.inventory.items.water_bottle,3);
  assert.ok(saved.stats.hydration>65&&saved.stats.hydration<=80,`Unexpected saved hydration: ${saved.stats.hydration}`);
  assert.equal(await page.evaluate(()=>localStorage.getItem('project-red-dawn:save:v1')),null,'pilot does not touch ordinary save');
  await load(page);
  assert.equal(await page.locator('#ecology-basin').getAttribute('data-appearance'),'green');
  assert.equal(await page.getByRole('button',{name:'Harvest water fruit'}).isVisible(),false);
  await page.getByTestId('open-pause').click();
  await page.getByTestId('save-game').click();
  assert.deepEqual((await readSaved(page)).ecologyBasin,saved.ecologyBasin);
  // Deliberately not a game server. A fresh client reads canonical JSON over a separate local connection.
  const wire=JSON.stringify(saved);
  snapshotHost=createServer((_request,response)=>{
    response.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});
    response.end(wire);
  });
  snapshotHost.listen(0,'127.0.0.1');
  await once(snapshotHost,'listening');
  const freshRequest = await browser.newContext();
  const response=await freshRequest.request.get(`http://127.0.0.1:${snapshotHost.address().port}/snapshot`);
  assert.equal(await response.text(),wire);
  const late=await make(await response.json());
  await freshRequest.close();
  await load(late);
  assert.equal(await late.locator('#ecology-basin').getAttribute('data-appearance'),'green');
  await late.getByTestId('open-pause').click();
  await late.getByTestId('save-game').click();
  const newcomer=(await readSaved(late)).ecologyBasin;
  assert.deepEqual(newcomer,saved.ecologyBasin);
  assert.deepEqual(errors,[]);
  const summary={browser:'Chrome/WebGL, separate local profiles', controls:['thaw','filter','sow','harvest','save','continue'],
    pilotSaveSlotIsolated:true,savedEcology:saved.ecologyBasin,freshReaderEcology:newcomer,hydration:saved.stats.hydration,
    visibleCaptures:['e1-zal-basin-dry.png','e1-zal-basin-wet.png','e1-zal-basin-mid.png','e1-zal-basin-green.png'],uncaughtPageErrors:errors,
    scope:'New reader fetched canonical JSON over a local fixture endpoint; no actual online room integration.'};
  await writeFile(resolve(out,'basin-browser-results.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
}finally{snapshotHost?.close(); if(browser)await browser.close(); server.kill();}
