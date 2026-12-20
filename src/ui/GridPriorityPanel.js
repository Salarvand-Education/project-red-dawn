import { TIERS,TIER_LABELS } from '../gameplay/GridPrioritySettings.js';
import { batteryReserveSummary } from './GridBatteryStatus.js';
import './grid-priority.css';

export function gridPriorityRows(view, action) {
  const el=(tag,text,classes)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(classes)x.className=classes;return x;};
  if(!view)return [el('p','Grid controls unavailable.')];
  const card=(key,title)=>{const x=el('div',null,'item');x.dataset.testid=key;x.append(el('b',title));return x;};
  const kw=n=>new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(n);
  const mode=card('grid-priority-summary',view.enabled?'Prioritized sharing':'Proportional sharing');
  const toggle=el('button',view.enabled?'Turn priorities off':'Turn priorities on');
  toggle.type='button';toggle.dataset.testid='grid-priority-toggle';toggle.setAttribute('aria-pressed',String(view.enabled));
  toggle.addEventListener('click',()=>action('enabled',!view.enabled));
  mode.append(toggle);
  mode.append(el('p',view.enabled?'Essential loads first, then Normal, then Deferred. Loads in the same tier share shortfalls.':'All loads share power in proportion to their needs. Turn priorities on to protect a group during a shortage.'));
  mode.append(el('p',`${kw(view.produced)} kW available / ${kw(view.consumed)} kW requested · ${Math.round(view.factor*100)}% grid supply. The grid-wide expedition checks use this total.`));
  if(view.fallback)mode.append(el('p','Using proportional sharing because the load list could not be matched to the grid.','requirements'));
  const summary=card('grid-priority-tiers','Power by tier');
  if(view.enabled&&!view.fallback) {
    for(const tier of TIERS) {
      const row=view.tiers[tier];
      const p=el('p',`${TIER_LABELS[tier]}: ${kw(row.served)} / ${kw(row.demand)} kW`);
      p.dataset.testid=`grid-tier-${tier}`;summary.append(p);
    }
  } else summary.append(el('p','Turn priorities on to see the tier totals.'));
  const groups=view.groups.map(group=>{
    const cardNode=card(`grid-group-${group.kind}`,group.name);
    const select=el('select');select.setAttribute('aria-label',`${group.name} priority`);
    select.dataset.testid=`grid-priority-${group.kind}`;select.disabled=!view.enabled;
    for(const tier of TIERS){const option=el('option',TIER_LABELS[tier]);option.value=tier;select.append(option);}
    select.value=group.tier;
    select.addEventListener('change',()=>action('tier',group.kind,select.value));
    cardNode.append(select,el('p',`${group.count} installed · ${kw(group.served)} / ${kw(group.demand)} kW delivered · ${Math.round(group.factor*100)}% power.`,'requirements'));
    return cardNode;
  });
  const hint=el('p',groups.length?'Changing a priority applies to all machines of that type.':'Build a machine that draws power to set its priority.','detail grid-priority-detail');
  const battery = batteryReserveSummary(view.battery);
  const reserve = battery ? card('grid-battery-reserve', 'Battery reserve') : null;
  if (reserve) reserve.append(el('p', `${battery.percent}% stored. ${battery.detail}`));
  return [...(reserve ? [reserve] : []), mode, summary, hint, ...groups];
}
