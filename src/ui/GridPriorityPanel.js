import { BALANCE } from '../gameplay/TerraformBalance.js';
import { TIERS,TIER_LABELS } from '../gameplay/GridPrioritySettings.js';
import { batteryChargeLabel, batteryReserveSummary } from './GridBatteryStatus.js';
import './grid-priority.css';

// Subtract the grid allocator's floating-point margin before calling a full group short.
const GROUP_SHARE_MARGIN = 1e-7;

const outpostMinimum = Math.round(BALANCE.power.outpostMinFactor * 100);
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
  help.id='grid-priority-mode-help';
  mode.sources=node('p');
  mode.sources.dataset.testid='grid-supply-sources';
  const fallback=node('p','Using proportional sharing because the load list could not be matched to the grid.','requirements');
  mode.shortfall=node('p',null,'requirements');
  mode.shortfall.dataset.testid='grid-shortfall-kw';
  mode.el.append(toggle,help,gridSupply);
  const summary=card('grid-priority-tiers','Power by tier');
  const tiers=TIERS.map(tier=>{const el=node('p');el.dataset.testid=`grid-tier-${tier}`;return el;});
  const tierHint=node('p','Turn priorities on to see the tier totals.');
  const hint=node('p',null,'detail grid-priority-detail');
  hint.id='grid-priority-editing-hint';
  const panel={toggle,help,gridSupply,fallback,mode,reserve,reserveText,summary,tiers,tierHint,hint,action:null,view:null,showTiers:null};
  toggle.addEventListener('click',()=>panel.action('enabled',!panel.view.enabled));
  panel.groups=view.groups.map(group=>{
    const row=card(`grid-group-${group.kind}`,group.name);
    const select=node('select');select.dataset.testid=`grid-priority-${group.kind}`;
    for(const tier of TIERS){const option=node('option',TIER_LABELS[tier]);option.value=tier;select.append(option);}
    select.addEventListener('change',()=>panel.action('tier',group.kind,select.value));
    const detail=node('p',null,'requirements');
    detail.id=`grid-delivery-${group.kind}`;
    row.el.append(select,detail);
    return {kind:group.kind,row,select,detail};
  });
  container.replaceChildren(mode.el,summary.el,hint,...panel.groups.map(group=>group.row.el));
  return panel;
}

export function renderGridPriority(container,view,action,{showOutpostThreshold=false,labelEmptyTiers=false,describeMode=false,describeGroupDelivery=false}={}){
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
  const {toggle,mode,help,gridSupply,fallback,reserve,reserveText,summary,tiers,tierHint,hint}=panel;
  put(hint,view.groups.length?(view.explainTierEditing&&!view.enabled
    ?'Turn priorities on to edit. A tier applies to every machine of its type.'
    :'Changing a priority applies to all machines of that type.'):'Build a machine that draws power to set its priority.');
  // The reserve precedes the grid controls and is absent when not installed.
  // Keep the live read-only summary and reuse its DOM node on policy changes.
  const battery = batteryReserveSummary(view.battery,view.showBatteryFlow);
  if (battery) {
    put(reserveText, `${batteryChargeLabel(view.battery, view.exactBatteryEndpoints)} stored. ${battery.detail}`);
    if (reserve.el.parentNode!==container) container.insertBefore(reserve.el,mode.el);
  } else if (reserve.el.parentNode===container) reserve.el.remove();
  put(mode.label,view.enabled?'Prioritized sharing':'Proportional sharing');
  put(toggle,view.enabled?'Turn priorities off':'Turn priorities on');
  if(toggle.getAttribute('aria-pressed')!==String(view.enabled))toggle.setAttribute('aria-pressed',String(view.enabled));
  if (describeMode) {
    if (toggle.getAttribute('aria-describedby')!==help.id) toggle.setAttribute('aria-describedby',help.id);
  } else if (toggle.hasAttribute('aria-describedby')) toggle.removeAttribute('aria-describedby');
  put(help,view.enabled?'Essential loads first, then Normal, then Deferred. Loads in the same tier share shortfalls.':'All loads share power in proportion to their needs. Turn priorities on to protect a group during a shortage.');
  const percentSupply = view.almostFullShortfall ? 'under 100%' : `${Math.round(view.factor*100)}%`;
  put(gridSupply,`${kw(view.produced)} kW available / ${kw(view.consumed)} kW requested · ${percentSupply} grid supply. The grid-wide expedition checks use this total.`);
  const {generation,discharging}=view.battery??{};
  if(view.showSupplySources&&Number.isFinite(generation)&&Number.isFinite(discharging)&&discharging>0){
    const batteryKw=discharging<.01?'less than 0.01':kw(discharging);
    put(mode.sources,`Generators: ${kw(generation)} kW · Battery: ${batteryKw} kW`);
    if(!mode.sources.parentNode)gridSupply.after(mode.sources);
  }else if(mode.sources.parentNode)mode.sources.remove();
  if(view.shortfallKw>0){
    const amount=view.shortfallKw<.01 ? 'less than 0.01' : kw(view.shortfallKw);
    put(mode.shortfall,`Shortfall: ${amount} kW.`);
    if(!mode.shortfall.parentNode)gridSupply.after(mode.shortfall);
  }else if(mode.shortfall.parentNode)mode.shortfall.remove();
  if(view.fallback&&!fallback.parentNode)mode.el.append(fallback);
  else if(!view.fallback&&fallback.parentNode)fallback.remove();
  const showTiers=view.enabled&&!view.fallback;
  if(panel.showTiers!==showTiers){
    summary.el.replaceChildren(summary.label,...(showTiers?tiers:[tierHint]));
    panel.showTiers=showTiers;
  }
  if(showTiers)TIERS.forEach((tier,i)=>{
    const row=view.tiers[tier];
    const amount = labelEmptyTiers && row.demand === 0 ? 'No active loads' : `${kw(row.served)} / ${kw(row.demand)} kW`;
    put(tiers[i],`${TIER_LABELS[tier]}: ${amount}`);
  });
  panel.groups.forEach(({row,select,detail},i)=>{
    const group=view.groups[i], label=`${group.name} priority`;
    put(row.label,group.name);
    if(select.getAttribute('aria-label')!==label)select.setAttribute('aria-label',label);
    const description=[describeGroupDelivery&&detail.id,view.explainTierEditing&&hint.id].filter(Boolean).join(' ');
    if(description) {
      if(select.getAttribute('aria-describedby')!==description)select.setAttribute('aria-describedby',description);
    } else if(select.hasAttribute('aria-describedby'))select.removeAttribute('aria-describedby');
    if(select.disabled===view.enabled)select.disabled=!view.enabled;
    if(select.value!==group.tier)select.value=group.tier;
    const rounded = Math.round(group.factor * 100);
    const belowOutpostCutoff = showOutpostThreshold && group.kind === 'oxygen_outpost' &&
      group.meetsRefillPower === false && rounded === outpostMinimum;
    const belowFull = view.showGroupShortfalls && rounded === 100 && group.factor < 1 - GROUP_SHARE_MARGIN;
    const percent = belowOutpostCutoff ? `under ${outpostMinimum}%` : belowFull ? 'under 100%' : `${rounded}%`;
    put(detail,`${group.count} installed · ${kw(group.served)} / ${kw(group.demand)} kW delivered · ${percent} power.`);
  });
}
