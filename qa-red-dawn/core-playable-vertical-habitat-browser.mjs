import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Terrain } from '../src/world/Terrain.js';
import { EDGE } from '../src/gameplay/HabitatLayout.js';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const out=process.env.RED_DAWN_SCREENSHOT_DIR ?? 'artifacts';
const url=process.env.RED_DAWN_URL ?? pathToFileURL(resolve('dist/solo-standalone.html')).href;
const key='project-red-dawn:save:v1', settingsKey='project-red-dawn:settings:v1';
const terrain=new Terrain(), x=36, z=-32;
const room=(id,x,z,turn,optional={})=>({id,x,z,y:Math.max(...[0,-EDGE,EDGE].flatMap(dx=>[0,-EDGE,EDGE].map(dz=>terrain.getHeightAt(x+dx,z+dz))))+.09,turn,shell:true,seal:true,...optional});
const rooms=[room(1,x,z,0,{window:true,locker:{ice:2},leftDoor:true}),room(2,x,z+6,2),room(3,x-6,z,1)];
const entry={x:x+4.4,z,yaw:Math.PI/2,pitch:0,jetpackUnlocked:false,jetpackFuel:1};
const entrance={...entry,x:x-.57,z:z+2.94,yaw:0,pitch:0};
const stock={iron:20,titanium:12,silicon:9,cobalt:7};
const afterUpper={iron:14,titanium:9,silicon:7,cobalt:7}, afterBoth={iron:11,titanium:7,silicon:7,cobalt:6};
const fixture={version:4,savedAt:1700000000000,player:entry,
  environment:{dayTime:.5,dayCount:2},stats:{oxygen:72,hydration:90,health:95},
  terraform:{schema:1,values:{oxygen:0,heat:13,pressure:28,biomass:0,water:0},stage:0,surveyDone:false,fieldJobsDone:[]},
  resources:[],expeditions:{schema:1,active:null,progress:{}},buildings:[],
  inventory:{items:stock},habitats:{schema:1,nextId:4,rooms,connectors:[{a:1,b:2}],branchLinks:[{a:1,b:3}]}};
