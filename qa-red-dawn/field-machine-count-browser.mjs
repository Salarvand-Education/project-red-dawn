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
const cases=[['desktop',1280,800,1],['native',640,320,1],['rotated',320,640,1],['preview',1280,800,1],['missing',1280,800,0],['ready',1280,800,2]];
const heat='Compare heat at the eastern rise';
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height,count] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile))continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview',ready=count===2;
  const fixture={version:4,savedAt:1700000000000,player:{x:ready?28:24,z:11,yaw:ready?0:.65,pitch:ready?0:-.08},environment:{dayTime:.41,dayCount:2},stats:{oxygen:100,hydration:100,health:100},
   terraform:{schema:1,stage:0,values:{heat:41,pressure:53},fieldJobsDone:[0,1]},
   buildings:Array.from({length:count},(_,i)=>({kind:'heater_t1',x:33+i*5,z:15+i*4,rotY:0})),inventory:{items:{}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),errors=[];
  const id=t=>page.getByTestId(t),hit=locator=>touch?locator.tap():locator.click();
  page.setDefaultTimeout(24000);page.on('pageerror',error=>errors.push(error.message));
  try{
   await page.addInitScript(({fixture,key,touch})=>{
     window.__machineAssignmentLabels=[];
     new MutationObserver(()=>{const text=document.getElementById('field-job-detail')?.textContent;if(text&&text!==window.__machineAssignmentLabels.at(-1))window.__machineAssignmentLabels.push(text);}).observe(document,{childList:true,subtree:true,characterData:true});
     localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));await hit(id('continue-game'));
   const summary=page.locator('#mission-details summary');if(!await summary.evaluate(e=>e.parentElement.open))await hit(summary);
   const title=page.locator('#field-job-title'),details=page.locator('#field-job-detail'),button=id('finish-field-job');
   await title.getByText(heat,{exact:true}).waitFor();
   const expected=ready?'Ready to log the assignment.':candidate&&!preview?`Heater T1 installed: ${count}/2.`:'Install 2 heater t1.';
   await details.getByText(expected,{exact:false}).waitFor();const text=await details.innerText();
   const sampledLabels=await page.evaluate(()=>window.__machineAssignmentLabels);
   if(candidate&&count>0)assert.ok(!sampledLabels.some(label=>label.includes('Heater T1 installed: 0/2.')),JSON.stringify(sampledLabels));
   assert.equal(await button.isEnabled(),ready);
   const reward=await page.locator('#field-job-reward').innerText();assert.match(reward,/2 Titanium.*2 Magnesium/);
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#field-job-detail'});
   const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:true});
   const ax=nodes.filter(n=>!n.ignored&&n.role?.value==='StaticText').map(n=>n.name?.value);assert.ok(ax.some(s=>s.includes(expected)));
   if(['desktop','native','rotated'].includes(profile)){
     await page.locator('#toast').waitFor({state:'hidden'});await details.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
     await page.screenshot({path:join(out,`${variant}-${profile}-field-machine-count.png`),animations:'disabled'});
   }
   let action=null;
   if(['desktop','ready'].includes(profile)){
     await page.keyboard.press('KeyJ');const toast=page.locator('#toast');await toast.getByText(ready?/Compare heat at the eastern rise complete/:/Field job requirements not yet met/).waitFor();action=await toast.innerText();
   }
   const saveUnchanged=await page.evaluate(key=>localStorage.getItem(key),key)===JSON.stringify(fixture);assert.equal(saveUnchanged,true);
   let saved=null;
   if(profile==='ready'){
     await page.keyboard.press('KeyJ');await page.keyboard.press('Escape');await id('save-game').click();
     const snapshot=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);saved={fieldJobsDone:snapshot.terraform.fieldJobsDone,items:snapshot.inventory.items};
     assert.deepEqual(saved.fieldJobsDone,[0,1,2]);assert.equal(saved.items.titanium,2);assert.equal(saved.items.magnesium,2);
   }
   assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),count,text,sampledLabels,ax,reward,action,saved,composition,saveUnchanged,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
