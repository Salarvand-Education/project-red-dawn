import { TIERS,TIER_LABELS } from '../gameplay/GridPrioritySettings.js';
import { batteryReserveSummary } from './GridBatteryStatus.js';
import './grid-priority.css';

let kwFormatter;
const kw=n=>(kwFormatter??=new Intl.NumberFormat('en',{maximumFractionDigits:2})).format(n);
const put=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
const node=(tag,text,classes)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(classes)el.className=classes;
  return el;
};
const card=(key,title)=>{
  const el=node('div',null,'item'), label=node('b',title);
  el.dataset.testid=key;
  el.append(label);
  return {el,label};
};
const panels=new WeakMap();

function makePanel(container,view){
  const reserve=card('grid-battery-reserve','Battery reserve');
  const reserveText=node('p');reserve.el.append(reserveText);
  const mode=card('grid-priority-summary','');
  const toggle=node('button');toggle.type='button';toggle.dataset.testid='grid-priority-toggle';
  const help=node('p'), gridSupply=node('p');
  const fallback=node('p','Using proportional sharing because the load list could not be matched to the grid.','requirements');
  mode.el.append(toggle,help,gridSupply);
  const summary=card('grid-priority-tiers','Power by tier');
  const tiers=TIERS.map(tier=>{const el=node('p');el.dataset.testid=`grid-tier-${tier}`;return el;});
  const tierHint=node('p','Turn priorities on to see the tier totals.');
  const hint=node('p',view.groups.length?'Changing a priority applies to all machines of that type.':'Build a machine that draws power to set its priority.','detail grid-priority-detail');
  const panel={toggle,help,gridSupply,fallback,mode,reserve,reserveText,summary,tiers,tierHint,action:null,view:null,showTiers:null};
  toggle.addEventListener('click',()=>panel.action('enabled',!panel.view.enabled));
  panel.groups=view.groups.map(group=>{
    const row=card(`grid-group-${group.kind}`,group.name);
    const select=node('select');select.dataset.testid=`grid-priority-${group.kind}`;
    for(const tier of TIERS){const option=node('option',TIER_LABELS[tier]);option.value=tier;select.append(option);}
    select.addEventListener('change',()=>panel.action('tier',group.kind,select.value));
    const detail=node('p',null,'requirements');
    row.el.append(select,detail);
    return {kind:group.kind,row,select,detail};
  });
  container.replaceChildren(mode.el,summary.el,hint,...panel.groups.map(group=>group.row.el));
  return panel;
}

export function renderGridPriority(container,view,action){
  if(!view){
    panels.delete(container);
    container.replaceChildren(node('p','Grid controls unavailable.'));
    return;
  }
  let panel=panels.get(container);
  if(!panel||panel.mode.el.parentNode!==container||panel.groups.length!==view.groups.length||
      panel.groups.some((group,i)=>group.kind!==view.groups[i].kind)){
    panel=makePanel(container,view);
    panels.set(container,panel);
  }
  panel.action=action;
  panel.view=view;
  const {toggle,mode,help,gridSupply,fallback,reserve,reserveText,summary,tiers,tierHint}=panel;
  // The reserve precedes the grid controls and is absent when not installed.
  // Keep the live read-only summary and reuse its DOM node on policy changes.
  const battery = batteryReserveSummary(view.battery);
  if (battery) {
    put(reserveText, `${battery.percent}% stored. ${battery.detail}`);
    if (reserve.el.parentNode!==container) container.insertBefore(reserve.el,mode.el);
  } else if (reserve.el.parentNode===container) reserve.el.remove();
  put(mode.label,view.enabled?'Prioritized sharing':'Proportional sharing');
  put(toggle,view.enabled?'Turn priorities off':'Turn priorities on');
  if(toggle.getAttribute('aria-pressed')!==String(view.enabled))toggle.setAttribute('aria-pressed',String(view.enabled));
  put(help,view.enabled?'Essential loads first, then Normal, then Deferred. Loads in the same tier share shortfalls.':'All loads share power in proportion to their needs. Turn priorities on to protect a group during a shortage.');
  put(gridSupply,`${kw(view.produced)} kW available / ${kw(view.consumed)} kW requested · ${Math.round(view.factor*100)}% grid supply. The grid-wide expedition checks use this total.`);
  if(view.fallback&&!fallback.parentNode)mode.el.append(fallback);
  else if(!view.fallback&&fallback.parentNode)fallback.remove();
  const showTiers=view.enabled&&!view.fallback;
  if(panel.showTiers!==showTiers){
    summary.el.replaceChildren(summary.label,...(showTiers?tiers:[tierHint]));
    panel.showTiers=showTiers;
  }
  if(showTiers)TIERS.forEach((tier,i)=>{
    const row=view.tiers[tier];
    put(tiers[i],`${TIER_LABELS[tier]}: ${kw(row.served)} / ${kw(row.demand)} kW`);
  });
  panel.groups.forEach(({row,select,detail},i)=>{
    const group=view.groups[i], label=`${group.name} priority`;
    put(row.label,group.name);
    if(select.getAttribute('aria-label')!==label)select.setAttribute('aria-label',label);
    if(select.disabled===view.enabled)select.disabled=!view.enabled;
    if(select.value!==group.tier)select.value=group.tier;
    put(detail,`${group.count} installed · ${kw(group.served)} / ${kw(group.demand)} kW delivered · ${Math.round(group.factor*100)}% power.`);
  });
}
