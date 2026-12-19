import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3097/';
const artifacts = process.env.RED_DAWN_SCREENSHOT_DIR ?? '/tmp/rd-archive-screens';
await mkdir(artifacts,{recursive:true});
const key='project-red-dawn:authored-ruin:dev:v1';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
try {
  const context=await browser.newContext({viewport:{width:900,height:520}});
  await context.addInitScript(() => {
    localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false, mute:true, shadows:false,touch:false}));
  });
  // Read-only probe added by the harness to track actual WASD movement. No teleport,
  // fake vitals, scene modification, or grant shortcut. Does not ship with the game.
  await context.route('**/src/main.js', async route=>{
    const response=await route.fetch();
    const script=await response.text();
    const before="mountFlashlight(engine, scene, camera, () => mode === 'play');";
    assert.ok(script.includes(before));
    await route.fulfill({ response, body:script.replace(before,`window.readAuthoredQa = () => ({x:player.position.x,z:player.position.z,oxygen:stats.getSnapshot().oxygen,vx:player.velocity.x,vz:player.velocity.z}); window.readAuthoredBlock = (fx,fz,x,z) => world.blocksMove(fx,fz,x,z); ${before}`) });
  });
  const open=async(opt='?authored-ruin=1')=>{
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url+opt, {waitUntil:'networkidle'});
    assert.ok(await page.evaluate(()=>typeof window.readAuthoredQa==='function'));
    return page;
  };
  const walk=async(page,axis,target)=>page.evaluate(({axis,target})=>new Promise((resolve,reject)=>{
    const controls=axis==='x'?['KeyA','KeyD']:['KeyW','KeyS'];
    const started=performance.now();
    let held=null;
    function press(code) {
      if(held===code)return;
      if(held)window.dispatchEvent(new KeyboardEvent('keyup',{code:held,bubbles:true}));
      held=code;
      if(held)window.dispatchEvent(new KeyboardEvent('keydown',{code:held,bubbles:true}));
    }
    function tick() {
      const pos=window.readAuthoredQa(), d=target-pos[axis], v=pos[axis==='x'?'vx':'vz'];
      if(Math.abs(d)<.135&&Math.abs(v)<.24){press(null);return resolve(pos);}
      if(performance.now()-started>24000){press(null);return reject(new Error(`Walk blocked (${axis}→${target}): ${JSON.stringify(pos)}`));}
      const coast = v*.054;
      const projected = d-coast;
      press(Math.abs(projected)>.085?controls[+(projected>0)]:null);
      requestAnimationFrame(tick);
    }
    tick();
  }),{axis,target});
  async function routeTo(page,gx,gz) {
    const plan=await page.evaluate(({gx,gz})=>{
      const start=window.readAuthoredQa(), origin=[start.x,start.z], step=.5;
      const q=[origin], prev=new Map([[origin.join(),null]]);
      const neighbors=[[step,0],[0,step],[-step,0],[0,-step]];
      const clearance=[[0,0],[-.27,0],[0,-.27],[.27,0],[0,.27]];
      for(let i=0;i<q.length;i++) {
        const p=q[i];
        if(Math.hypot(p[0]-gx,p[1]-gz)<.43){
          const path=[];
          for(let cur=p;cur;cur=prev.get(cur.join()))path.unshift(cur);
          return path.filter((n,k)=>k>0&&(k===path.length-1|| ((path[k-1][0]===n[0])!==(path[k+1][0]===n[0]))));
        }
        for(const [dx,dz] of neighbors) {
          // Any point along the same lattice must have the same key, even after cycling.
          const raw=[p[0]+dx,p[1]+dz];
          const n=raw.map((v,j)=>origin[j]+Math.round((v-origin[j])/step)*step);
          if(n[0]<-5||n[0]>18||n[1]<7||n[1]>23||prev.has(n.join()))continue;
          if(clearance.some(([a,b])=>Array.from({length:5},(_,i)=>i+1).some(i=>
            window.readAuthoredBlock(p[0]+a+(dx*(i-1)/5),p[1]+b+(dz*(i-1)/5),p[0]+a+(dx*i/5),p[1]+b+(dz*i/5)))))continue;
          prev.set(n.join(),p);q.push(n);
        }
      }
      return [];
    },{gx,gz});
    assert.ok(plan.length,'collision graph did not provide a field route');
    console.log('Movement waypoints',JSON.stringify(plan));
    let from=await page.evaluate(()=>window.readAuthoredQa());
    for (const [x,z] of plan) {
      if (Math.abs(x-from.x) > Math.abs(z-from.z)) await walk(page,'x',x);
      else await walk(page,'z',z);
      from=await page.evaluate(()=>window.readAuthoredQa());
    }
  }
  const p=await open();
  await p.getByTestId('deploy').click();
  await p.keyboard.press('x');
  await p.getByTestId('expedition-route-mast-baseline').getByRole('button',{name:'Select route'}).click();
  await p.getByTestId('signal-shelter-map').waitFor({state:'visible'});
  await p.getByTestId('signal-shelter-map').screenshot({path:resolve(artifacts,'signal-shelter-map-desktop.png')});
  await p.keyboard.press('Escape');
  await routeTo(p,14.5,20);
  await p.keyboard.press('c');
  await p.keyboard.press('x');
  await p.getByTestId('expedition-active-detail').getByRole('heading',{name:'Give the mast a steady supply'}).waitFor({state:'visible'});
  await p.keyboard.press('Escape');
  console.log('Existing mast operation advanced via C');
  await walk(p,'z',24.5);
  await walk(p,'x',10.5); // East entrance, first source in entry court.
  await p.getByText('Read maintenance recorder',{exact:false}).first().waitFor({state:'visible'});
  await p.keyboard.press('e');
  const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const waitEvidence=(page,id)=>page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key))?.exploration?.evidence?.includes(id),{key,id});
  await waitEvidence(p,'maintenance');
  const first=await read(p);
  assert.deepEqual(first.exploration.blueprints,[]);
  assert.deepEqual(first.exploration.evidence,['maintenance']);
  assert.equal(first.expeditions.progress['mast-baseline'].step,1);
  await p.keyboard.press('x');
  await p.getByTestId('signal-evidence-maintenance').getByText(/tower at sunset/).waitFor({state:'visible'});
  assert.equal(await p.getByTestId('signal-downlink-hint').count(),0);
  await p.getByTestId('signal-archive').screenshot({path:resolve(artifacts,'signal-archive-one-source.png')});
  await p.close();
  const q=await open();
  await q.getByTestId('continue-game').click();
  await q.getByText('Maintenance recorder archived',{exact:true}).waitFor({state:'visible'});
  await q.keyboard.press('e');
  assert.deepEqual(await read(q),first,'First source already archived on rejoin');
  await walk(q,'x',8.0);
  await walk(q,'z',28.35); // Records bay via interior doorway.
  await q.getByText('Recover Field Oxygen Capsule blueprint',{exact:false}).first().waitFor({state:'visible'});
  await q.keyboard.press('e');
  await waitEvidence(q,'pressure');
  const linked=await read(q);
  assert.deepEqual(linked.exploration.blueprints,['field_oxygen_capsule']);
  assert.deepEqual(linked.exploration.evidence,['maintenance','pressure']);
  assert.deepEqual(linked.exploration.discoveries,[]);
  await q.keyboard.press('x');
  await q.getByTestId('signal-downlink-hint').waitFor({state:'visible'});
  await q.getByTestId('signal-shelter-map').getByRole('img').screenshot({path:resolve(artifacts,'signal-archive-linked.png')});
  await q.keyboard.press('Escape');
  await walk(q,'z',33.0); // South fallback exit.
  await walk(q,'x',10.1); // Optional recovery east of exit, no teleport.
  await q.getByText('Recover shelter flight seal',{exact:false}).first().waitFor({state:'visible'});
  await q.screenshot({path:resolve(artifacts,'signal-archive-downlink.png')});
  await q.keyboard.press('e');
  await q.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.exploration?.discoveries?.includes('downlink'),key);
  const awarded=await read(q);
  await q.close();
  const r=await open();
  await r.getByTestId('continue-game').click();
  await r.getByText('Shelter flight seal already recovered',{exact:true}).waitFor({state:'visible'});
  await r.keyboard.press('e');
  assert.deepEqual(await read(r),awarded,'Duplicate downlink makes no save write after close/rejoin');
  await walk(r,'x',8.0);
  await walk(r,'z',28.8); // Fallback entrance back into the records bay.
  await r.getByText('Blueprint already recovered',{exact:true}).waitFor({state:'visible'});
  await r.keyboard.press('e');
  assert.deepEqual(await read(r),awarded,'Duplicate blueprint makes no save write');
  await walk(r,'z',24.5);
  await walk(r,'x',13.5); // Normal gate works as exit.
  await r.keyboard.press('x');
  await r.getByTestId('signal-downlink-recovered').waitFor({state:'visible'});
  await r.close();
  const off=await open('');
  assert.equal(await off.getByTestId('continue-game').isVisible(),false,'dev save is isolated from base game');
  await off.getByTestId('deploy').click();
  await off.keyboard.press('x');
  assert.equal(await off.getByTestId('signal-shelter-map').count(),0,'map disabled without flag');
  await off.close();
  const mobile=await browser.newContext({viewport:{width:740,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});
  await mobile.addInitScript(({key,awarded})=>{
    localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false,touch:true}));
    localStorage.setItem(key,JSON.stringify(awarded));
  },{key,awarded});
  const m=await mobile.newPage();m.on('pageerror',e=>errors.push(e.message));
  await m.goto(url+'?authored-ruin=1',{waitUntil:'networkidle'});
  await m.getByTestId('continue-game').click();
  await m.getByTestId('open-expeditions').click();
  const map=m.getByTestId('signal-shelter-map');await map.waitFor({state:'visible'});
  const sizes=await map.evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth}));
  assert.ok(sizes.scroll<=sizes.client+1,'mobile map has no horizontal scrolling');
  await m.getByTestId('signal-downlink-recovered').waitFor({state:'visible'});
  await map.getByRole('img').screenshot({path:resolve(artifacts,'signal-archive-map-mobile.png')});
  await m.getByTestId('signal-archive').screenshot({path:resolve(artifacts,'signal-archive-resolved-mobile.png')});
  assert.deepEqual(errors,[]);
  console.log('PASS: browser WASD reached the real Wind Mast and east gate; first source survived close/rejoin; second source unlocked blueprint and map clue; south exit reached hidden downlink; both rewards blocked repeat writes after restore; both openings passable; resolved journal fits landscape touch; dev flag isolates save.');
} finally {
  await browser.close();
}