await mkdir(out,{recursive:true});
try {
  for (const [label,opts] of [['desktop',{viewport:{width:1280,height:800}}],['touch',{viewport:{width:932,height:430},isMobile:true,hasTouch:true,deviceScaleFactor:1}]]) {
    if (process.env.RED_DAWN_TEST_MODE && process.env.RED_DAWN_TEST_MODE!==label) continue;
    const segment=process.env.RED_DAWN_TEST_SEGMENT ?? 'traverse';
    const touch=label==='touch', ctx=await browser.newContext(opts), page=await ctx.newPage();
    const faults=[], http=[];
    page.on('pageerror',err=>faults.push(err.message));
    page.on('request',r=>{if(/^https?:/.test(r.url())) http.push(r.url());});
    page.setDefaultTimeout(12000);
    await page.goto(url);
    const id=name=>page.getByTestId(name);
    const press=loc=>touch?loc.tap():loc.click();
    const interact=()=>touch?press(page.locator('#place')):page.keyboard.press('e');
    const remove=()=>touch?press(page.locator('#touch-deconstruct')):page.keyboard.press('f');
    const shot=name=>page.screenshot({path:resolve(out,`red-dawn-vertical-play-${label}-${name}.png`)});
    const load=async (data,player=data.player)=>{
      await page.evaluate(({key,settingsKey,data,player,touch})=>{
        localStorage.setItem(key,JSON.stringify({...data,player}));
        localStorage.setItem(settingsKey,JSON.stringify({pointerLock:false,mute:true,touch,shadows:false}));
      },{key,settingsKey,data,player,touch});
      await page.reload({waitUntil:'domcontentloaded'});
      await press(id('continue-game'));
    };
    const save=async ()=>{
      await press(id('open-pause')); await press(id('save-game'));
      const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      await press(id('close-menu'));
      return data;
    };
    const text=async (sel,part)=>{
      try { await page.waitForFunction(({sel,part})=>document.querySelector(sel)?.textContent.includes(part),{sel,part},{timeout:8000}); }
      catch(err) { throw new Error(`${label}: ${sel} should contain ${part}, got ${await page.locator(sel).textContent()}`,{cause:err}); }
    };
    const zone=async want=>{
      try { await page.waitForFunction(want=>document.querySelector('#habitat-level')?.dataset.zone===want,want,{timeout:24000}); }
      catch(err) { throw new Error(`${label}: expected zone ${want}; at ${await page.locator('#habitat-level').textContent()}`,{cause:err}); }
    };
    const oxygen=state=>page.waitForFunction(state=>document.querySelector('[data-testid=oxygen-status]')?.dataset.state===state,state);
    const clock=minutes=>page.locator('#clock').innerText().then(start=>page.waitForFunction(({start,minutes})=>{
      const mins=s=>{const m=s.match(/(\d+):(\d+)/);return m?+m[1]*60+(+m[2]):0;};
      return (mins(document.querySelector('#clock').innerText)-mins(start)+1440)%1440>=minutes;
    },{start,minutes},{timeout:16000}));
    const cdp=touch?await ctx.newCDPSession(page):null;
    const look=async (dx,dy)=>{
      const view=page.viewportSize(), from={x:Math.round(view.width*.48),y:Math.round(view.height*.46)};
      const scale=touch ? .0066 : .00145, dest={x:from.x+Math.round(dx/scale),y:from.y+Math.round(dy/scale)};
      if(touch){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...from,id:1}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...dest,id:1}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      } else {
        await page.mouse.move(from.x,from.y); await page.mouse.down();
        await page.mouse.move(dest.x,dest.y,{steps:5}); await page.mouse.up();
      }
      await clock(1);
    };
    const stateFile=resolve(out,`vertical-play-${label}-poses.json`);
    const aimAt=async part=>{
      for(const dy of [0,-.081,-.081,-.081,.34,.093,.093]) {
        if(dy) await look(0,dy);
        if((await page.locator('#prompt').textContent()).includes(part)) return;
      }
      await text('#prompt',part);
    };
    const hold=async (dir,until)=>{
      const card={n:['w',0,-1],e:['d',1,0],s:['s',0,1],w:['a',-1,0]}[dir];
      if(touch){
        const b=await page.locator('#joystick').boundingBox(); assert(b);
        const pos={x:b.x+b.width*(.5+card[1]*.40),y:b.y+b.height*(.5+card[2]*.40),id:1};
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pos]});
      } else await page.keyboard.down(card[0]);
      try { await until(); }
      finally { if(touch) await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); else await page.keyboard.up(card[0]); }
    };
    const build=async (kind,label)=>{
      await press(id('open-build')); await press(id(`build-habitat-${kind}`));
      await text('#prompt','Ready to place'); await interact(); await text('#toast',`Built ${label}`);
    };
    try {
      if (segment==='traverse') {
        await load(fixture);
        await build('upper','Upper Habitat Room');
        const closed=await save();
        assert.deepEqual(closed.habitats,{...fixture.habitats,vertical:[{supportId:1}]});
        assert.deepEqual(closed.inventory.items,afterUpper);
        await build('stair','Sealed Habitat Stairs');
        const installed=await save();
        assert.deepEqual(installed.habitats,{...fixture.habitats,vertical:[{supportId:1,stair:true}]});
        assert.deepEqual(installed.inventory.items,afterBoth);
        console.log(`${label}: actual upper-and-stairs placement passed with exact independent debits`);
        // Position at an ordinary lower entrance, then the entire path is physical input.
        await load({...installed,stats:fixture.stats},entrance);
        await oxygen('refill');
        await hold('n',()=>zone('lowerFlight'));
        await hold('e',()=>clock(3));
        const blocked=await save();
        assert(blocked.player.x<x-.22,`Skipped the lower rail at x=${blocked.player.x}`);
        await hold('n',async()=>{await zone('landing');await clock(2);});
        const landing=await save();
        await look(.37,.30); await shot('landing'); await look(-.37,-.30);
        assert.deepEqual(landing.player.elevation,{supportId:1,level:'stair',rise:1.59});
        await hold('e',()=>clock(3));
        await hold('s',async()=>{await zone('upper');await clock(1);});
        await oxygen('refill');
        const upstairs=await save();
        await look(.20,.48); await shot('upper'); await look(-.20,-.48);
        assert.deepEqual(upstairs.player.elevation,{supportId:1,level:'upper',rise:3.18});
        assert(upstairs.player.z>z+1.5 && upstairs.player.x>x+.24);
        assert(upstairs.stats.oxygen>78);
        await hold('n',async()=>{await zone('landing');await clock(2);});
        await hold('w',()=>clock(3));
        await hold('s',()=>zone('lower'));
        await shot('lower');
        const downstairs=await save();
        assert(!Object.hasOwn(downstairs.player,'elevation'));
        assert(downstairs.player.x<x-.22);
        await writeFile(stateFile,JSON.stringify({installed,landing,upstairs,downstairs}));
        console.log(`${label}: real input climbed both flights, rejected a rail shortcut, turned and returned to the lower floor`);
      } else if (segment==='reload') {
        const {installed,landing,upstairs,downstairs}=JSON.parse(await readFile(stateFile,'utf8'));
        await load(upstairs); await zone('upper');
        const roundtrip=await save();
        assert.deepEqual(roundtrip.habitats,installed.habitats);
        assert.deepEqual(roundtrip.player.elevation,upstairs.player.elevation);
        assert.deepEqual(roundtrip.inventory.items,afterBoth);
        await load(landing); await zone('landing');
        assert.deepEqual((await save()).player.elevation,landing.player.elevation);
        await load(downstairs); await zone('lower');
        assert(!Object.hasOwn((await save()).player,'elevation'));
      } else if (segment==='pressure' || segment==='teardown') {
        const installed={...fixture,inventory:{items:afterBoth},habitats:{...fixture.habitats,vertical:[{supportId:1,stair:true}]}};
        if(segment==='pressure') {
        const wet={...installed,terraform:{schema:1,stage:4,values:{oxygen:2420,heat:690,pressure:830,biomass:1690,water:1570}}};
        // Same genuinely flooded column, with two separately validated grounded poses.
        const top={...entrance,x:x+.64,z:z+1.93,elevation:{supportId:1,level:'upper',rise:3.18}};
        const low={...entrance,x:x-1.65,z:z-.70};
        await load(wet,top); await zone('upper'); await oxygen('refill'); await clock(2);
        assert((await save()).stats.oxygen>75);
        await load(wet,low); await zone('lower'); await oxygen('normal'); await clock(2);
        assert((await save()).stats.oxygen<72);
        await load(wet,{...top,elevation:{...top.elevation,supportId:999}}); await zone('lower'); await oxygen('normal');
        assert(!Object.hasOwn((await save()).player,'elevation'));
        const unsealed={...fixture,habitats:{...fixture.habitats,rooms:rooms.map(r=>r.id===1?{...r,seal:false,leftDoor:undefined}:r),vertical:[{supportId:1}]}};
        await load(unsealed,low); await zone('lower'); await oxygen('normal');
        await load(unsealed,top); await zone('upper'); await oxygen('refill');
        await load(unsealed,entry); await oxygen('normal');
        assert.equal(await page.locator('#habitat-level').isVisible(),false);
        } else {
        const inside={...entrance,x:x-.57,z:z+1.91,pitch:-.53};
        await load(installed,inside); await aimAt('Sealed Habitat Stairs');
        await remove(); await text('#toast','clear both decks');
        const dismantle={...entrance,z:z+2.97,pitch:-.45};
        await load({...installed,inventory:{items:{...afterBoth,iron:999}}},dismantle);
        await aimAt('Sealed Habitat Stairs'); await remove(); await text('#toast','Make room');
        assert.deepEqual((await save()).habitats.vertical,[{supportId:1,stair:true}]);
        await load(installed,dismantle); await aimAt('Sealed Habitat Stairs');
        await remove(); await text('#toast','Habitat part dismantled');
        const closed=await save();
        assert.deepEqual(closed.inventory.items,afterUpper);
        assert.deepEqual(closed.habitats.vertical,[{supportId:1}]);
        await load(closed,{...entry,pitch:.84}); await text('#prompt','Upper Habitat Room');
        await remove(); await text('#toast','Habitat part dismantled');
        const restored=await save();
        assert.deepEqual(restored.habitats,fixture.habitats);
        assert.deepEqual(restored.inventory.items,stock);
        await shot('restored-shell');
        }
      } else throw new Error(`Unknown test segment ${segment}`);
      assert.deepEqual(faults,[]);
      if(url.startsWith('file:')) assert.deepEqual(http,[]);
      console.log(`${label} ${segment}: full game Browser verification passed`);
    } catch(err) {
      await shot(`error-${segment}`).catch(()=>{});
      throw err;
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); }
