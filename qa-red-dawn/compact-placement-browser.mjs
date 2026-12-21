import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const body=await readFile(process.env.RD_EXACT_SOLO ?? 'dist/solo-standalone.html');
const serve=createServer((req,res)=>{res.writeHead(req.url.split('?')[0]==='/'?200:404,{'content-type':'text/html','cache-control':'no-store'});res.end(req.url.split('?')[0]==='/'?body:null);});
await new Promise(r=>serve.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${serve.address().port}/`;
const dir=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts'; await mkdir(dir,{recursive:true});
const android='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const ios='Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1';
const cases=[['compact',640,300,android],['compact-rotated',320,568,ios],['two-row',780,390,android],['two-row-rotated',340,640,ios],['compact-notch',640,300,android,{top:14,left:44,right:34,bottom:22}],['short-wide',896,320,android],['rotated',390,844,ios]];
const key='project-red-dawn:save:v1';
const accessibility=process.env.RD_PLACEMENT_ACCESSIBILITY;
const preview=process.env.RD_PLACEMENT_PREVIEW==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
 for(const [tag,width,height,userAgent,insets] of cases){
  if(process.env.RD_MOBILE_CASE&&!process.env.RD_MOBILE_CASE.split(',').includes(tag))continue;
  const context=await browser.newContext({viewport:{width,height},screen:{width,height},deviceScaleFactor:.75,isMobile:true,hasTouch:true,userAgent});
  const page=await context.newPage(); const cdp=await context.newCDPSession(page); const errors=[];
  page.on('pageerror',e=>errors.push(e.message)); page.setDefaultTimeout(12000);
  if(insets)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets});
  await context.addInitScript(()=>{
   const settings='project-red-dawn:settings:v1'; if(!localStorage.getItem(settings))localStorage.setItem(settings,JSON.stringify({pointerLock:false,mute:true,shadows:false}));
   window.testPointer=[];addEventListener('pointerdown',e=>window.testPointer.push({id:e.target.closest('[id]')?.id,type:e.pointerType,trusted:e.isTrusted}),{capture:true,passive:true});
  });
  const get=id=>page.locator('#'+id), t=id=>page.getByTestId(id), raw=()=>page.evaluate(key=>localStorage.getItem(key),key);
  const shot=name=>page.screenshot({path:resolve(dir,`${tag}-${name}.png`),animations:'disabled'});
  const save=async()=>{await t('open-pause').tap();await t('save-game').tap();const v=await raw();await t('close-menu').tap();return v;};
  await page.goto(url+(preview?'?coop-preview=1':'')); await t('deploy').tap(); await t('open-pause').waitFor();
  const before=JSON.parse(await save());
  const place=get('place');
  const assertPlaceAX=async reason=>{
   if(!accessibility)return;
   await page.waitForFunction(()=>document.querySelector('#place')?.hasAttribute('aria-describedby') ||
     document.querySelector('#prompt')?.textContent?.includes('Place Wind Turbine'));
   const {root}=await cdp.send('DOM.getDocument');
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#place'});
   const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:false});
   const button=nodes.find(node=>node.role?.value==='button');
   const expected=accessibility==='candidate'&&!preview;
   assert.equal(button?.name?.value,expected?'Place Wind Turbine':'Place');
   assert.equal(button?.description?.value??null,expected?reason:null);
   assert.equal(await place.getAttribute('aria-describedby'),expected?'structure-placement-status':null);
   console.log(JSON.stringify({tag,preview,accessibleName:button?.name?.value,description:button?.description?.value??null}));
  };
  const openPreview=async()=>{await get('objective-build').tap();await get('select-structure').waitFor();assert.match(await get('build-detail').innerText(),/Wind Turbine/i);await get('select-structure').tap();await place.waitFor();};
  const readPlacement=()=>page.evaluate(()=>{
   const ids=['placement-controls','place','rotate','cancel-placement','quickbar','hotbar','shortcuts','prompt','joystick','touch-interact','crosshair','toast'];
   const boxes=Object.fromEntries(ids.map(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return [id,[r.x,r.y,r.width,r.height].map(v=>Number(v.toFixed(2)))];}));
   const hits=Object.fromEntries(['place','rotate','cancel-placement'].map(id=>{
    const e=document.getElementById(id),r=e.getBoundingClientRect();
    const samples=[.09,.25,.5,.75,.91].flatMap(y=>[.09,.25,.5,.75,.91].map(x=>{const hit=document.elementFromPoint(r.x+r.width*x,r.y+r.height*y);return {self:e.contains(hit),target:hit?.closest('[id]')?.id};}));
    return [id,{count:samples.filter(s=>s.self).length,center:samples[12],targets:[...new Set(samples.map(s=>s.target))]}];
   }));
   return {boxes,hits,documentOverflow:document.documentElement.scrollWidth>innerWidth};
  });
  const validateHits=(r,phase)=>{
   for(const [id,v] of Object.entries(r.hits))assert.equal(v.count,25,`${tag} ${phase} ${id} target samples`);
   assert.equal(r.documentOverflow,false);
   if(Math.max(width,height)<=800&&Math.min(width,height)<=560){
    // When the HUD rotates clockwise, its logical Y increases toward the left edge.
    const b=height>width?Object.fromEntries(Object.entries(r.boxes).map(([key,[x,y,w,h]])=>[key,[y,width-x-w,h,w]])):r.boxes;
    assert(b.prompt[1]+b.prompt[3]+5<=b['placement-controls'][1],`${tag} ${phase} prompt-to-controls gap`);
    assert(b['placement-controls'][1]+b['placement-controls'][3]+5<=b.crosshair[1],`${tag} ${phase} controls clear the reticle and quickbar`);
    assert(b['placement-controls'][1]+b['placement-controls'][3]+5<=b.quickbar[1],`${tag} ${phase} controls-to-quickbar gap`);
    // Composed HUDs can dock toasts to the side rather than below placement controls.
    const [cx,cy,cw,ch]=r.boxes['placement-controls'], [tx,ty,tw,th]=r.boxes.toast;
    if(tw&&th)assert(cx+cw+5<=tx||tx+tw+5<=cx||cy+ch+5<=ty||ty+th+5<=cy,`${tag} ${phase} controls-to-toast gap`);
   }
  };
  await openPreview();
  await page.waitForFunction(()=>document.querySelector('#prompt')?.textContent?.includes('Too close to the landing pod'));
  assert.equal(await place.isDisabled(),true,`${tag} initial preview must be invalid`);
  await assertPlaceAX('Too close to the landing pod');
  if(preview){await context.close();continue;}
  if(process.env.RD_EXPECT_BLOCKED!=='1'){
   const inv=await readPlacement();validateHits(inv,'invalid');console.log(JSON.stringify({tag,phase:'invalid',...inv}));await shot('invalid-placement');
   const p=await place.boundingBox();await page.touchscreen.tap(p.x+p.width/2,p.y+p.height/2);
   assert.equal(await place.isDisabled(),true);assert.equal(await get('placement-controls').isVisible(),true);
   await get('rotate').tap();assert.equal(await place.isDisabled(),true);
   await get('cancel-placement').tap();await get('placement-controls').waitFor({state:'hidden'});
   if(accessibility){assert.equal(await place.getAttribute('aria-label'),null);assert.equal(await place.getAttribute('aria-describedby'),null);}
   const afterCancel=JSON.parse(await save());assert.deepEqual(afterCancel.buildings,before.buildings);assert.deepEqual(afterCancel.inventory.items,before.inventory.items);
   await openPreview();
  }
  const j=await get('joystick').boundingBox();const x=j.x+j.width/2,y=j.y+j.height/2;
  for(let k=0;k<4&&await place.isDisabled();k++){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
   try{
    const target=height>width?{x:x-j.width*.40,y,id:1}:{x,y:y+j.height*.40,id:1};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[target]});await page.waitForTimeout(1700);
   }finally{await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  }
  assert.equal(await place.isEnabled(),true,`${tag} never reached a valid preview`);
  await assertPlaceAX('Valid spot');
  const readout=await readPlacement();console.log(JSON.stringify({tag,phase:'valid',...readout}));await shot('placement');
  if(process.env.RD_EXPECT_BLOCKED==='1'){
   assert(!readout.hits.place.center.self && readout.hits.place.count<25); await context.close();continue;
  }
  validateHits(readout,'valid');
  await get('rotate').tap();await get('cancel-placement').tap();await get('placement-controls').waitFor({state:'hidden'});
  const validCancel=JSON.parse(await save());assert.deepEqual(validCancel.buildings,before.buildings);assert.deepEqual(validCancel.inventory.items,before.inventory.items);
  await openPreview();await page.waitForFunction(()=>document.querySelector('#place')?.disabled===false);
  await get('rotate').tap();
  await place.tap(); await page.waitForFunction(()=>document.querySelector('[data-testid="power-status"]')?.dataset.state==='online');
  const baked=await save();const after=JSON.parse(baked);
  const turbines=after.buildings.filter(x=>x.kind==='wind_turbine');assert.equal(turbines.length,1);assert.equal(turbines[0].rotY,.785);
  assert.equal(after.inventory.items.iron,before.inventory.items.iron-4);
  assert.equal(after.inventory.items.silicon,before.inventory.items.silicon-1);
  const taps=await page.evaluate(()=>window.testPointer);
  for(const [id,min] of [['place',1],['rotate',3],['cancel-placement',2]])assert(taps.filter(e=>e.id===id&&e.type==='touch'&&e.trusted).length>=min,`${tag}: trusted taps on ${id}`);
  await page.reload();await t('continue-game').tap();assert.equal(await raw(),baked);await t('open-pause').waitFor();
  assert.deepEqual(errors,[]);await shot('saved-turbine'); console.log(JSON.stringify({tag,paid:{iron:4,silicon:1},verifiedDirectTouchTap:true,exactSaveContinued:true}));await context.close();
 }
}finally{await browser.close();await new Promise(r=>serve.close(r));}
