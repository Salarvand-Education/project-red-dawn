import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {STAGES} from '../src/gameplay/TerraformBalance.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const [variant,file]=process.argv.slice(2);
const output=process.env.RED_DAWN_SCREENSHOT_DIR ?? '/tmp/red-field-deposit-stock-shots';
await mkdir(output,{recursive:true});
const html=await readFile(file);
const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end(html));
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const desktop={viewport:{width:1280,height:800}};
const touch=(width,height)=>({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true});
const profiles=[['desktop',desktop,1],['zero',desktop,0],['funded',desktop,2],['native',touch(640,320),1],['rotated',touch(320,640),1],['preview',desktop,1]];
const candidate=['isolated','composed'].includes(variant);
const key='project-red-dawn:save:v1';
let browser;
try {
 browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const [profile,opts,carried] of profiles){
  if(process.env.RED_DAWN_PROFILES && !process.env.RED_DAWN_PROFILES.split(',').includes(profile)) continue;
  const page=await browser.newPage(opts),id=name=>page.getByTestId(name),errors=[];
  page.setDefaultTimeout(13000);page.on('pageerror',error=>errors.push(error.message));
  const hit=locator=>opts.hasTouch?locator.tap():locator.click();
  const funded=carried===2;
  const expected=funded?null:candidate&&profile!=='preview'?`Nutrient Clay carried: ${carried}/2.`:'Bring 2 nutrient.';
  const stock={silicon:4,water_bottle:1,...(carried?{nutrient:carried}:{})};
  const fixture={version:4,savedAt:1700000000000,player:{x:29.5,z:8.5,yaw:.7,pitch:-.13},environment:{dayTime:.41,dayCount:2},
   stats:{oxygen:85,hydration:85,health:90},terraform:{schema:1,stage:3,
   values:{...Object.assign({},...STAGES.slice(0,3).map(s=>s.gate)),oxygen:1290,biomass:910},surveyDone:false,fieldJobsDone:[]},buildings:[],resources:[],inventory:{items:stock}};
  await page.addInitScript(({key,fixture,touch})=>{
   localStorage.setItem(key,JSON.stringify(fixture));
   localStorage.setItem('project-red-dawn:settings:v1',JSON.stringify({pointerLock:false,touch,mute:true,shadows:false}));
  },{key,fixture,touch:!!opts.hasTouch});
  try {
   await page.goto(`http://127.0.0.1:${server.address().port}/${profile==='preview'?'?coop-preview=1':''}`);
   await hit(id('continue-game'));
   const panel=page.locator('#mission-details'),summary=panel.locator('summary'),field=panel.locator('#field-job');
   const title=field.locator('#field-job-title'),details=field.locator('#field-job-detail'),claim=id('finish-field-job');
   if(!(await panel.evaluate(el=>el.open))) await hit(summary);
   await title.getByText('Take a dry shoreline soil sample',{exact:true}).waitFor();
   if(expected) await details.getByText(expected,{exact:false}).waitFor();
   assert.equal(await claim.isEnabled(),funded);
   assert.equal(await field.locator('#field-job-reward').innerText(),'Reward: 4 Nutrient Clay, 3 Silicon');
   const detail=await details.innerText();
   if(funded) assert.doesNotMatch(detail,/ carried:|Bring 2 nutrient/);
   await details.scrollIntoViewIfNeeded();
   const cdp=await page.context().newCDPSession(page);await cdp.send('Accessibility.enable');
   const {root}=await cdp.send('DOM.getDocument');
   const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#field-job-detail'});
   const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{nodeId,fetchRelatives:true});
   const ax=nodes.filter(n=>!n.ignored&&n.role?.value==='StaticText').map(n=>n.name?.value);
   if(expected) assert.ok(ax.some(s=>s.includes(expected)),JSON.stringify(ax));
   if(['desktop','native','rotated'].includes(profile)) await page.screenshot({path:join(output,`${variant}-${profile}-field-deposit-stock.png`)});
   let saved=null;
   if(profile!=='preview'){
    if(funded){await page.keyboard.press('j');await page.locator('#toast').getByText(/dry shoreline soil sample complete/).waitFor();}
    else if(!opts.hasTouch){await page.keyboard.press('j');await page.locator('#toast').getByText('Field job requirements not yet met.',{exact:true}).waitFor();}
    if(await panel.evaluate(el=>el.open)) await hit(summary);
    await hit(id('open-pause'));await hit(id('save-game'));
    saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.deepEqual(saved.terraform.fieldJobsDone,funded?[1]:[]);
    assert.deepEqual(saved.inventory.items,funded?{...stock,nutrient:4,silicon:7}:stock);
   }
   assert.deepEqual(errors,[]);
   console.log(variant,profile,JSON.stringify({detail,ax,enabled:funded,savedJobs:saved?.terraform.fieldJobsDone,savedInventory:saved?.inventory.items,errors}));
  } finally {await page.close();}
 }
} finally {await browser?.close();server.close();}
