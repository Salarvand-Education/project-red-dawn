export function bindCrewWorld({resources,build,inventory,player,sceneBus,hud,itemTable,buildingTable,buildCosts,startItems,reach,buildingReach,allowedMachine,applyCampaign}) {
  const nodeById=new Map(resources.nodes.map(n=>[n.id,n]));
  const buildings=new Set();
  let ready=false,revision=0,items={...startItems},campaignSeq=-1;
  function campaign(frame){
    if(!Number.isSafeInteger(frame?.seq)||frame.seq<=campaignSeq||!frame.view)return;
    if(applyCampaign(frame))campaignSeq=frame.seq;
  }
  function setNode(id,count) {
    const n=nodeById.get(id);
    if(!n)return;
    count=Math.max(0,Math.min(n.max,count));
    if(n.alive!==(count>0)){n.alive=count>0;resources._setNodeMatrix(n);}
    n.remaining=count;n.respawnAt=0;if(!n.alive)n.mineProgress=0;
  }
  function setBuilding(entry) {
    const [id,kind,x,z,angle]=entry??[];
    if(!Number.isSafeInteger(id)||buildings.has(id)||!allowedMachine(kind)||!Object.hasOwn(buildingTable,kind))return;
    const old=build.nextId;build.nextId=id;
    const result=build.placeAt(kind,x,z,angle);
    build.nextId=Math.max(old,build.nextId);
    if(result)buildings.add(id);
  }
  function setItems(next) {
    if(!next)return;
    const same=ready&&Object.keys(items).length===Object.keys(next).length&&Object.entries(next).every(([id,value])=>items[id]===value);
    if(!same){items={...next};inventory.restore({items});}
  }
  return {
    campaign,
    reset(){ready=false;revision=0;items={...startItems};buildings.clear();campaignSeq=-1;},
    get revision(){return revision;}, get ready(){return ready;},
    snapshot(s) {
      if(!s||!Number.isSafeInteger(s.rev)||s.rev<revision||!s.nodes||!Array.isArray(s.buildings))return false;
      if(s.campaign)campaign(s.campaign);
      for(const n of resources.nodes) {
        const count=Object.hasOwn(s.nodes,n.id)?s.nodes[n.id][0]:n.max;
        if(n.remaining!==count||n.alive!==(count>0))setNode(n.id,count);
      }
      const expected=new Set(s.buildings.map(x=>x[0]));
      for(const id of buildings)if(!expected.has(id)){build.remove(build.byId.get(id),{refund:false,silent:true});buildings.delete(id);}
      for(const entry of s.buildings)setBuilding(entry);
      setItems(s.items);revision=s.rev;ready=true;return true;
    },
    delta(m) {
      if(!ready||m.rev!==revision+1)return false;
      if(m.node)setNode(m.node[0],m.node[1]);
      if(m.respawn)for(const id of m.respawn){const n=nodeById.get(id);if(n){n.mineProgress=0;setNode(id,n.max);}}
      if(m.building)setBuilding(m.building);
      setItems(m.items);revision=m.rev;return true;
    },
    verify(m) {
      if(!Array.isArray(m.p)||m.p.length!==4||!m.p.every(Number.isFinite))return 'position';
      const [x,y,z]=m.p;
      if(m.kind==='mine') {
        const n=nodeById.get(m.a.id);
        if(!n)return 'action';
        if(!n.alive||n.remaining<=0)return 'depleted';
        if((itemTable[n.type]?.stage??0)>resources.stage)return 'action';
        return Math.hypot(n.x-x,n.z-z,Math.max(0,Math.abs(n.y-y)-1))>reach+1.1?'position':null;
      }
      const a=m.a;
      if(m.kind!=='build'||!allowedMachine(a.kind)||!Object.hasOwn(buildCosts,a.kind)||!Object.hasOwn(buildingTable,a.kind))return 'action';
      if(Math.hypot(a.x-x,a.z-z)>buildingReach||Math.abs(y-build.terrain.getHeightAt(x,z))>4)return 'position';
      // Canonical geometry/overlap check, independent of the host's own wallet.
      // The relay independently checks and debits the requester's actual room wallet.
      const held=build.inventory;
      let result;
      try {build.inventory={canAfford:()=>true};result=build._validate(a.kind,a.x,a.z,{position:{x,y,z}});}
      finally {build.inventory=held;}
      return result?.valid?null:'place';
    },
    effect(kind,args,name) {
      if(kind==='mine'){sceneBus.emit('audio:collect',{type:name});hud.toast(`Mined ${itemTable[name]?.name??name}`);}
      else {build.cancelPlacement();sceneBus.emit('audio:build');hud.toast(`Built ${buildingTable[name]?.name??name}`);}
    }
  };
}
