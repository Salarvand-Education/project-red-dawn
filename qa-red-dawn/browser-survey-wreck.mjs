import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { makeSurveyWreck } from '../src/gameplay/SurveyWreck.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = process.env.RED_DAWN_URL ?? 'http://127.0.0.1:3097/';
const artifacts = process.env.RED_DAWN_SCREENSHOT_DIR ?? '/tmp/rd-wreck-screens';
await mkdir(artifacts,{recursive:true});
const key='project-red-dawn:survey-wreck:dev:v1';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,
  args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
try {
  const context=await browser.newContext({viewport:{width:700,height:435}});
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
  const open=async(opt='?survey-wreck=1&wreck-seed=ember')=>{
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
          if(n[0]<-5||n[0]>49||n[1]<-18||n[1]>24||prev.has(n.join()))continue;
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
  const blueprint=makeSurveyWreck('ember');
  const p=await open();
  const read=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  await p.getByTestId('deploy').click();
  await p.keyboard.press('x');
  await p.getByTestId('signal-shelter-map').waitFor({state:'attached'});
  await p.getByTestId('survey-wreck-map').getByText(/Seed ember/).waitFor({state:'visible'});
  await p.getByTestId('survey-wreck-map').getByRole('img').screenshot({path:resolve(artifacts,'survey-wreck-ember-locked.png')});
  if (process.env.WRECK_QA_CASE === 'second-layout') {
    // Presentation and alternate-layout smoke only: no claims or movement shortcuts in the primary scenario.
    await p.close();
    const second=await open('?survey-wreck=1&wreck-seed=mars');
    await second.getByTestId('deploy').click();
    await second.keyboard.press('x');
    await second.getByTestId('survey-wreck-map').getByText(/Seed mars/).waitFor({state:'visible'});
    const map=second.getByTestId('survey-wreck-map').getByRole('img');
    assert.match(await map.getAttribute('aria-label'),/west of the hub through a bend/);
    await map.screenshot({path:resolve(artifacts,'survey-wreck-mars-locked.png')});
    await second.close();
    const mobile=await browser.newContext({viewport:{width:740,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});
    await mobile.addInitScript(()=>localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,mute:true,shadows:false,touch:true})));
    const m=await mobile.newPage();m.on('pageerror',e=>errors.push(e.message));
    await m.goto(url+'?survey-wreck=1&wreck-seed=mars',{waitUntil:'networkidle'});
    await m.getByTestId('deploy').click();
    await m.getByTestId('open-expeditions').click();
    const mm=m.getByTestId('survey-wreck-map');await mm.waitFor({state:'visible'});
    assert.ok(await mm.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await mm.getByRole('img').screenshot({path:resolve(artifacts,'survey-wreck-mars-mobile.png')});
    assert.deepEqual(errors,[]);
    console.log('PASS: two seed shapes mounted independently; Mars has the opposite, longer card branch and readable emulated mobile map.');
  } else {
    await p.keyboard.press('Escape');
    await routeTo(p,blueprint.entrance.x,blueprint.entrance.z);
    await walk(p,'x',blueprint.byId.hub.x);
    await walk(p,'z',-7);
    console.log('Entered through the south docking gate.');
    // Verify a real collision at the locked shutter, not merely a menu predicate.
    await p.keyboard.down('w');
    await p.getByText('Vault locked. Find the access card.',{exact:true}).waitFor({state:'visible'});
    await p.waitForFunction(()=>{
      const p=window.readAuthoredQa();return p.z<-8.12&&p.z>-8.67&&Math.abs(p.vz)<.08;
    },{},{timeout:17000});
    await p.keyboard.up('w');
    await walk(p,'z',-7);
    await walk(p,'x',blueprint.byId.card.x-.55);
    await p.getByText('Recover access card',{exact:false}).first().waitFor({state:'visible'});
    await p.keyboard.press('e');
    await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.surveyWreck?.key===true,key);
    const card=await read(p);
    assert.equal(card.surveyWreck.seed,'ember');assert.equal(card.surveyWreck.salvaged,false);
    await p.close();
    const q=await open('?survey-wreck=1&wreck-seed=mars');
    await q.getByTestId('continue-game').click();
    await q.getByText('Access card already recovered',{exact:true}).waitFor({state:'visible'});
    await q.keyboard.press('x');
    await q.getByTestId('survey-wreck-map').getByText(/Seed ember/).waitFor({state:'visible'});
    await q.getByTestId('survey-wreck-map').getByText('Access card found. The vault is open.').waitFor({state:'visible'});
    await q.keyboard.press('Escape');
    await walk(q,'x',blueprint.byId.hub.x);
    await walk(q,'z',blueprint.byId.vault.z+.65);
    await q.getByText('Recover wreck salvage',{exact:false}).first().waitFor({state:'visible'});
    await q.screenshot({path:resolve(artifacts,'survey-wreck-vault.png')});
    await q.keyboard.press('e');
    await q.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.surveyWreck?.salvaged===true,key);
    const won=await read(q);
    const { id,qty }=blueprint.reward;
    assert.equal(won.inventory.items[id],(card.inventory.items[id]??0)+qty);
    assert.deepEqual(won.expeditions,card.expeditions,'wreck action cannot qualify the campaign');
    await q.close();
    const r=await open();
    await r.getByTestId('continue-game').click();
    await r.getByText('Salvage canister already emptied',{exact:true}).waitFor({state:'visible'});
    await r.keyboard.press('e');
    assert.deepEqual(await read(r),won,'same reward after rejoin cannot pay or save twice');
    await walk(r,'z',blueprint.byId.hub.z);
    await walk(r,'x',blueprint.fallback.x);
    await r.keyboard.press('x');
    await r.getByTestId('survey-wreck-map').getByText('Salvage recovered. Both exits remain open.').waitFor({state:'visible'});
    await r.getByTestId('survey-wreck-map').getByRole('img').screenshot({path:resolve(artifacts,'survey-wreck-ember-extracted.png')});
    await r.close();
    const off=await open('?authored-ruin=1');
    assert.equal(await off.getByTestId('continue-game').isVisible(),false);
    await off.getByTestId('deploy').click();await off.keyboard.press('x');
    assert.equal(await off.getByTestId('survey-wreck-map').count(),0);
    await off.getByTestId('signal-shelter-map').waitFor({state:'visible'});
    assert.deepEqual(errors,[]);
    console.log('PASS: walked from pod into actual generated wreck; closed shutter blocked the body; card reopened after page rejoin under a conflicting query seed; saved salvage once, claimed no second stock on rejoin, walked out the fallback; Signal Shelter remains available separately.');
  }
} finally { await browser.close(); }
