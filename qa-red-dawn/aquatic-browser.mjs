import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fixture } from './basin-replay.mjs';
import { e2Mature } from './aquatic-replay.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const out=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';
await mkdir(out,{recursive:true});
const url='http://127.0.0.1:3019/?ecology=basin';
const key='project-red-dawn:save:ecology-basin-local:v1';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','3019','--strictPort'],{stdio:'inherit'});
let browser,snapshot;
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
  const load=async page=>{
    await page.goto(url,{waitUntil:'networkidle'});
    await page.getByTestId('continue-game').click();
    await page.locator('#ecology-basin').waitFor({state:'visible'});
  };
  const make=async initial=>{
    const ctx=await browser.newContext({viewport:{width:1000,height:650},deviceScaleFactor:1});
    await ctx.addInitScript(({key,initial})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));
      localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false}));
    },{key,initial});
    const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
    await load(page);return page;
  };
  const view=(page,checks)=>page.waitForFunction(checks=>{
    const panel=document.getElementById('ecology-basin');
    return panel&&!panel.hidden&&Object.entries(checks).every(([name,value])=>panel.dataset[name]===value);
  },checks,{timeout:42000});
  const checkStable=(page)=>view(page,{pondWater:'60',pondFish:'68',pondFrogs:'61',pondOxygen:'74',pondAlgae:'53'});
  const press=(page,name)=>page.getByRole('button',{name}).click({timeout:42000});
  const persist=async page=>{
    await page.getByTestId('open-pause').click();
    await page.getByTestId('save-game').click();
    return page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  };
  const take=(page,file)=>page.screenshot({path:resolve(out,file)});
  const baseline=fixture(e2Mature);
  baseline.player={x:-26,z:-29.5,yaw:Math.PI,pitch:-.34};
  const page=await make(baseline);
  await page.getByText('Pond life',{exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Release trial fish'}).isVisible(),false);
  await press(page,'Plant refuge');
  await press(page,'Release trial fish');
  await press(page,'Release trial frogs');
  await checkStable(page);
  await take(page,'e3-pond-balanced.png');
  await press(page,'Install water gate');
  await press(page,'Raise water');
  await view(page,{pondWater:'88',pondFish:'95',pondFrogs:'0',pondOxygen:'83',pondAlgae:'36'});
  assert.equal(await page.getByRole('button',{name:'Log habitat survey'}).isVisible(),false);
  await take(page,'e3-pond-raised.png');
  await press(page,'Restore shallow edge');
  await press(page,'Release trial frogs');
  await checkStable(page);
  await press(page,'Log habitat survey');
  await view(page,{pondSurveyed:'true'});
  await take(page,'e3-pond-recovered.png');
  const save=await persist(page);
  assert.equal(save.ecologyBasin.schema,3);
  assert.deepEqual(save.ecologyBasin.pollination,e2Mature.pollination);
  assert.equal(save.inventory.items.ice,3);
  assert.equal(save.inventory.items.water_bottle,1);
  await load(page);
  await view(page,{pondSurveyed:'true'});
  assert.deepEqual((await persist(page)).ecologyBasin,save.ecologyBasin);
  assert.equal(await page.evaluate(()=>localStorage.getItem('project-red-dawn:save:v1')),null);
  const wire=JSON.stringify(save);
  snapshot=createServer((_req,res)=>{res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(wire);});
  snapshot.listen(0,'127.0.0.1'); await once(snapshot,'listening');
  const reader=await browser.newContext();
  const response=await reader.request.get(`http://127.0.0.1:${snapshot.address().port}/snapshot`);
  assert.equal(await response.text(),wire);
  const other=await make(await response.json());
  await reader.close();
  await view(other,{pondSurveyed:'true'});
  assert.deepEqual((await persist(other)).ecologyBasin,save.ecologyBasin);
  assert.deepEqual(errors,[]);
  const summary={stage:'rain',migratedSourceSchema:2,savedSchema:3,pond:{normal:{water:60,fish:68,frogs:61},raised:{water:88,fish:95,frogs:0},
    recovered:save.ecologyBasin.aquatic},e2PollinatorStatePreserved:true,normalSaveSlotUntouched:true,
    submittedOnce:true,exactContinuedAndIndependentLocalSnapshot:true,uncaughtPageErrors:errors,scope:'Local WebGL and fixture snapshot read only.'};
  await writeFile(resolve(out,'e3-aquatic-browser.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify(summary,null,2));
}finally{snapshot?.close();if(browser)await browser.close();server.kill();}
