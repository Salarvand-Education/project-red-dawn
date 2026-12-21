import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const [variant,path]=process.argv.slice(2),html=await readFile(path),standaloneSha256=createHash('sha256').update(html).digest('hex');
const candidate=['isolated','composed'].includes(variant),composition=['before','composed'].includes(variant);
const out=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';await mkdir(out,{recursive:true});
const server=createServer((_,res)=>res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'}).end(html));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`,key='project-red-dawn:save:v1';
const cases=[['desktop',1280,800],['native',440,240],['rotated',240,440],['preview',1280,800],['ordinary',1280,800],['full',1280,800]];
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',ordinary=profile==='ordinary',full=profile==='full',near=!ordinary&&!full;
  const start=full?100:ordinary?94.8:99.8,expected=candidate&&!preview&&near?'99%':`${Math.round(start)}%`;
  const fixture={version:4,savedAt:1700000000000,player:{x:0,z:6.5,yaw:0,pitch:-.05},environment:{dayTime:.41,dayCount:2},stats:{oxygen:100,hydration:start,health:start},terraform:{schema:1,stage:0,values:{}},
   buildings:[],inventory:{items:{water_bottle:1}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),errors=[];
  page.setDefaultTimeout(24000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.addInitScript(({fixture,key,touch})=>{
     localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
     const raf=requestAnimationFrame.bind(window);window.__rdHold=false;window.__rdWaterFull=false;
     window.requestAnimationFrame=cb=>raf(ts=>{
       if(window.__rdWaterFull&&document.querySelector('#hydration')?.value===100){window.__rdWaterFull=false;window.__rdHold=true;}
       return window.__rdHold?window.requestAnimationFrame(cb):cb(ts);
     });
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));
   const resume=page.getByTestId('continue-game');await resume.waitFor();await page.evaluate(()=>window.__rdHold=true);
   if(touch)await resume.tap();else await resume.click();
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const read=async(field)=>{
     const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:`#${field}`});
     const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     const raw=await page.locator(`#${field}`).evaluate(e=>e.value),text=await page.locator(`#${field}-number`).textContent();
     assert.equal(node.ignored,false);assert.equal(node.name?.value,field==='health'?'Health':'Hydration');assert.equal(node.role?.value,'progressbar');assert.ok(Math.abs(node.value.value-raw)<.0001);
     return {raw,text,ax:{role:node.role?.value,name:node.name?.value,value:node.value?.value,valueType:node.value?.type,min:node.properties?.find(entry=>entry.name==='valuemin')?.value?.value??null,max:node.properties?.find(entry=>entry.name==='valuemax')?.value?.value??null,valuetext:node.properties?.find(entry=>entry.name==='valuetext')?.value?.value??null,ignored:node.ignored},description:node.description?.value??null,recovering:await page.locator(`#${field}-number`).getAttribute('data-recovering')!==null};
   };
   const initial={hydration:await read('hydration'),health:await read('health')};
   assert.equal(initial.hydration.description,composition&&!preview?"Drink a Water Bottle, or refill to 85% at the landing pod.":null);
   assert.equal(initial.health.description,composition&&!preview?"A Field Ration can restore health. To recover over time, keep oxygen above 25 units and hydration above 15%, and avoid taking damage.":null);
   for(const state of Object.values(initial)){assert.equal(state.raw,start);assert.equal(state.text,expected);}
   if(['desktop','native','rotated'].includes(profile))await page.screenshot({path:join(out,`${variant}-${profile}-suit-near-cap.png`),animations:'disabled'});
   await page.evaluate(()=>window.__rdHold=false);let realFull=null;
   if(profile==='desktop'){
     await page.waitForFunction(()=>document.querySelector('#health').value===100,undefined,{polling:40});
     const health=await read('health');assert.equal(health.text,'100%');assert.equal(health.recovering,false);
     await page.evaluate(()=>window.__rdWaterFull=true);await page.keyboard.press('2');
     await page.waitForFunction(()=>window.__rdHold===true,undefined,{polling:40});
     const hydration=await read('hydration');assert.equal(hydration.raw,100);assert.equal(hydration.text,'100%');
     assert.match(await page.getByTestId('slot-2').getAttribute('aria-label'),/0 available/);
     realFull={health,hydration};await page.evaluate(()=>window.__rdHold=false);
   }
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);assert.equal(saveUnchanged,true);assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),initial,realFull,composition,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
