const ns='http://www.w3.org/2000/svg';
const node=(tag,text)=>{const a=document.createElement(tag);if(text)a.textContent=text;return a;};
function svg(tag, attrs, text){const a=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))a.setAttribute(k,String(v));if(text)a.textContent=text;return a;}
export function surveyWreckRow({plan,state,pose}) {
  const row=node('section');row.className='item ruin-map';row.dataset.testid='survey-wreck-map';
  const x=wx=>150+(wx-39)*17, y=wz=>89+(wz+7)*15;
  const map=svg('svg',{viewBox:'0 0 330 185',role:'img','aria-label':`Survey wreck floor plan. Entry south. Access card ${plan.keySide>0?'east':'west'} of the hub${plan.elbow?' through a bend':''}. Vault north; alternate exit ${plan.keySide>0?'west':'east'}.`});
  map.append(svg('rect',{width:330,height:185,rx:8,fill:'#131d27'}));
  for(const r of plan.rooms) map.append(svg('rect',{x:x(r.x-1.7),y:y(r.z-1.7),width:57.8,height:51,fill:'#243747'}));
  for(const wall of plan.walls) map.append(svg('line',{x1:x(wall.ax),x2:x(wall.bx),y1:y(wall.az),y2:y(wall.bz),stroke:'#8ea8bb','stroke-width':2.2}));
  if(!state.key) {
    const s=plan.shutter;
    map.append(svg('line',{x1:x(s.ax),x2:x(s.bx),y1:y(s.az),y2:y(s.bz),stroke:'#efa396','stroke-width':3}));
  }
  const dot=(r,label,fill,tx,ty)=>{
    map.append(svg('circle',{cx:x(r.x),cy:y(r.z),r:4,fill}));
    map.append(svg('text',{x:tx,y:ty,'font-size':12,'font-weight':650,fill},label));
  };
  dot(plan.byId.vault,state.salvaged?'Emptied':'Vault','#f6d595',141,27);
  dot(plan.byId.card,state.key?'Card found':'Access card','#d2c0ff',plan.keySide>0?222:11,plan.elbow?50:82);
  dot(plan.fallback,'Exit','#a9def5',plan.keySide>0?19:248,105);
  dot(plan.entrance,'Entry','#f6d595',172,171);
  if(Math.abs(pose.x-39)<6.2&&Math.abs(pose.z+7)<6.2) {
    const marker=svg('circle',{cx:x(pose.x),cy:y(pose.z),r:4.8,fill:'#8bd3ff',stroke:'#131d27','stroke-width':2});
    marker.append(svg('title',{},'Your position'));map.append(marker);
  }
  const title=node('b','Survey Wreck');
  const status=node('p',state.salvaged?'Salvage recovered. Both exits remain open.':state.key?'Access card found. The vault is open.':'Find the access card before opening the vault.');
  status.dataset.testid='survey-wreck-status';
  row.append(title,node('p',`Optional salvage · Seed ${plan.seed} · East–northeast of the landing pod`),map,status,
    node('p','Amber posts mark the south entrance. Pale blue posts mark the fallback exit. Neither exit requires a key.'));
  return row;
}
