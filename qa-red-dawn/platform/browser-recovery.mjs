import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { PRIMARY_SOLO_KEY as P, RECOVERY_SOLO_KEY as R } from '../../src/core/SoloRecovery.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const S='project-red-dawn:settings:v1';
const candidate=await readFile(process.env.RD_CANDIDATE || 'dist/solo-standalone.html');
assert.ok(process.env.RD_OLD_SOLO,'Pass the exact previously released solo HTML.');
const old=await readFile(process.env.RD_OLD_SOLO);
const out=process.env.RD_TEST_OUT || 'artifacts/recovery';
await mkdir(out,{recursive:true});
const settings=JSON.stringify({pointerLock:false,shadows:false,mute:true});
const v4=await readFile(new URL('./fixtures/solo-v4-commissioning.json',import.meta.url),'utf8');
const v3=await readFile(new URL('./fixtures/solo-v3.json',import.meta.url),'utf8');
const v2=await readFile(new URL('../fixtures/legacy-v2.json',import.meta.url),'utf8');
const server=createServer((req,res)=>{
 const body=req.url==='/previous/'?old:req.url==='/'?candidate:null;
 res.writeHead(body?200:404,{'content-type':'text/html','cache-control':'no-store'});res.end(body);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox','--ignore-gpu-blocklist','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const results={};
const get=(p,k)=>p.evaluate(k=>localStorage.getItem(k),k);
const put=(p,k,s)=>p.evaluate(([k,s])=>localStorage.setItem(k,s),[k,s]);
async function save(p){await p.getByTestId('open-pause').click();await p.getByTestId('save-game').click();}
async function fixtures(context,primary,archive){
 await context.addInitScript(({P,R,S,primary,archive,settings})=>{
   if(sessionStorage.getItem('rd-proof-init')) return;
   sessionStorage.setItem('rd-proof-init','1');
   localStorage.setItem(S,settings);
   if(primary!==null)localStorage.setItem(P,primary);
   if(archive!==null)localStorage.setItem(R,archive);
 },{P,R,S,primary,archive,settings});
}
const errors=[];
async function page(c){const p=await c.newPage(); p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));return p;}
try {
 if (!process.env.TOUCH_ONLY) {
 const d=await browser.newContext({viewport:{width:1150,height:760}});
 const p=await page(d);await p.goto(url+'previous/');await put(p,S,settings);await p.reload();
 await p.getByTestId('deploy').click();await save(p);
 const fromOld=await get(p,P);assert.equal(JSON.parse(fromOld).version,4);
 await p.goto(url);assert.equal(await get(p,P),fromOld);
 await p.getByTestId('deploy').click();await p.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(await get(p,P),fromOld);assert.equal(await get(p,R),null);
 await p.getByTestId('deploy').click();await p.screenshot({path:`${out}/red-dawn-recovery-confirm.png`});
 await p.getByTestId('confirm-new-game').click();
 assert.equal(await get(p,P),fromOld);assert.equal(await get(p,R),fromOld);
 await save(p);await p.waitForFunction(({P,fromOld})=>localStorage.getItem(P)!==fromOld,{P,fromOld});
 const newMain=await get(p,P);
 await p.goto(url);await p.screenshot({path:`${out}/red-dawn-recovery-title.png`});
 await p.getByTestId('continue-recovery').click();await save(p);
 assert.equal(await p.getByTestId('save-game').innerText(),'Save recovery copy');
 await p.getByText('Saved to the recovery copy. Main save unchanged.').waitFor();
 const advancedArchive=await get(p,R);assert.notEqual(advancedArchive,fromOld);assert.equal(await get(p,P),newMain);
 await p.screenshot({path:`${out}/red-dawn-recovery-pause.png`});
 await p.goto(url+'previous/');await p.getByTestId('continue-game').click();await p.getByTestId('open-pause').waitFor();
 assert.equal(await get(p,P),newMain);assert.equal(await get(p,R),advancedArchive);assert.equal(await get(p,S),settings);
 await d.close();results.realV4={oldGameSaved:true,reviewCancelUntouched:true,startOverArchivedExactBytes:true,recoverySavedSeparately:true,oldGameStillContinuesNewMain:true};
 for(const [version,raw] of [[2,v2],[3,v3],[4,v4]]) {
   const c=await browser.newContext({viewport:{width:940,height:660}});await fixtures(c,raw,null);
   const p=await page(c);await p.goto(url);await p.getByTestId('continue-game').click();await p.getByTestId('open-pause').waitFor();
   assert.equal(await get(p,P),raw);assert.equal(await get(p,R),null);await c.close();
   results[`v${version}Continue`]=true;
 }
 const occupied=await browser.newContext({viewport:{width:940,height:660}});await fixtures(occupied,v4,v3);
 const o=await page(occupied);await o.goto(url);await o.getByTestId('deploy').click();
 assert.equal(await o.getByTestId('confirm-new-game').innerText(),'Replace recovery copy and start over');
 assert.equal(await o.evaluate(()=>document.activeElement.id),'cancel-new');
 await o.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await get(o,R),v3);
 await o.getByTestId('deploy').click();await put(o,R,v2);await o.getByTestId('confirm-new-game').click();
 await o.getByText('A save changed in another tab.').waitFor();assert.equal(await get(o,R),v2);assert.equal(await get(o,P),v4);
 await o.getByTestId('deploy').click();await o.getByTestId('confirm-new-game').click();assert.equal(await get(o,R),v4);
 await occupied.close();results.occupied={originalProtectedOnCancel:true,staleReviewRefused:true,replacementAfterNewReview:true};
 const stale=await browser.newContext({viewport:{width:940,height:660}});const a=await page(stale),other=await page(stale);
 await a.goto(url);await put(a,S,settings);await put(a,P,v4);await put(a,R,v3);await a.reload();
 await a.getByTestId('continue-recovery').click();await a.getByTestId('open-pause').click();
 await other.goto(url);await put(other,R,v2);await a.getByTestId('save-game').click();
 await a.getByText('Recovery copy changed in another tab.').waitFor();assert.equal(await get(a,R),v2);assert.equal(await get(a,P),v4);
 await a.getByTestId('load-game').click();await a.getByTestId('confirm-load-game').click();
 await save(a);await a.getByText('Saved to the recovery copy. Main save unchanged.').waitFor();assert.equal(JSON.parse(await get(a,R)).version,4);assert.equal(await get(a,P),v4);
 await stale.close();results.recoveryTabs={staleSaveBlocked:true,explicitLoadAndRetry:true,mainUntouched:true};
 const quota=await browser.newContext({viewport:{width:940,height:660}});await fixtures(quota,v4,null);
 await quota.addInitScript(key=>{const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key) throw new DOMException('test quota','QuotaExceededError');return real.call(this,k,v);};},R);
 const q=await page(quota);await q.goto(url);await q.getByTestId('deploy').click();await q.getByTestId('confirm-new-game').click();
 await q.getByText('Could not verify a recovery copy.').waitFor();assert.equal(await get(q,P),v4);assert.equal(await get(q,R),null);
 await q.getByTestId('play-temporary').click();await q.getByTestId('open-pause').click();assert.equal(await q.getByTestId('save-game').isDisabled(),true);assert.equal(await get(q,P),v4);
 await quota.close();results.quota={blockedReplacement:true,playWithoutSaving:true};
 }
 const touch=await browser.newContext({viewport:{width:640,height:300},screen:{width:640,height:300},deviceScaleFactor:1,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Redmi Note 13 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'});
 await fixtures(touch,v4,v3); const t=await page(touch);
 const session=await touch.newCDPSession(t);await session.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:14,left:44,right:34,bottom:22}});
 await t.goto(url); await t.getByTestId('continue-recovery').waitFor();
 const openRect=await t.getByTestId('continue-recovery').boundingBox();
 await t.screenshot({path:`${out}/red-dawn-recovery-compact.png`});
 assert.ok(openRect.x>=0&&openRect.x+openRect.width<=640&&openRect.y>=0&&openRect.y+openRect.height<=300, JSON.stringify(openRect));
 await t.getByTestId('deploy').tap();
 await t.getByTestId('confirm-new-game').waitFor();await t.getByTestId('confirm-new-game').scrollIntoViewIfNeeded();
 await t.screenshot({path:`${out}/red-dawn-recovery-compact-confirm.png`});
 await t.getByRole('button',{name:'Cancel',exact:true}).tap();
 await t.getByTestId('continue-recovery').tap();await t.getByTestId('open-pause').waitFor();assert.equal(await get(t,P),v4);assert.equal(await get(t,R),v3);
 await touch.close();results.touch640x300={separateButtonVisible:true,tapRecovery:true,storesUntouchedAtResume:true};
 assert.deepEqual(errors,[]); results.uncaughtErrors=errors;
 console.log(JSON.stringify(results,null,2));
}finally{await browser.close();server.close();}
