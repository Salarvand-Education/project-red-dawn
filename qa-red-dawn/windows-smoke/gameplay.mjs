import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const output=process.argv[2];
const debuggerOrigin='http://127.0.0.1:18731';
let ws;
try {
  let page;
  for(let i=0;i<80;i++){
    const targets=await fetch(`${debuggerOrigin}/json/list`,{signal:AbortSignal.timeout(2000)}).then(r=>r.ok?r.json():[]).catch(()=>[]);
    page=targets.find(t=>t.type==='page'&&t.title.includes('Red Dawn')&&typeof t.webSocketDebuggerUrl==='string');
    if(page)break;await delay(500);
  }
  assert(page,'Windows renderer target not found.');
  const cdp=new URL(page.webSocketDebuggerUrl);
  assert(cdp.protocol==='ws:'&&cdp.hostname==='127.0.0.1'&&cdp.port==='18731');
  ws=new WebSocket(cdp);let id=0;const pending=new Map();
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);const done=pending.get(m.id);if(done){pending.delete(m.id);done(m);}});
  await new Promise((res,rej)=>{const t=setTimeout(()=>rej(Error('local renderer unavailable')),8000);ws.addEventListener('open',()=>{clearTimeout(t);res();},{once:true});ws.addEventListener('error',()=>{clearTimeout(t);rej(Error('local renderer error'));},{once:true});});
  const send=(method,params={})=>new Promise((res,rej)=>{
    const seq=++id,t=setTimeout(()=>{pending.delete(seq);rej(Error('renderer timeout'));},8000);
    pending.set(seq,m=>{clearTimeout(t);m.error?rej(Error(method+' failed')):res(m.result);});ws.send(JSON.stringify({id:seq,method,params}));
  });
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true});assert(!r.exceptionDetails);return r.result.value;};
  const poll=async fn=>{for(let i=0;i<40;i++){const x=await fn();if(x)return x;await delay(500);}throw Error('expected gameplay state not reached');};
  const pick=await poll(()=>evaluate(`(()=>{const btn=[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&/Begin expedition/i.test(b.textContent)&&!b.disabled);if(!btn)return null;const a=btn.getBoundingClientRect();return {x:a.x+a.width/2,y:a.y+a.height/2};})()`));
  await send('Page.bringToFront');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...pick});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...pick});
  const hud=await poll(()=>evaluate(`(()=>{const c=document.querySelector('canvas'), b=document.querySelector('[data-testid="open-pause"]');if(!c||!b?.getClientRects().length||!c.width||!c.height)return null;return {canvasWidth:c.width,canvasHeight:c.height,playHudVisible:true};})()`));
  await delay(1000);
  const snap=await send('Page.captureScreenshot',{format:'png',fromSurface:true});
  const png=Buffer.from(snap.data,'base64');assert(png.length>16000&&png.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));
  await writeFile(join(output,'gameplay.png'),png);
  await writeFile(join(output,'result.json'),JSON.stringify(hud));
} finally {ws?.close();}
