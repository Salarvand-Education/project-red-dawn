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
const cases=[['desktop',1280,800],['native',440,240],['rotated',240,440],['preview',1280,800],['locked',1280,800]];
const activeLabel='Jetpack fuel is recharging.';
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',unlocked=profile!=='locked',show=candidate&&!preview;
  const generic=composition&&!preview?'Fuel refills while you are on the ground.':null;
  const fixture={version:4,savedAt:1700000000000,player:{x:27,z:19,yaw:0,pitch:-.05,jetpackUnlocked:unlocked,jetpackFuel:.12},
   environment:{dayTime:.41,dayCount:2},stats:{oxygen:92,hydration:78,health:100},terraform:{schema:1,stage:0,values:{}},buildings:[],inventory:{items:{}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),errors=[];
  page.setDefaultTimeout(24000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.addInitScript(({fixture,key,touch})=>{
     localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
     const raf=requestAnimationFrame.bind(window);window.__rdHold=false;window.__rdCaptureFuelAt=null;
     window.requestAnimationFrame=cb=>raf(ts=>{
       const threshold=window.__rdCaptureFuelAt;
       if(threshold!==null&&document.querySelector('#fuel')?.value>=threshold){window.__rdCaptureFuelAt=null;window.__rdHold=true;}
       return window.__rdHold?window.requestAnimationFrame(cb):cb(ts);
     });
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));
   const resume=page.getByTestId('continue-game');await resume.waitFor();await page.evaluate(()=>window.__rdHold=true);
   if(touch)await resume.tap();else await resume.click();
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const meter=page.locator('#fuel'),row=page.locator('#fuel-row');
   const read=async()=>{
     const {root}=await cdp.send('DOM.getDocument');
     const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#fuel'});
     const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     return {ignored:node.ignored,role:node.role?.value,value:node.value?.value,description:node.description?.value??null,
        live:node.properties?.some(p=>p.name==='live')??false,raw:await meter.evaluate(e=>e.value), warning:await row.locator('#fuel-number').getAttribute('data-low-in-flight')!==null};
   };
   const initial=await read();let charging=null,full=null,flight=null,landingCharge=null,landingFull=null;
   if(!unlocked){assert.equal(initial.ignored,true);assert.equal(await row.isVisible(),false);}
   else{
     assert.equal(initial.raw,12);assert.equal(initial.description,generic);
     await page.evaluate(()=>{window.__rdCaptureFuelAt=32;window.__rdHold=false;});
     await page.waitForFunction(()=>window.__rdHold===true,{},{polling:40});
     charging=await read();assert.equal(charging.role,'progressbar');assert.ok(charging.raw>=32&&charging.raw<100);assert.equal(charging.description,show?activeLabel:generic);assert.equal(charging.warning,false);assert.equal(charging.live,false);assert.ok(Math.abs(charging.raw-charging.value)<.0001);
     if(['desktop','native','rotated'].includes(profile))await page.screenshot({path:join(out,`${variant}-${profile}-fuel-recharge.png`),animations:'disabled'});
     await page.evaluate(()=>window.__rdHold=false);
     await page.waitForFunction(()=>document.querySelector('#fuel').value===100,{},{polling:40});
     full=await read();assert.equal(full.value,100);assert.equal(full.description,generic);assert.equal(full.live,false);
     if(profile==='desktop'){
       await page.keyboard.down('Space');
       try{
         await page.waitForFunction(()=>document.querySelector('#fuel').value<29,{},{polling:40,timeout:35000});
         flight=await read();assert.ok(flight.raw<29);assert.equal(flight.description,composition?'Low jetpack fuel. Land to refill.':null);assert.equal(flight.warning,composition);
       }finally{await page.keyboard.up('Space');}
       await page.evaluate(()=>window.__rdCaptureFuelAt=48);
       await page.waitForFunction(()=>window.__rdHold===true,{},{polling:40,timeout:35000});
       landingCharge=await read();assert.ok(landingCharge.raw>=48&&landingCharge.raw<100);assert.equal(landingCharge.description,show?activeLabel:generic);assert.equal(landingCharge.warning,false);
       await page.evaluate(()=>window.__rdHold=false);
       await page.waitForFunction(()=>document.querySelector('#fuel').value===100,{},{polling:40});
       landingFull=await read();assert.equal(landingFull.description,generic);
     }
   }
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);
   assert.equal(saveUnchanged,true);assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),initial,charging,full,flight,landingCharge,landingFull,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
