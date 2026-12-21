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
const cases=[['desktop',1280,800,5,1],['native',440,240,5,0],['rotated',240,440,5,0],['preview',1280,800,5,0],['boundary',1280,800,30,0],['recovering',1280,800,25,0]];
const recovery='To recover over time, keep oxygen above 25 units and hydration above 15%, and avoid taking damage.';
const passive=`A Field Ration can restore health. ${recovery}`;
const missing=`Health is low. No Field Rations left. ${recovery}`;
const stocked=`Health is low. A Field Ration can restore health. ${recovery}`;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height,health,count] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',recovering=profile==='recovering';
  const fixture={version:4,savedAt:1700000000000,player:{x:30,z:21,yaw:0,pitch:0},environment:{dayTime:.41,dayCount:2},stats:{oxygen:recovering?90:20,hydration:recovering?90:8,health},terraform:{schema:1,stage:0,values:{}},
   buildings:[],inventory:{items:count?{field_ration:count}:{}},resources:[]};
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
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const read=async()=>{
     const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#health'});
     const {nodes:[node]}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
     const raw=await page.locator('#health').evaluate(e=>e.value),value=node.value?.value,description=node.description?.value??null;
     assert.equal(node.ignored,false);assert.equal(node.name?.value,'Health');assert.equal(node.role?.value,'progressbar');assert.ok(Math.abs(value-raw)<.08);
     const live=node.properties?.find(entry=>entry.name==='live')?.value?.value??null;assert.equal(live,null);
     return {raw,ax:{role:node.role.value,name:node.name.value,value,description,live}};
   };
   const initial=await read();assert.equal(initial.raw,health);
   const expected=preview?null:candidate&&health<30?(count?stocked:missing):composition?passive:null;
   assert.equal(initial.ax.description,expected);
   if(['desktop','native','rotated'].includes(profile))await page.screenshot({path:join(out,`${variant}-${profile}-health-ration-shortfall.png`),animations:'disabled'});
   let after=null;
   if(profile==='desktop'){
     const slot=page.getByTestId('slot-3');assert.match(await slot.getAttribute('aria-label'),/1 available/);await page.keyboard.press('Digit3');
     await page.locator('#toast').getByText('Used Field Ration',{exact:true}).waitFor();assert.equal(await slot.count(),0);
     after=await read();assert.equal(after.raw,27);assert.equal(after.ax.description,candidate?missing:composition?passive:null);
   }
   if(recovering){
     await page.evaluate(()=>window.__rdHold=false);await page.waitForFunction(()=>document.getElementById('health').value>25);await page.evaluate(()=>window.__rdHold=true);
     after=await read();assert.ok(after.raw>25&&after.raw<30);
     assert.equal(after.ax.description,composition?'Health is recovering over time.':candidate?missing:null);
   }
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);assert.equal(saveUnchanged,true);assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),initial,after,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
