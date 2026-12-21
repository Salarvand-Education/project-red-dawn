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
const cases=[['desktop',1280,800,99.8,'relaxed'],['native',440,240,99.8,'standard'],['rotated',240,440,99.8,'relaxed'],['preview',1280,800,99.8,'relaxed'],['ordinary',1280,800,94.8,'standard'],['low',1280,800,18.8,'standard'],['full',1280,800,100,'relaxed'],['off',1280,800,99.8,'off']];
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height,food,mode] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',low=profile==='low',off=mode==='off';
  const prefix=low?'Low ':'',expected=`${prefix}${candidate&&!preview&&food<100?Math.min(99,Math.round(food)):Math.round(food)}%`;
  const fixture={version:4,savedAt:1700000000000,player:{x:0,z:3,yaw:0,pitch:0},environment:{dayTime:.41,dayCount:2},stats:{oxygen:100,hydration:100,health:100,hunger:{schema:1,mode,food}},terraform:{schema:1,stage:0,values:{}},
   buildings:[],inventory:{items:{field_ration:2}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),errors=[];
  page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.addInitScript(({fixture,key,touch})=>{
     localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
     const raf=requestAnimationFrame.bind(window);window.__rdHold=false;
     window.requestAnimationFrame=cb=>raf(ts=>window.__rdHold?window.requestAnimationFrame(cb):cb(ts));
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));
   const resume=page.getByTestId('continue-game');await resume.waitFor();await page.evaluate(()=>window.__rdHold=true);
   if(touch)await resume.tap();else await resume.click();
   const meter=page.getByTestId('hunger-status');
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const read=async()=>{
     if(off){assert.equal(await meter.isVisible(),false);return null;}
     await meter.waitFor();const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'[data-testid=hunger-status] progress'});
     const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     const raw=await meter.locator('progress').evaluate(e=>e.value),text=await meter.locator('strong').textContent();
     assert.equal(node.ignored,false);assert.equal(node.role?.value,'progressbar');assert.equal(node.name?.value,'Food');assert.ok(Math.abs(node.value.value-raw)<.0001);
     return {raw,text,ax:{role:node.role?.value,name:node.name?.value,value:node.value?.value,ignored:node.ignored,min:node.properties?.find(entry=>entry.name==='valuemin')?.value?.value??null,max:node.properties?.find(entry=>entry.name==='valuemax')?.value?.value??null,valuetext:node.properties?.find(entry=>entry.name==='valuetext')?.value?.value??null},state:await meter.getAttribute('data-state'),description:node.description?.value??null};
   };
   const initial=await read();
   if(!off){assert.equal(initial.raw,food);assert.equal(initial.text,expected);assert.equal(initial.state,low?'low':'normal');if(composition&&low)assert.match(initial.description,/ration/i);else assert.equal(initial.description,null);}
   if(['desktop','native','rotated'].includes(profile))await page.screenshot({path:join(out,`${variant}-${profile}-food-near-cap.png`),animations:'disabled'});
   await page.evaluate(()=>window.__rdHold=false);let after=null;
   if(['desktop','full'].includes(profile)){
     const slot=page.getByTestId('slot-3');assert.match(await slot.getAttribute('aria-label'),/2 available/);
     await page.keyboard.press('Digit3');const toast=await page.locator('#toast').textContent();
     const eaten=profile==='desktop';assert.match(toast,eaten?/Used Field Ration/:/full/i);
     assert.match(await slot.getAttribute('aria-label'),eaten?/1 available/:/2 available/);after={state:await read(),toast,eaten};
     assert.equal(after.state.raw,100);assert.equal(after.state.text,'100%');
   }
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);assert.equal(saveUnchanged,true);assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),initial,after,composition,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
