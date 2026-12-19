import {mountOfflineCrewPreview} from './offline-preview.js';
export function mountCrew({previewOnly,previewRequested,scene, pose, start, rejoin, exit, buildActor, toast, input, world}) {
  if(previewOnly)return mountOfflineCrewPreview({doc:document,requested:previewRequested});
  const V=1, ID='red-dawn-local-three-player-seat-v1';
  const intents=new Map();
  let waitingVerify=null, waitingSync=0;
  const worldErrors={depleted:'That deposit is depleted.',materials:'Not enough materials.',position:'Move closer and try again.',place:'That spot is not clear for the structure.',host:'Waiting for a host.',busy:'The room is busy. Try again.',wait:'Try another mining stroke.',world_limit:'This pilot room reached its world limit.',inventory_full:'Your pack is full.',timeout:'The room did not confirm that action. Try again.',action:'That action is not available online.'};
  const origin=location.origin;
  const base=`${origin}/coop/v4`;
  const get=id=>document.getElementById(`rd-coop-${id}`);
  const panel=get('panel'), root=get('entry'), admission=get('admission'), badge=get('badge'), text=get('status'), codeInput=get('input'), share=get('share');
  const directJoin=document.querySelector('meta[name=rd-v4-allowed-join]')?.content==='true';
  if(directJoin){codeInput.hidden=true;document.querySelector('label[for=rd-coop-input]').hidden=true;panel.querySelector('details').hidden=true;get('join').textContent='Join approved room';}
  get('operator').hidden=document.querySelector('meta[name=rd-v4-pilot-owner]')?.content!=='true';
  const actor=new Map(), poseFrames=new Map();
  let ws, ping, tx, retry, timeout, saved, roomCode, inviteUntil, userSeq=0, host=null, seat=null, epoch=0, rev=0, tick=0, checkpointDue=0;
  let active=false, ending=false, visible=!document.hidden, started=false, busy=false, attempts=0, connection=0, returned=false;
  let forcedLandscape=false;
  function enterPhoneLandscape() {
    if (!matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints < 1 ||
        Math.min(screen.width, screen.height) > 760) return;
    // The network handshake ends after the original tap, so use the same reliable
    // CSS fallback as solo rather than asking for fullscreen without activation.
    const root=document.documentElement;
    forcedLandscape=!root.classList.contains('phone-landscape');
    root.classList.add('phone-landscape');
    requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  }
  function leavePhoneLandscape() {
    if(!forcedLandscape)return;
    forcedLandscape=false;
    document.documentElement.classList.remove('phone-landscape');
    requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
  }
  function message(value) {text.textContent=value;}
  const eText={access:'Only approved participants can use this private test.',window_used:'The one test room for this window has already been created.',seat_exists:'You already have a seat. Return to your room from the same browser.',room_unconfirmed:'The test room could not be confirmed. Ask the organizer to check it.',origin:'This copy is not allowed to connect.',full:'This room has three explorers.',code:'Invite not found or expired.',slow:'Too many requests. Try again later.',busy:'The relay is full for now.',budget:'Today’s free pilot room quota is used. Try again after midnight UTC.',retry:'Someone else joined at the same time. Please retry.',resume:'This room no longer recognizes this browser’s seat.',room_capacity:'This room has reached its returning-member limit.',room:'This room has ended.'};
  const status = label=> {badge.hidden=!active;badge.dataset.seat=seat??"";badge.setAttribute("aria-label",label?`Open crew room. ${label}`:"Open crew room");document.getElementById("rd-campaign-badge-label").textContent=label;};
  function panelShow() {panel.hidden=false;if(active)input(false);window.setTimeout(()=>{if(!panel.hidden)(directJoin?get('join'):codeInput).focus();},10);}
  function panelClose() {panel.hidden=true;if(active){input(true);badge.focus();}else root.focus();}
  function markBusy(value) {
    busy=value;get('join').disabled=value;get('create').disabled=value;get('resume').disabled=value;
  }
  function restoreSave() {
    for(const kind of ['sessionStorage','localStorage'])try{
      const store=globalThis[kind], data=JSON.parse(store.getItem(ID));
      if(data&&data.expires>Date.now())return data;
      if(data)store.removeItem(ID);
    }catch{}
    return null;
  }
  function writeSave(value) {
    const previous=saved;saved=value;
    for(const kind of ['sessionStorage','localStorage'])try{
      const store=globalThis[kind];
      if(value)store.setItem(ID,JSON.stringify(value));
      else if(previous?.resume===JSON.parse(store.getItem(ID))?.resume)store.removeItem(ID);
    }catch{}
    get('resume').hidden=!saved || active;
  }
  function displayCode() {
    share.hidden=!roomCode;
    get('code').textContent=roomCode?.match(/.{1,4}/g).join('-')??'';
  }
  function inviteLink() {const link=new URL(location.href);link.hash=`red-dawn-three-room=${roomCode}`;return link.href;}
  async function copy(value) {
    try {await navigator.clipboard.writeText(value);message('Copied.');}
    catch {const field=get('copiable');field.hidden=false;field.value=value;field.select();message('Select and copy this text.');}
  }
  async function request(action,data) {
    const res=await fetch(`${base}/${action}`,{method:'POST',signal:AbortSignal.timeout(8000),credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({v:V,...data})});
    if(res.redirected || !res.headers.get('Content-Type')?.includes('application/json')) throw new Error('Sign in again on this same page to continue.');
    const body=await res.json();
    if(!res.ok) throw Object.assign(new Error(eText[body.error]??'Relay unavailable.'),{code:body.error});
    return body;
  }
  function send(msg) {if(ws?.readyState===1&&ws.bufferedAmount<16_384)try{ws.send(JSON.stringify(msg));}catch{}}
  function syncWorld() {const t=performance.now();if(t-waitingSync<600&&waitingSync>0)return;waitingSync=t;send({t:'worldSync'});}
  function verifyWorld(m) {
    if(host!==seat||m.epoch!==epoch)return;
    if(!world.ready||m.base!==world.revision){waitingVerify=m;syncWorld();return;}
    const reason=world.verify(m);waitingVerify=null;
    send({t:'verifyWorld',id:m.id,epoch:m.epoch,base:m.base,grant:m.grant,ok:!reason,reason});
  }
  function requestWorld(kind,a) {
    if(!active||!world.ready||!host||ws?.readyState!==1){toast('Waiting for the shared world…');return false;}
    if(intents.size||[...intents.values()].some(p=>p.kind===kind))return false;
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    const now=performance.now(), body={t:'intent',id,kind,a};
    intents.set(id,{body,kind,a,sent:now,first:now});
    send({t:'pose',seq:++userSeq,p:pose().map(n=>Math.round(n*1000)/1000)});
    send(body);return true;
  }
  function requestCampaign(a) {
    if(!active||!world.ready||ws?.readyState!==1||intents.size)return false;
    const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
    const now=performance.now(),body={t:'campaignAction',id,a};
    intents.set(id,{body,sent:now,first:now});
    send({t:'pose',seq:++userSeq,p:pose().map(n=>Math.round(n*1000)/1000)});
    send(body);return true;
  }
  function attachWorldMessage(m) {
    if(m.t==='campaignAck'){
      if(!intents.delete(m.id))return true;
      const trouble={range:'Move closer to the expedition site or station.',oxygen:'Refill your suit oxygen.',stock:'Not enough materials.',power:'The crew grid is undersupplied.',darkness:'Wait for the required daylight.',testing:'Commissioning is still running.',diagnosis:'Review the readings and try another answer.','local-machines':'Install the required machines within the marked area.','stale-step':'The crew has already advanced this step.','already-complete':'The crew already completed this route.'};
      if(m.error)toast(trouble[m.error]??'Action unavailable right now.');
      else toast(({operation:'Expedition updated.',survey:'Crew survey sample submitted.',field:'Field assignment logged.',use:'Supply used.',craft:'Item crafted.'})[m.effect]??'Crew action saved.');
      return true;
    }
    if(m.t==='campaignState'){world.campaign(m);return true;}
    if(m.t==='verifyIntent'){verifyWorld(m);return true;}
    if(m.t==='worldSnapshot'){if(world.snapshot(m)&&waitingVerify)verifyWorld(waitingVerify);return true;}
    if(m.t==='worldDelta'){if(m.rev>world.revision&&!world.delta(m))syncWorld();return true;}
    if(m.t==='worldAck') {
      const p=intents.get(m.id);if(!p)return true;
      intents.delete(m.id);
      if(m.error){if(m.error!=='wait')toast(worldErrors[m.error]??'Action did not go through.');}
      else {if(m.rev>world.revision)syncWorld();world.effect(p.kind,p.a,m.effect);}
      return true;
    }
    return false;
  }
  function destroyActor(id) {
    const object=actor.get(id);if(object){scene.remove(object);actor.delete(id);}poseFrames.delete(id);
  }
  function capture(id,p) {
    if(id===seat||!Array.isArray(p)||p.length!==4||!p.every(Number.isFinite)) return;
    let list=poseFrames.get(id);
    if(!list){list=[];poseFrames.set(id,list);}
    if(!actor.has(id)){const shape=buildActor(id);shape.position.set(p[0],p[1]+.73,p[2]);scene.add(shape);actor.set(id,shape);}
    list.push({p,t:performance.now()});if(list.length>8)list.shift();
  }
  function state(msg) {
    if(!Number.isSafeInteger(msg.epoch)||msg.epoch<epoch||!Array.isArray(msg.active)) return;
    const migrated=host!==null&&msg.host!==host;
    host=msg.host;epoch=msg.epoch;rev=msg.rev;
    tick=Math.max(tick,msg.checkpoint?.tick??0);
    for(const id of actor.keys()) if(!msg.active.includes(id))destroyActor(id);
    for(const [id,p] of msg.checkpoint?.poses??[]) if(msg.active.includes(id)&&!poseFrames.has(id))capture(id,p);
    for(const [id,p] of msg.poses??[])capture(id,p);
    status(`${msg.active.length}/3 · Seat ${seat}`);
    badge.title=host===seat?'You host':host===null?'Waiting for host':`Host: explorer ${host}`;
    get('crew').textContent=`${msg.active.length} of 3 connected. Your seat: ${seat}. ${badge.title}.`;
    get('crew').hidden=false;
    if(migrated&&started)toast(host===seat?'You are now hosting.':host===null?'Waiting for a host.':`Explorer ${host} is now hosting.`);
  }
  function closeTransport() {
    connection++;clearTimeout(timeout);clearTimeout(retry);clearInterval(ping);clearInterval(tx);
    const sock=ws;ws=null;if(sock&&sock.readyState<2)try{sock.close();}catch{}
  }
  function stop(note='',keep=false) {
    ending=true;closeTransport();markBusy(false);
    for(const id of actor.keys())destroyActor(id);
    const was=started;
    intents.clear();waitingVerify=null;waitingSync=0;world.reset();
    active=started=false;admission.hidden=false;document.documentElement.classList.remove('rd-coop-on');host=null;seat=null;epoch=rev=tick=0;attempts=0;
    get('crew').hidden=true;
    if(keep){get('resume').hidden=!saved;}else writeSave(null);roomCode=null;inviteUntil=null;share.hidden=true;status('');get('leave').hidden=true;get('end-pilot').hidden=true;
    if(was){exit(keep);leavePhoneLandscape();}
    if(note){panelShow();message(note);}
  }
  function disconnected(generation,code) {
    if(generation!==connection||ending) return;
    clearTimeout(timeout);clearInterval(ping);clearInterval(tx);
    if(!started&&!saved){markBusy(false);message('Could not reach the co-op relay.');return;}
    if([4108,4109,4101].includes(code)||!saved){stop(code===4109?'This seat moved to another tab.':'This room has ended.',code===4109);return;}
    if(++attempts>7){stop('Connection lost. Resume this room when your connection returns.',true);return;}
    input(false);status('Reconnecting… · CO-OP');message('Reconnecting…');
    retry=setTimeout(async()=>{
      if(generation!==connection||ending) return;
      try {const result=await request('resume',{room:saved.room,resume:saved.resume});if(generation===connection)dial(result);}
      catch(err){if(generation!==connection)return; if(['resume','room'].includes(err.code))stop(err.message);else disconnected(generation);}
    },Math.min(7000,500*2**attempts));
  }
  function dial(result) {
    closeTransport();ending=false;
    writeSave({room:result.room,resume:result.resume,code:roomCode,until:inviteUntil,expires:result.expires});
    userSeq=0;
    const socket=new URL(`${base}/ws`);socket.protocol=socket.protocol==='https:'?'wss:':'ws:';socket.searchParams.set('room',result.room);
    ws=new WebSocket(socket);const generation=connection, thisSocket=ws;
    timeout=setTimeout(()=>{if(generation===connection&&thisSocket.readyState<2)thisSocket.close();},9500);
    thisSocket.onopen=()=>{if(generation===connection)send({t:'hello',v:V,ticket:result.ticket,eligible:visible});};
    thisSocket.onmessage=event=>{
      if(generation!==connection||typeof event.data!=='string'||event.data.length>32768)return;
      let msg;try{msg=JSON.parse(event.data);}catch{return;}
      if(msg.t==='welcome'&&msg.v===V&&msg.capacity===3&&[1,2,3].includes(msg.seat)) {
        clearTimeout(timeout);attempts=0;seat=msg.seat;active=true;admission.hidden=true;get('resume').hidden=true;document.documentElement.classList.add('rd-coop-on');
        if(!started){started=true;panel.hidden=true;world.reset();enterPhoneLandscape();start(seat,msg.selfPose,result.room,msg.expires);}
        else rejoin(msg.selfPose);
        if(msg.world)world.snapshot(msg.world);
        if(panel.hidden)input(true);
        if(!returned){returned=true;toast(`Connected as explorer ${seat}.`);}
        state(msg);markBusy(false);get('leave').hidden=false;get('end-pilot').hidden=document.querySelector('meta[name=rd-v4-pilot-owner]')?.content!=='true';
        ping=setInterval(()=>send({t:'ping'}),3000);
        tx=setInterval(transmit,115);
      } else if(attachWorldMessage(msg))return;
      else if(msg.t==='state')state(msg);
      else if(msg.t==='pose')capture(msg.seat,msg.p);
      else if(msg.t==='committed'&&msg.epoch===epoch&&msg.rev>rev){rev=msg.rev;tick=Math.max(tick,msg.checkpoint?.tick??0);}
      else if(msg.t==='fenced'&&msg.epoch>=epoch){epoch=msg.epoch;host=msg.host;rev=msg.rev;}
    };
    thisSocket.onclose=e=>disconnected(generation,e.code);
  }
  async function begin(action) {
    if(busy||active)return;
    markBusy(true);message('Contacting relay…');ending=false;returned=false;
    const id=++connection;
    try {
      const result=await request(action==='join'&&directJoin?'join-approved':action,action==='create'?{}:action==='join'?directJoin?{}:{code:codeInput.value}:{room:saved.room,resume:saved.resume});
      if(id!==connection)return;
      if(action==='create'){roomCode=result.code;inviteUntil=result.inviteUntil;}
      else if(action==='resume'){roomCode=saved.code;inviteUntil=saved.until;}
      else {roomCode=directJoin?null:codeInput.value.toUpperCase().replace(/[- ]/g,'');inviteUntil=null;}
      displayCode();dial(result);
    } catch(err){if(id===connection){markBusy(false);message(err.message==='Failed to fetch'?'Relay unavailable. Check your connection.':err.message);if(action==='resume'&&['room','resume'].includes(err.code))writeSave(null);}}
  }
  root.addEventListener('click',panelShow);
  badge.addEventListener('click',panelShow);
  get('close').addEventListener('click',panelClose);
  get('join').addEventListener('click',()=>begin('join'));
  get('create').addEventListener('click',()=>begin('create'));
  get('resume').addEventListener('click',()=>begin('resume'));
  get('end-pilot').addEventListener('click',async()=>{if(!active||!window.confirm('End this test and disconnect every player now?'))return;try{await request('end',{});stop('The host ended the test.');}catch(err){message(err.message);}});
  get('leave').addEventListener('click',()=>{send({t:'leave'});stop();panelClose();});
  get('copy-code').addEventListener('click',()=>copy(get('code').textContent));
  get('copy-link').addEventListener('click',()=>copy(inviteLink()));
  codeInput.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();begin('join');}});
  window.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){event.preventDefault();event.stopImmediatePropagation();panelClose();}},true);
  document.addEventListener('visibilitychange',()=>{visible=!document.hidden;send({t:'presence',eligible:visible});});
  window.addEventListener('pagehide',()=>{send({t:'presence',eligible:false});});
  writeSave(restoreSave());
  if(location.protocol!=='https:'||location.origin!==document.querySelector('meta[name=rd-v4-preview-origin]')?.content) {root.disabled=true;root.title='Open the exact private HTTPS playtest link.';}
  const linkCode=new URLSearchParams(location.hash.slice(1)).get('red-dawn-three-room');
  if(/^[0-9A-HJKMNP-TV-Z]{12}$/i.test(linkCode??'')){codeInput.value=linkCode.toUpperCase().match(/.{4}/g).join('-');if(saved?.code===linkCode.toUpperCase())message('This tab has a reserved seat in this room.');panelShow();}
  function transmit() {
    if(!active||!visible||ws?.readyState!==1)return;
    const now=performance.now();
    for(const [id,p] of intents) {
      if(now-p.first>12500){intents.delete(id);syncWorld();toast('No action confirmation. Check the room and try again.');}
      else if(now-p.sent>1500){p.sent=now;send(p.body);}
    }
    send({t:'pose',seq:++userSeq,p:pose().map(n=>Math.round(n*1000)/1000)});
    if(host===seat&&now>=checkpointDue) {
      tick+=1;checkpointDue=now+4100;send({t:'checkpoint',epoch,base:rev,tick});
    }
  }
  return {requestCampaign,requestWorld,get active(){return active;},get open(){return !panel.hidden;}, update() {
    if(!active)return;
    const now=performance.now();
    const target=now-140;
    for(const [id,mesh] of actor) {
      const frames=poseFrames.get(id);
      if(!frames?.length)continue;
      while(frames.length>2&&frames[1].t<=target)frames.shift();
      const a=frames[0],b=frames[1]??a;
      const blend=a===b?0:Math.min(1,Math.max(0,(target-a.t)/(b.t-a.t)));
      mesh.position.set(a.p[0]+(b.p[0]-a.p[0])*blend,a.p[1]+(b.p[1]-a.p[1])*blend+.73,a.p[2]+(b.p[2]-a.p[2])*blend);
      mesh.rotation.y=a.p[3]+Math.atan2(Math.sin(b.p[3]-a.p[3]),Math.cos(b.p[3]-a.p[3]))*blend;
    }
  }};
}
