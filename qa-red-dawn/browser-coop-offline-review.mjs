import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const [original,combined,out='artifacts']=process.argv.slice(2);
assert(original&&combined,'Pass the exact pre-co-op solo standalone and the combined standalone paths');
await mkdir(out,{recursive:true});
const key='project-red-dawn:save:v1';
const touch=process.env.RED_DAWN_REVIEW_TOUCH==='1';
const mode=touch?'rotated-touch':'desktop';
const press=locator=>touch?locator.tap():locator.click();
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN??'/usr/bin/google-chrome',args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const errors=[],network=[];
const snapLocal=p=>p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])));
const strings=async(p,ids)=>Promise.all(ids.map(id=>p.locator(`#${id}`).innerText()));
async function open(file,opts={}){
 const ctx=await browser.newContext({...(touch?{viewport:{width:430,height:932},isMobile:true,hasTouch:true,deviceScaleFactor:1}:{viewport:{width:1280,height:800}}),offline:true});
 await ctx.addInitScript(({key,seed})=>{if(seed!==undefined){localStorage.setItem(key,seed);sessionStorage.setItem('review-fixture','1');}}, {key,seed:opts.seed});
 const p=await ctx.newPage();p.setDefaultTimeout(8500);
 p.on('request',r=>{if(/^(https?|wss?):/.test(r.url()))network.push(r.url());});
 p.on('websocket',s=>network.push(s.url()));p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(resolve(file)).href+(opts.preview?'?coop-preview=1':''),{waitUntil:'load'});
 return [p,ctx];
}
async function beginOrContinue(p,load=false){
 await p.getByRole('checkbox',{name:/capture mouse/i}).uncheck();
 await press(p.getByTestId(load?'continue-game':'deploy'));
 await p.locator('#next-objective').waitFor();
 assert.equal(await p.locator('canvas').count(),1);
}
async function save(p){
 await press(p.getByTestId('open-pause'));
 await press(p.getByTestId('save-game'));
 await p.waitForFunction(key=>Boolean(localStorage.getItem(key)),key);
 return p.evaluate(key=>localStorage.getItem(key),key);
}
async function solo(file,screenshot){
 const [p,ctx]=await open(file,{seed});
 assert.equal(await p.locator('#rd-coop-entry').isVisible(),false);
 const title=await strings(p,['landing-title','landing-caption']);
 const before=await snapLocal(p);
 await beginOrContinue(p,true);
 const reading=await strings(p,['stage-name','next-stage','objective-title','next-objective','power-mode']);
 assert.equal((await snapLocal(p))[key],before[key],'Continue must not rewrite the original save bytes');
 if (touch) await press(p.getByTestId('open-build'));
 else await p.keyboard.press('b');
 const build=p.getByTestId('build-wind_turbine');await build.waitFor();
 const lock=await build.getAttribute('data-locked');
 const snapExtension=await p.getByTestId('build-habitat-snap_foundation').count() + await p.getByText('Snap Extension Foundation',{exact:true}).count();
 assert(snapExtension>0,'the previous snap-extension intake remains in the solo catalog');
 if(screenshot)await p.screenshot({path:resolve(out,`dual-mode-solo-${mode}.png`)});
 await press(p.locator('#close-menu'));
 const manual=JSON.parse(await save(p));
 await ctx.close();
 return {title,reading,lock,bag:manual.inventory,buildings:manual.buildings,habitats:manual.habitats,worldKeys:Object.keys(manual).sort()};
}
let seed;
try {
 const [p,ctx]=await open(original);
 await beginOrContinue(p);
 seed=await save(p);
 assert.equal(JSON.parse(seed).version,4);
 await ctx.close();
 const a=await solo(original,false), b=await solo(combined,true);
 assert.deepEqual(b,a,'solo HUD, build locks and saved inventory/world/schema match');
 const [q,previewCtx]=await open(combined,{seed,preview:true});
 const before=await snapLocal(q);
 await press(q.locator('#rd-coop-entry'));
 await q.getByRole('dialog',{name:'Three-player co-op'}).waitFor();
 assert.match(await q.locator('#rd-coop-status').innerText(),/Relay off. No room was created or joined./);
 for(const selector of ['#rd-coop-join','#rd-coop-create','#rd-coop-resume','#rd-coop-key','#rd-coop-badge'])assert.equal(await q.locator(selector).isVisible(),false);
 assert.deepEqual(await snapLocal(q),before);
 await q.screenshot({path:resolve(out,`dual-mode-coop-offline-${mode}.png`)});
 if(touch) await press(q.getByRole('button',{name:'Close co-op'}));
 else await q.keyboard.press('Escape');
 await q.getByRole('dialog',{name:'Three-player co-op'}).waitFor({state:'hidden'});
 await beginOrContinue(q,true);
 assert.deepEqual(await strings(q,['stage-name','next-stage','objective-title','next-objective','power-mode']),a.reading);
 assert.equal((await snapLocal(q))[key],seed);
 await previewCtx.close();
 assert.deepEqual(network,[],'no HTTP or WSS activity');assert.deepEqual(errors,[]);
 console.log(`PASS exact standalone differential ${mode}: matching solo title, HUD, build lock, saved inventory/world/schema; Continue preserves bytes. Explicit co-op interface opens and fails closed; no requests, sockets, room state, or save changes.`);
} finally {await browser.close();}
