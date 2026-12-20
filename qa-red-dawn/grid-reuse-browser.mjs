import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const builds=new Map(await Promise.all([['before',process.env.RD_OLD_SOLO],['after',process.env.RD_CANDIDATE]].map(async ([name,path])=>['/'+name,await readFile(path)])));
const host=createServer((req,res)=>{const bytes=builds.get(req.url);res.writeHead(bytes?200:404,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(bytes);});
host.listen(0,'127.0.0.1');await once(host,'listening');
const save={version:4,savedAt:1700000000000,player:{x:18,z:24,yaw:0,pitch:-.13},stats:{oxygen:85,hydration:85,health:100},environment:{dayTime:.08,dayCount:2},terraform:{schema:1,stage:1,values:{pressure:64,heat:50,oxygen:0,water:0,biomass:0}},resources:[],buildings:[{kind:'crafting_station',x:18,z:21,rotY:0},{kind:'drill_t1',x:25,z:21,rotY:0},{kind:'solar_panel',x:26,z:17,rotY:0}],inventory:{items:{}},gridBattery:{schema:1,installed:true,energy:120}};
const key='project-red-dawn:save:v1', out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';await mkdir(out,{recursive:true});
let browser,baseline;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const name of ['before','after']){
  const ctx=await browser.newContext({viewport:{width:1050,height:710},deviceScaleFactor:.75});
  await ctx.addInitScript(({save,key})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save));
   localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,shadows:false,mute:true}));
   // Isolate dispatch/UI from ordinary elapsed-time differences between browsers.
   const raf=window.requestAnimationFrame.bind(window), now=1000;
   performance.now=()=>now;
   window.requestAnimationFrame=fn=>raf(ts=>fn(fn.name==='bound _tick'?now:ts));
   const Format=Intl.NumberFormat;window.gridFormatterCount=0;
   Intl.NumberFormat=new Proxy(Format,{construct(target,args){window.gridFormatterCount++;return Reflect.construct(target,args);}});
  },{save,key});
  const page=await ctx.newPage();page.setDefaultTimeout(14000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const id=n=>page.getByTestId(n), tab=n=>page.locator(`#game-menu [data-open=${n}]`), raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
  await page.goto(`http://127.0.0.1:${host.address().port}/${name}`);
  await id('continue-game').click();await id('open-pause').click();
  const count=()=>page.evaluate(()=>window.gridFormatterCount), initial=await count();
  await tab('grid').click(); const reserve=id('grid-battery-reserve'), mode=id('grid-priority-summary'), toggle=id('grid-priority-toggle'), drill=id('grid-priority-drill_t1');
  await reserve.waitFor();const reserveInitial=await reserve.innerText();assert.match(reserveInitial,/40% stored\. Discharging\. Estimated time to empty: 30 s/);
  const firstOpen=(await count())-initial;
  const initialToggle=await toggle.elementHandle();assert(initialToggle);
  const initialSelector=await drill.elementHandle();assert(initialSelector);
  for(let n=0;n<3;n++)await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  await drill.focus();await drill.selectOption('deferred');
  assert(await drill.evaluate(e=>document.activeElement===e));
  const reused=await page.evaluate(([toggle,drill])=>toggle===document.querySelector('[data-testid=grid-priority-toggle]')&&drill===document.querySelector('[data-testid=grid-priority-drill_t1]'),[initialToggle,initialSelector]);
  assert.equal(reused,name==='after');
  const repeated=(await count())-initial-firstOpen;
  if(name==='after'){assert.equal(firstOpen,1);assert.equal(repeated,0);}else{assert(firstOpen>1);assert(repeated>0);}
  assert.equal(await reserve.innerText(),reserveInitial);
  assert.equal(await raw(),JSON.stringify(save),'policy preview does not write expedition');
  const view=[await reserve.innerText(),await mode.innerText(),await id('grid-priority-tiers').innerText(),await id('grid-group-drill_t1').innerText()];
  await page.screenshot({path:join(out,`${name}.png`)});
  await tab('pause').click();await id('save-game').click();
  const persisted=JSON.parse(await raw());
  assert.equal(persisted.gridPriority.enabled,true);assert.equal(persisted.gridPriority.overrides.drill_t1,'deferred');assert.equal(persisted.gridBattery.energy,120);
  await page.reload();await id('continue-game').click();await id('open-pause').click();await tab('grid').click();
  assert.equal(await drill.inputValue(),'deferred');assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
  const state={view,battery:persisted.gridBattery,policy:persisted.gridPriority};baseline??=state;assert.deepEqual(state,baseline);
  console.log(JSON.stringify({name,firstOpen,repeated,reused,battery:persisted.gridBattery.energy,stablePolicyAfterReload:true}));
  await ctx.close();
 }
}finally{await browser?.close();await new Promise(resolve=>host.close(resolve));}
