import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const files=new Map(await Promise.all([['before',process.env.RD_OLD_SOLO],['after',process.env.RD_CANDIDATE]].map(async ([key,path])=>['/'+key,await readFile(path)])));
const host=createServer((req,res)=>{const data=files.get(req.url);res.writeHead(data?200:404,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end(data);});
host.listen(0,'127.0.0.1');await once(host,'listening');
const out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';await mkdir(out,{recursive:true});
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const phase of ['title','paused']) for(const name of ['before','after']){
  const ctx=await browser.newContext({viewport:{width:920,height:550},deviceScaleFactor:.61});
  await ctx.addInitScript(()=>{
   localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false}));
   const counters={ticks:0,draws:0,renderedTicks:0};window.__restoreCounters=counters;
   const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=cb=>cb.name==='bound _tick'?raf(ts=>{const prior=counters.draws;counters.ticks++;cb(ts);if(counters.draws>prior)counters.renderedTicks++;}):raf(cb);
   const proxy=WebGL2RenderingContext.prototype;
   for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
    const original=proxy[key];proxy[key]=function(...args){counters.draws++;return original.apply(this,args);};
   }
  });
  const page=await ctx.newPage();page.setDefaultTimeout(16000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const get=()=>page.evaluate(()=>({...window.__restoreCounters}));
  const readSave=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('project-red-dawn:save:v1')));
  const t=id=>page.getByTestId(id);
  await page.goto(`http://127.0.0.1:${host.address().port}/${name}`);
  await page.waitForFunction(()=>window.__restoreCounters.renderedTicks>0,null,{polling:40});
  let saved;
  if(phase==='paused'){
   await t('deploy').click();await t('open-pause').click();await t('save-game').click();saved=await readSave();assert(saved?.environment);
  }else await t('deploy').waitFor();
  await page.waitForTimeout(250);const baseline=await get();
  await page.waitForTimeout(250);assert.deepEqual(await get(),baseline,`${phase} must start idle`);
  const events=await page.evaluate(async()=>{
    const canvas=document.getElementById('world'), gl=canvas.getContext('webgl2'), extension=gl.getExtension('WEBGL_lose_context');
    if(!extension)throw new Error('WEBGL_lose_context not exposed');
    const wait=(type)=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error(type+' timed out')),4000);canvas.addEventListener(type,e=>{clearTimeout(timeout);resolve(e.type);},{once:true});});
    const loss=wait('webglcontextlost');extension.loseContext();await loss;
    await new Promise(resolve=>setTimeout(resolve,210));
    const recovery=wait('webglcontextrestored');extension.restoreContext();await recovery;
    return {restored:!gl.isContextLost()};
  });
  assert.equal(events.restored,true);
  await page.waitForTimeout(1500);
  const after=await get();
  assert.equal(after.ticks-baseline.ticks,name==='after'?1:0,`${phase} engine ticks`);
  assert.equal(after.renderedTicks-baseline.renderedTicks,name==='after'?1:0,`${phase} rendered ticks`);
  if(name==='after')assert(after.draws>baseline.draws,`${phase} actual WebGL draws`);
  await page.waitForTimeout(560);assert.deepEqual(await get(),after,`${phase} should return to idle`);
  await page.screenshot({path:join(out,`${phase}-${name}.png`)});
  if(phase==='paused'){
    assert.equal(await t('save-game').isVisible(),true);
    await t('save-game').click();const now=await readSave();
    for(const key of ['environment','player','stats','inventory','buildings']) assert.deepEqual(now[key],saved[key],`${phase} must preserve ${key}`);
  } else assert.equal(await t('deploy').isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({name,phase,restored:events.restored,engineTicks:after.ticks-baseline.ticks,draws:after.draws-baseline.draws,idleAgain:true,pausedSaveUnchanged:phase==='paused',errors}));
  await ctx.close();
 }
}finally{await browser?.close();await new Promise(resolve=>host.close(resolve));}
