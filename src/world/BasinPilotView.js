import * as THREE from 'three';
import { BASIN, readBasin } from '../gameplay/ecology/BasinPilot.js';

import { basinGroundPaint, makeBasinFoliage } from './BasinFoliage.js';
import { SHELF } from '../gameplay/ecology/PollinatorLink.js';
import { makeFlowerShelf } from './FlowerShelfView.js';
import { makeAquaticView } from './AquaticBasinView.js';

export function makeBasinView(scene, terrain, perform) {
  const pool = new THREE.Mesh(new THREE.CircleGeometry(BASIN.waterRadius,64), new THREE.MeshStandardMaterial({
    color:'#367c83', emissive:'#081b1c', roughness:0.46, metalness:0.13, transparent:true, opacity:0.93 }));
  pool.rotation.x = -Math.PI/2;
  pool.position.set(BASIN.x,BASIN.waterY,BASIN.z);
  pool.name = 'Southwest Basin pilot water';
  pool.visible = false;
  scene.add(pool);

  const vegetation=makeBasinFoliage(scene,terrain);
  const shelf=makeFlowerShelf(scene,terrain);
  const pond=makeAquaticView(scene,terrain);

  const panel=document.createElement('aside');
  panel.id='ecology-basin';
  panel.hidden=true;
  panel.setAttribute('aria-label','Southwest Basin ecology prototype');
  panel.innerHTML=`<strong>Southwest Basin · ecology trial</strong><span data-status></span><span data-effects></span><span data-habitat></span>
    <div data-general><button type="button" data-action="melt">Thaw ice · −1 ice</button><button type="button" data-action="drink">Filter water</button>
    <button type="button" data-action="sow">Sow native plants</button><button type="button" data-action="harvest">Harvest water fruit</button>
    <button type="button" data-action="open-corridor">Open pollinator corridor</button><button type="button" data-action="close-corridor">Close pollinator corridor</button>
    <button type="button" data-action="plant-shelf">Plant shelf · −1 Water Bottle</button><button type="button" data-action="harvest-pods">Harvest pollinated pods</button></div>
    <details data-aquatic><summary>Pond life</summary><span data-pond-status></span><span data-pond-help></span>
    <div><button type="button" data-action="fit-channel">Install water gate · −1 ice</button>
    <button type="button" data-action="raise-water">Raise water</button><button type="button" data-action="lower-water">Restore shallow edge</button>
    <button type="button" data-action="prepare-refuge">Plant refuge · −1 Water Bottle</button>
    <button type="button" data-action="release-fish">Release trial fish</button><button type="button" data-action="release-frogs">Release trial frogs</button>
    <button type="button" data-action="survey-pond">Log habitat survey · +2 ice</button></div></details>`;
  const title=panel.querySelector('strong');
  const aquaticPanel=panel.querySelector('[data-aquatic]');
  const pondStatus=panel.querySelector('[data-pond-status]');
  const pondHelp=panel.querySelector('[data-pond-help]');
  for (const line of [pondStatus,pondHelp]) line.style.display='block';
  const habitat=panel.querySelector('[data-habitat]');
  const status=panel.querySelector('[data-status]');
  const effects=panel.querySelector('[data-effects]');
  const general=panel.querySelector('[data-general]');
  function layoutPond(){
    const expanded=aquaticPanel.open&&!aquaticPanel.hidden;
    general.hidden=expanded;
    for(const line of [status,effects,habitat])line.style.display=expanded?'none':'';
    // Reserve the HUD's rightmost 95px (35px margin + 60px pause target), even after reload.
    panel.style.right='105px';
    panel.style.maxWidth='min(330px, calc(100vw - 123px))';
    panel.style.maxHeight=expanded?'calc(100dvh - 152px)':'';
    panel.style.overflowY=expanded?'auto':'';
  }
  aquaticPanel.addEventListener('toggle',layoutPond);
  const buttons=Object.fromEntries([...panel.querySelectorAll('button')].map(button=>[button.dataset.action,button]));
  for (const [action,button] of Object.entries(buttons)) button.addEventListener('click',()=>perform(action));
  document.body.append(panel);

  let signature='', previousWet=false, wetReveal=0;
  return { draw(state,stageId,pos,mode,context,dt=0,snap=false) {
    const read=readBasin(state,stageId,pos.x,pos.z,terrain.getSurfaceHeightAt.bind(terrain));
    const progress=read.active && state.seeded ? Math.min(1,(state.growth+state.accumulator/BASIN.growthSeconds)/4) : 0;
    if (snap || !state.wet || !previousWet) wetReveal=snap && state.wet ? 1 : 0;
    if (state.wet) wetReveal=Math.min(1,wetReveal+Math.max(0,dt)/0.62);
    previousWet=state.wet;
    vegetation.update(read.active,state.wet,progress,wetReveal);
    const poll=state.pollination;
    shelf.update(read.active,poll,dt,pos);
    const onShelf=read.zoneId===SHELF.id;
    const aqua=state.aquatic;
    pool.position.y=read.surfaceY;
    pond.update(read.active&&state.wet,aqua,read.surfaceY,pos,dt);
    const phase=progress >= 1 ? 'mature' : progress >= 0.4 ? 'mid' : state.seeded ? 'sprout' : 'bare';
    const visible=mode==='play' && read.inZone;
    const key=JSON.stringify([read.active,phase,wetReveal===1,state.growth,state.wet,state.reserve,state.seeded,state.harvested,visible,read.zoneId,read.habitat,poll.corridor,poll.flowers,poll.pollinators,aqua.water,aqua.oxygen,aqua.algae,aqua.fish,aqua.frogs,aqua.channel,aqua.raised,aqua.refuge,aqua.surveyed,context.waterBottles,context.ice,context.hydration<=95,context.waterBottles<999]);
    if (signature===key) return;
    signature=key;
    pool.visible=read.active && state.wet;
    terrain.setLocalEcology?.(read.active ? basinGroundPaint(state.wet,state.growth) : null);
    panel.hidden=!visible;
    if (!visible) return;
    panel.dataset.appearance=read.appearance;
    panel.dataset.zone=read.zoneId;
    panel.dataset.habitat=read.habitat;
    panel.dataset.flowers=String(poll.flowers);
    panel.dataset.pollinators=String(poll.pollinators);
    panel.dataset.pondWater=String(aqua.water);
    panel.dataset.pondOxygen=String(aqua.oxygen);
    panel.dataset.pondAlgae=String(aqua.algae);
    panel.dataset.pondFish=String(aqua.fish);
    panel.dataset.pondFrogs=String(aqua.frogs);
    panel.dataset.pondSurveyed=String(aqua.surveyed);
    title.textContent=onShelf?'Southwest Flower Shelf · ecology trial':'Southwest Basin · ecology trial';
    panel.dataset.wetReady=String(wetReveal===1);
    panel.dataset.growthPhase=phase;
    status.textContent=read.appearance==='green' ? 'Green · native plants established' : state.wet ? `Wet · filtered water: ${state.reserve}/2` : 'Dry · no standing water';
    effects.textContent=read.appearance==='green' ? '35% less local suit O₂ use · stay off flooded foundations' : state.wet ?
      (state.seeded ? `${phase==='sprout' ? 'Sprouts emerging' : 'Plants filling in'} · flooded ground cannot be built on` : 'Flooded ground cannot be built on') : 'Thaw ice to fill the basin';
    habitat.textContent='';
    buttons['open-corridor'].hidden=onShelf||state.growth<4||poll.corridor;
    buttons['close-corridor'].hidden=onShelf||!poll.corridor;
    buttons['plant-shelf'].hidden=!onShelf||poll.sown;
    buttons['plant-shelf'].disabled=context.waterBottles<1;
    buttons['harvest-pods'].hidden=!onShelf||read.habitat!=='pods';
    buttons['harvest-pods'].disabled=context.waterBottles>997;
    if(onShelf){
      status.textContent=poll.sown?`Flowers ${poll.flowers}/100 · pollinators ${poll.pollinators}/100`:'Bare shelf · no nectar or pollinators';
      const guidance={ bare:'Plant a native flower patch here.',isolated:'Plants grow slowly alone. Open the corridor at the mature basin southeast of here.',
        fading:'Corridor closed. Visiting pollinators are leaving.',arriving:'The open corridor is bringing pollinators from the mature basin.',
        pollinating:'Pollinators support flower growth. Keep the link open for pods.',pods:'Pollinated pods are ready. Harvest gives two Water Bottles.',
        harvested:poll.corridor?'Pods collected for this trial. The connected shelf supports pollinators.':'Pods already collected. Close the loop by reopening the basin corridor.' };
      effects.textContent=guidance[read.habitat];
    }else if(state.growth===4){
      habitat.textContent=poll.corridor?'Corridor open · Flower Shelf lies west-northwest.':'Open a corridor and find the Flower Shelf west-northwest.';
    }
    aquaticPanel.hidden=onShelf||!state.wet;
    layoutPond();
    if(!aquaticPanel.hidden){
      pondStatus.textContent=`Water ${aqua.water} · dissolved O₂ ${aqua.oxygen} · fish ${aqua.fish} · frogs ${aqua.frogs}`;
      pondHelp.textContent=aqua.surveyed?'Habitat survey logged.':!aqua.refuge?'Grow basin plants before planting a refuge.':
        aqua.raised?'High water favors fish. Restore the shallow edge for frogs.':
        !read.aquatic.fishReady?'Wait for oxygen and algae in the planted refuge.':
        !read.aquatic.frogReady?'Frogs need shallow water and insects from the connected Flower Shelf.':
        read.aquatic.balanced?'Both populations are stable enough to log a habitat survey.':'Release fish and frogs, then let populations settle.';
      buttons['fit-channel'].hidden=aqua.channel;
      buttons['fit-channel'].disabled=context.ice<1;
      buttons['raise-water'].hidden=!aqua.channel||aqua.raised;
      buttons['lower-water'].hidden=!aqua.raised;
      buttons['prepare-refuge'].hidden=aqua.refuge||state.growth<4;
      buttons['prepare-refuge'].disabled=context.waterBottles<1;
      buttons['release-fish'].hidden=!read.aquatic.fishReady||aqua.fish>0;
      buttons['release-frogs'].hidden=!read.aquatic.frogReady||aqua.frogs>0;
      buttons['survey-pond'].hidden=aqua.surveyed||!read.aquatic.balanced;
      buttons['survey-pond'].disabled=context.ice>997;
    }
    buttons.melt.hidden=onShelf||state.wet;
    buttons.melt.disabled=context.ice<1;
    buttons.drink.hidden=onShelf||!state.wet || state.reserve===0;
    buttons.drink.disabled=context.hydration>95;
    buttons.sow.hidden=onShelf||!state.wet || state.seeded;
    buttons.harvest.hidden=onShelf||state.growth<4 || state.harvested;
    buttons.harvest.disabled=context.waterBottles>=999;
  } };
}
