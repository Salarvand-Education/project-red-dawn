import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {STAGES} from '../src/gameplay/TerraformBalance.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const [variant,file]=process.argv.slice(2),html=await readFile(file);
const candidate=['isolated','composed'].includes(variant);
const standaloneSha256=createHash('sha256').update(html).digest('hex');
const dir=process.env.RED_DAWN_SCREENSHOT_DIR??'artifacts';await mkdir(dir,{recursive:true});
const server=createServer((_,res)=>res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'}).end(html));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const key='project-red-dawn:save:v1', url=`http://127.0.0.1:${server.address().port}/`;
const cases=[['dusk-solar',1280,800,32,0],['native-dusk',640,320,32,0],['rotated-dusk',320,640,32,0],
 ['preview-dusk',1280,800,32,0],['night-mixed',1280,800,4,2],['dusk-thermal',1280,800,0,2]];
const task='Maintain the arrays without solar power';
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,width,height,solars,thermals] of cases){
  if(process.env.RED_DAWN_PROFILES&&!process.env.RED_DAWN_PROFILES.split(',').includes(profile)) continue;
  const viewport={width,height},touch=width<700,preview=profile==='preview-dusk',night=profile==='night-mixed';
  const ready=!(candidate&&solars>0&&!night&&!preview);
  const fixture={version:4,savedAt:1700000000000,player:{x:25,z:8,yaw:.65,pitch:-.08},environment:{dayTime:night?.01:(17+32/60)/24,dayCount:3},
   stats:{oxygen:100,hydration:100,health:100},terraform:{schema:1,stage:4,values:{...Object.assign({},...STAGES.slice(0,4).map(s=>s.gate)),oxygen:5100,biomass:3900},fieldJobsDone:[0]},
   buildings:[...Array(3).fill('ecosystem_array'),...Array(solars).fill('solar_panel'),...Array(thermals).fill('thermal_generator')]
    .map((kind,i)=>({kind,x:-42+(i%8)*6,z:-60+Math.floor(i/8)*6,rotY:0})),inventory:{items:{}},resources:[]};
  const page=await browser.newPage({viewport,screen:viewport,isMobile:touch,hasTouch:touch}),id=t=>page.getByTestId(t);
  const hit=locator=>touch?locator.tap():locator.click(),errors=[];page.setDefaultTimeout(16000);page.on('pageerror',error=>errors.push(error.message));
  try {
   await page.addInitScript(({fixture,key,touch})=>{
    localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
   },{fixture,key,touch});
   await page.goto(url+(preview?'?coop-preview=1':''));await hit(id('continue-game'));
   const summary=page.locator('#mission-details summary');if(!await summary.evaluate(e=>e.parentElement.open))await hit(summary);
   await page.locator('#field-job-title').getByText(task,{exact:true}).waitFor();
   await page.locator('#power-number').getByText(/\/ 36 kW$/).waitFor();
   const detail=page.locator('#field-job-detail'),claim=id('finish-field-job');
   const expect=ready?'Ready to log the assignment.':'Wait until solar panels stop generating.';
   await detail.getByText(expect,{exact:false}).waitFor();assert.equal(await claim.isEnabled(),ready);
   const before=await page.evaluate(()=>({clock:document.querySelector('#clock').innerText,power:document.querySelector('#power-number').innerText,detail:document.querySelector('#field-job-detail').innerText}));
   assert.ok(Number(before.power.match(/\d+/)[0])>=36,before.power);
   assert.match(before.clock,night?/00:1\d/:/17:[34]\d/);
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const {root}=await cdp.send('DOM.getDocument');const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#field-job-detail'});
   const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:true});
   const ax=nodes.filter(n=>!n.ignored&&n.role?.value==='StaticText').map(n=>n.name?.value);assert.ok(ax.some(s=>s.includes(expect)),JSON.stringify(ax));
   if(['dusk-solar','native-dusk','rotated-dusk','night-mixed'].includes(profile)){
    await detail.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await page.screenshot({path:join(dir,`${variant}-${profile}-field-no-solar.png`),animations:'disabled'});
   }
   let action=null,saved=null,actionClock=null;
   if(!preview){
    if(touch&&ready)await hit(claim);else await page.keyboard.press('KeyJ');
    const toast=page.locator('#toast');await toast.getByText(ready?/Maintain the arrays without solar power complete/:/Field job requirements not yet met/).waitFor();
    action=await toast.innerText();actionClock=await page.locator('#clock').innerText();
    assert.match(actionClock,night?/00:1\d/:/17:[34]\d/);
    await hit(id('open-pause'));await hit(id('save-game'));
    const data=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    saved={fieldJobsDone:data.terraform.fieldJobsDone,items:data.inventory.items,solarCount:data.buildings.filter(b=>b.kind==='solar_panel').length};
    assert.deepEqual(saved,{fieldJobsDone:ready?[0,1]:[0],items:ready?{spore:4,cobalt:2}:{},solarCount:solars});
   }
   assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({standaloneSha256,chromium:browser.version(),before,ax,solars,thermals,ready,action,actionClock,saved,errors}));
  }finally{await page.close();}
 }
}finally{await browser?.close();server.close();}
