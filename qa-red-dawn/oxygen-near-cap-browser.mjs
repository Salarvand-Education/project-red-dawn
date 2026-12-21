import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tankCapacity} from '../src/player/OxygenEquipment.js';
import {BALANCE} from '../src/gameplay/TerraformBalance.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const [variant,path]=process.argv.slice(2),html=await readFile(path),standaloneSha256=createHash('sha256').update(html).digest('hex');
const candidate=['isolated','composed'].includes(variant),composition=['before','composed'].includes(variant);
const out=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';await mkdir(out,{recursive:true});
const server=createServer((_,res)=>res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'}).end(html));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}/`,key='project-red-dawn:save:v1';
const cases=[['desktop',1280,800,0],['native',440,240,1],['rotated',240,440,2],['preview',1280,800,2],['ordinary',1280,800,1],['full',1280,800,0]];
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height,tier] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',ordinary=profile==='ordinary',full=profile==='full',show=candidate&&!preview&&!ordinary&&!full;
  const cap=tankCapacity(BALANCE.survival.vitalsMax,tier),oxygen=full?cap:cap-(ordinary?4.2:.2);
  const fixture={version:4,savedAt:1700000000000,player:{x:0,z:6.5,yaw:0,pitch:-.05},environment:{dayTime:.41,dayCount:2},stats:{oxygen,hydration:95,health:100,oxygenTankTier:tier},terraform:{schema:1,stage:0,values:{}},
   buildings:[],inventory:{items:{oxygen_capsule:1}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),errors=[];
  page.setDefaultTimeout(22000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.addInitScript(({fixture,key,touch})=>{
     localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
     const raf=requestAnimationFrame.bind(window);window.__rdHold=false;
     window.requestAnimationFrame=cb=>raf(ts=>window.__rdHold?window.requestAnimationFrame(cb):cb(ts));
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));
   const resume=page.getByTestId('continue-game');await resume.waitFor();await page.evaluate(()=>window.__rdHold=true);
   if(touch)await resume.tap();else await resume.click();
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const meter=page.locator('#oxygen'),number=page.locator('#oxygen-number');
   const read=async()=>{
     const {root}=await cdp.send('DOM.getDocument');
     const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#oxygen'});
     const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     return {role:node.role?.value,name:node.name?.value,value:node.value?.value,description:node.description?.value??null,valuetext:node.properties?.find(entry=>entry.name==='valuetext')?.value?.value??null,raw:await meter.evaluate(e=>e.value),text:await number.textContent()};
   };
   const initial=await read(),expected=show?cap-1:Math.round(oxygen);
   assert.equal(initial.role,'progressbar');assert.equal(initial.name,'Oxygen');
   assert.ok(Math.abs(initial.raw-100*oxygen/cap)<.00001);assert.ok(Math.abs(initial.value-100*oxygen/cap)<.00001);
   assert.equal(initial.text,tier?`${expected}/${cap}`:`${expected}%`);
   assert.equal(initial.description,show?`Nearly full. Capacity: ${cap} oxygen units. Refilling in a safe zone`:(full&&composition?'Oxygen tank full. Safe zone.':'Refilling in a safe zone'));
   assert.ok(!String(initial.valuetext??'').includes('Nearly full'));
   if(['desktop','native','rotated'].includes(profile)){
     await page.screenshot({path:join(out,`${variant}-${profile}-oxygen-near-cap.png`),animations:'disabled'});
   }
   await page.evaluate(()=>window.__rdHold=false);await page.waitForFunction(()=>document.querySelector('#oxygen').value===100,{},{polling:40});
   const filled=await read();assert.equal(filled.raw,100);assert.equal(filled.text,tier?`${cap}/${cap}`:'100%');
   assert.ok(!String(filled.valuetext??'').includes('Nearly full'));
   assert.equal(filled.description,composition&&!preview?'Oxygen tank full. Safe zone.':'Refilling in a safe zone');
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);assert.equal(saveUnchanged,true);assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),initial,filled,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
