import {BALANCE, FIELD_JOBS, STAGES} from '../gameplay/TerraformBalance.js';
import {routeSelection} from './route-selection.js';

// Render the relay's shared checkpoint. This does not run the solo reducer.
export function campaignProjection({bus, build, environment, expeditions, hud, player, resources, stats, terraform}) {
  let death=null, readyField=null, deadline=0;
  const selection=routeSelection(()=>window.localStorage);
  const timer=document.getElementById('rd-campaign-clock');
  function paintTime() {
    if(!deadline)return;
    const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    const label=`Room time left: ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    if(timer.textContent!==label)timer.textContent=label;
  }
  return {
    enter(room,expires){selection.enter(room,expires);death=null;readyField=null;deadline=0;timer.textContent='';},
    exit(keep){selection.leave(keep);death=null;readyField=null;deadline=0;timer.textContent='';},
    chooseRoute: selection.choose,
    paintTime,
    get readyField(){return readyField;},
    apply({view,expires,operations,suit}) {
      const phase=STAGES[view.stage];
      if(!phase||!operations)return false;
      const previousStage=terraform.stage;
      Object.assign(terraform,{stage:view.stage,values:view.values,rates:view.rates,counts:view.counts,surveyDone:view.surveyDone});
      if(previousStage!==view.stage) {
        resources.setStage(view.stage);
        terraform.applyVisuals({instant:true});
        hud.toast(view.won?'Campaign complete: Living Planet':`Crew reached ${phase.name}`);
      }
      const selected=selection.resolve(expeditions.active,view.stage,operations);
      const shown={...operations};
      if(selected&&!Object.hasOwn(shown,selected))shown[selected]={step:0,running:false,elapsed:0};
      expeditions.restore({schema:1,active:selected,progress:shown});
      if(suit) {
        if(death!==null&&suit.death>death)player.respawn();
        death=suit.death;
        stats.inSafeZone=suit.inSafeZone;
        stats.restore(suit);
      }
      const candidates=FIELD_JOBS[view.stage].map((job,id)=>({job,id})).filter(({id})=>!view.fieldJobsDone.includes(id));
      const current=candidates.findLast(({job})=>view.nextProgress>=job.at)??candidates[0];
      readyField=current&&view.nextProgress>=current.job.at?current.id:null;
      const fieldJob=current?{title:current.job.title,detail:readyField!==null?'Check the field location and grid, then log this assignment.':`Available at ${Math.round(current.job.at*100)}% phase progress.`,ready:readyField!==null,reward:current.job.reward}:null;
      environment.setTime(view.dayTime,view.dayCount);
      build.power=view.power;
      hud.updatePower(view.power);
      expeditions.publish();
      const next=STAGES[view.stage+1], ti=next?(view.stage+view.nextProgress)/(STAGES.length-1):1;
      bus.emit('terraform:stats',{ti,tiPercent:100*ti,values:view.values,rates:view.rates,stage:view.stage,stageName:phase.name,
        nextStage:next?.name??null,nextProgress:view.nextProgress,goal:phase.goal,thresholds:phase.gate,
        oxygenSustained:view.won,requiredMachines:phase.machines,built:view.counts,expeditionQualified:view.qualifies,
        survey:phase.survey,surveyDone:view.surveyDone,surveyReady:view.surveyReady,fieldJob,inactive:false});
      if(suit&&view.won&&previousStage!==view.stage)hud.updateVitals(stats.getSnapshot());
      deadline=expires;paintTime();
      return true;
    },
  };
}

export function safeResumePose(player,pod,p) {
  if(!Array.isArray(p)||p.length!==4||!p.every(Number.isFinite))return false;
  const [x,,z,yaw]=p;
  if(Math.hypot(x,z)>BALANCE.build.worldLimit+6||pod.isWallAt(x,z))return false;
  player.setPose({x,z,yaw});
  return true;
}
