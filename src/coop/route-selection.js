import {EXPEDITIONS} from '../gameplay/TerraformBalance.js';
const KEY='red-dawn-crew-selected-operation:v1';
const routes=new Map(EXPEDITIONS.map(route=>[route.id,route]));
const validRoom=room=>typeof room==='string'&&/^[a-f0-9]{32}$/.test(room);

// A local presentation preference only. The relay still owns all progress,
// spends and rewards. This never reads/changes the solo save, room token,
// or any teammate's chosen operation.
export function routeSelection(getStorage,now=Date.now) {
  let context=null, selected=null;
  function read() {
    try{return JSON.parse(getStorage()?.getItem(KEY)??'null');}catch{return null;}
  }
  function forget() {
    try{if(context&&read()?.room===context.room)getStorage()?.removeItem(KEY);}catch{}
    selected=null;
  }
  return {
    enter(room,expires){
      context=validRoom(room)&&Number.isSafeInteger(expires)&&expires>now()?{room,expires}:null;
      const row=read();
      if(row&&Number.isSafeInteger(row.expires)&&row.expires<=now())try{getStorage()?.removeItem(KEY);}catch{}
      selected=context&&row?.room===context.room&&row.expires===context.expires&&routes.has(row.route)?row.route:null;
    },
    choose(route){
      if(!context||context.expires<=now()||!routes.has(route))return;
      selected=route;
      try{getStorage()?.setItem(KEY,JSON.stringify({...context,route}));}catch{}
    },
    leave(keep){if(!keep)forget();context=null;selected=null;},
    resolve(live,stage,operations){
      const value=live??selected, route=routes.get(value);
      // Clear selection when the relay says this phase ended, the route won, or the
      // room expired. Never apply an earlier room's selection or choose for a player.
      if(!route||!context||context.expires<=now()||route.stage!==stage||operations[value]?.step>=route.steps.length) {
        if(selected!==null)forget();
        return null;
      }
      return value;
    },
  };
}
