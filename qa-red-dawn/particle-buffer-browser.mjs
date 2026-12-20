import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {Scene} from 'three';
import {Resources} from '../src/gameplay/Resources.js';
import {Terrain} from '../src/world/Terrain.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const bytes=new Map(await Promise.all([['before',process.env.RD_OLD_SOLO],['after',process.env.RD_CANDIDATE]].map(async ([name,path])=>['/'+name,await readFile(path)])));
const host=createServer((req,res)=>{const b=bytes.get(req.url);res.writeHead(b?200:404,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(b);});
host.listen(0,'127.0.0.1');await once(host,'listening');
const out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';await mkdir(out,{recursive:true});
const key='project-red-dawn:save:v1', terrain=new Terrain();
const first=new Resources(new Scene(),{emit(){}},terrain).nodes.find(n=>n.type==='iron'&&Math.hypot(n.x,n.z)>16);
const eye=terrain.getHeightAt(first.x+3,first.z)+1.7;
const common={version:4,savedAt:1700000000000,environment:{dayTime:.42,dayCount:1},stats:{oxygen:100,hydration:100,health:100},resources:[],buildings:[],inventory:{items:{iron:12,silicon:5}}};
const fixtures={mine:{...common,player:{x:first.x+3,z:first.z,yaw:Math.PI/2,pitch:Math.atan2(first.y+.5-eye,3)}},build:{...common,player:{x:0,z:18,yaw:0,pitch:0}}};
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [trial,fixture] of Object.entries(fixtures)) for(const name of ['before','after']){
  const ctx=await browser.newContext({viewport:{width:800,height:480},deviceScaleFactor:.65});
  await ctx.addInitScript(({fixture,key})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));
   localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false,touch:false}));
   const probe={frames:[]};window.__particles=probe;
   const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=cb=>cb.name==='bound _tick'?raf(ts=>{probe.current={points:0,uploads:0};cb(ts);probe.frames.push(probe.current);probe.current=null;}):raf(cb);
   const p=WebGL2RenderingContext.prototype;
   const draw=p.drawArrays, upload=p.bufferSubData;
   p.drawArrays=function(mode,start,count){if(probe.current&&mode===this.POINTS&&count===260)probe.current.points++;return draw.apply(this,arguments);};
   p.bufferSubData=function(target,offset,data){if(probe.current&&target===this.ARRAY_BUFFER&&data?.byteLength===3120)probe.current.uploads++;return upload.apply(this,arguments);};
  },{fixture,key});
  const page=await ctx.newPage();page.setDefaultTimeout(15000); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const id=n=>page.getByTestId(n), frames=()=>page.evaluate(()=>window.__particles.frames);
  await page.goto(`http://127.0.0.1:${host.address().port}/${name}`);
  await page.waitForFunction(()=>window.__particles.frames.length>0);
  assert.equal((await frames())[0].points,1,'keep the first shader warmup');
  await id('continue-game').click();await id('open-pause').waitFor();
  const initialized=(await frames()).length;
  await page.waitForFunction(n=>window.__particles.frames.length>=n+6,initialized,{polling:40,timeout:6000});
  const quiet=(await frames()).slice(-5);assert.equal(quiet.length,5);
  assert.equal(quiet.every(f=>f.points===(name==='after'?0:1)&&f.uploads===0),true,'quiet pool has no uploads and skips only the candidate draw');
  const verify=async (label,start)=>{
   await page.waitForFunction(i=>window.__particles.frames.slice(i).some(f=>f.uploads>0),start,{polling:20,timeout:3000});
   await page.screenshot({path:join(out,`${trial}-${name}-${label}.png`)});
   await page.waitForFunction(i=>{
    const history=window.__particles.frames.slice(i);
    return history.length>=6&&history.slice(0,-3).some(f=>f.uploads>0)&&history.slice(-3).every(f=>f.uploads===0);
   },start,{polling:50,timeout:6000});
   const window=(await frames()).slice(start), effect=window.filter(f=>f.uploads>0);
   assert(effect.some(f=>f.points>0&&f.uploads===2),'the first visible burst uploads positions and colors');
   if(name==='after'){
    assert.equal(effect.filter(f=>f.uploads===2).length,1);
    assert(effect.some(f=>f.points>0&&f.uploads===1),'later visible frames update only position');
   } else assert(effect.every(f=>f.uploads===2),'baseline uploads both buffers per active frame');
   assert(window.slice(-3).every(f=>f.uploads===0&&f.points===(name==='after'?0:1)),'ended burst returns to quiet behavior');
   return {double:effect.filter(f=>f.uploads===2).length,positionOnly:effect.filter(f=>f.uploads===1).length};
  };
  const bursts=[];
  if(trial==='mine'){
   const prompt=page.locator('#prompt');
   for(let i=1;i<=2;i++){
    await prompt.getByText(/Hold E.*Iron/).waitFor();
    const start=(await frames()).length;
    await page.keyboard.down('e');
    try{await prompt.getByText(`${first.remaining-i} left`,{exact:true}).waitFor();}finally{await page.keyboard.up('e');}
    bursts.push(await verify(`burst-${i}`,start));
   }
  }else{
   await page.locator('#objective-build').click();await page.locator('#select-structure').click();
   await page.waitForFunction(()=>document.getElementById('place')?.disabled===false);
   const start=(await frames()).length;
   await page.locator('#place').click();bursts.push(await verify('placement',start));
  }
  await id('open-pause').click();await id('save-game').click();
  const raw=await page.evaluate(key=>localStorage.getItem(key),key), save=JSON.parse(raw);
  if(trial==='mine'){
   assert.equal(save.inventory.items.iron,14);assert.equal(save.resources.find(n=>n.id===first.id)?.remaining,first.remaining-2);
  }else{
   assert.equal(save.inventory.items.iron,8);assert.equal(save.inventory.items.silicon,4);assert.equal(save.buildings.filter(b=>b.kind==='wind_turbine').length,1);
  }
  await page.reload();await id('continue-game').click();assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),raw);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({trial,name,bursts,quietDraws:quiet[0].points,saveRestored:true}));await ctx.close();
 }
}finally{await browser?.close();await new Promise(r=>host.close(r));}
