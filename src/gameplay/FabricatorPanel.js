import { fabricatorCollectControl } from './FabricatorCollectControl.js';
import { fabricatorBatchMeter } from './FabricatorBatchMeter.js';
import './FabricatorPanel.css';

export function fabricatorRows(view, action, explainTarget = false, showCycleMeter = false, suitRoom = null, explainCancel = false) {
  const tag=(type,text,cls)=>{const x=document.createElement(type); if(text!=null)x.textContent=text; if(cls)x.className=cls;return x;};
  if(!view) return [tag('p','Fabricator unavailable.')];
  const group=(test,label)=>{const el=tag('div',null,'item');el.dataset.testid=test;el.append(tag('b',label));return el;};
  const button=(text,id,fn,disabled=false)=>{const b=tag('button',text); b.type='button'; b.dataset.testid=id;b.disabled=disabled;b.addEventListener('click',fn);return b;};
  const select=(id,label,value,options,placeholder='')=>{
    const el=tag('select'); el.dataset.testid=`fab-${id}`;el.setAttribute('aria-label',label);
    if(placeholder){const o=tag('option',placeholder);o.value='';o.disabled=true;el.append(o);}
    for(const opt of options){const o=tag('option',opt.name);o.value=opt.id;el.append(o);}
    el.value=value??'';if(el.selectedIndex===-1&&placeholder)el.value='';
    el.disabled=view.reserved||options.length===0;
    if(id==='target'&&explainTarget) el.setAttribute('aria-describedby','fab-output-target-help');
    el.addEventListener('change',()=>action(id,['target','keep'].includes(id)?Number(el.value):el.value));
    return el;
  };
  const status=group('fab-status',`${view.used}/${view.capacity} units stored`);
  const actions=tag('div',null,'fabricator-actions');
  const cancel = button('Cancel batch','fab-cancel',()=>action('cancel'),!view.reserved);
  actions.append(button(view.enabled?'Pause':'Enable','fab-toggle',()=>action('toggle')), cancel);
  status.append(actions,tag('p',view.status,'requirements'),tag('p',`${Math.floor(view.progress)}/${view.cycle}s powered · ${view.reserved?'Ingredients reserved':'No ingredients reserved'}`));
  const cycleMeter = showCycleMeter ? fabricatorBatchMeter(view) : null;
  if (cycleMeter) {
    const meter = tag('progress', null, 'fabricator-batch-meter');
    meter.max = cycleMeter.max;
    meter.value = cycleMeter.value;
    meter.setAttribute('aria-label', 'Powered fabrication batch');
    meter.setAttribute('aria-description', cycleMeter.description);
    status.append(meter);
  }
  if (explainCancel && view.reserved) {
    const warning = tag('p', 'Canceling clears batch progress, releases held ingredients, and pauses fabrication. Pausing alone keeps the batch.', 'detail');
    warning.id = 'fab-cancel-help';
    cancel.setAttribute('aria-describedby', warning.id);
    status.append(warning);
  }
  const choice=group('fab-options','Batch settings');
  const settings=tag('div',null,'fabricator-settings');
  const units=n=>`${n} ${n===1?'unit':'units'}`;
  const fields=[
    ['source','Input crate',view.source,view.sources,'Choose a crate'],
    ['recipe','Recipe',view.recipe,view.recipes,'Choose a recipe'],
    ['target','Output target',view.target,[1,2,3,4,5,6,7,8].map(n=>({id:n,name:units(n)})),''],
    ['keep','Keep in crate per ingredient',view.keep,[0,1,2,3,4,5,6,7,8].map(n=>({id:n,name:units(n)})),''],
  ];
  for(const [id,label,value,options,placeholder] of fields){const field=tag('label',label);field.append(select(id,label,value,options,placeholder));settings.append(field);}
  choice.append(settings);
  if(explainTarget){
    const hint=tag('p','Output target caps stored items. Collect finished items to make room for more.','detail');
    hint.id='fab-output-target-help';
    choice.append(hint);
  }
  if(!view.sources.length) choice.append(tag('p','Build a dry Field Crate within 12 m, then select it here.','detail'));
  if(view.reserved) choice.append(tag('p','Cancel or finish the batch before changing settings.','detail'));
  const inputRows=view.inputs.map(({name,perBatch,available,held,floor,missing})=>{
    const row=group(`fab-input-${name.replace(/\s+/g,'-').toLowerCase()}`,name);
    row.append(tag('p',`${perBatch} per batch · ${available} in crate · ${held} held · keep ${floor}`));
    if(missing>0) row.append(tag('p',`${missing} more needed in this crate.`, 'requirements'));
    return row;
  });
  const outputRows=view.output.map(({id,name,quantity})=>{
    const row=group(`fab-output-${id}`,`${name} · ${quantity}`);
    const collect = fabricatorCollectControl(quantity, name, suitRoom?.(id));
    const control = button(collect.label, `fab-take-${id}`, () => action('take', id), collect.disabled);
    if (collect.accessible) control.setAttribute('aria-label', collect.accessible);
    row.append(control);
    return row;
  });
  return [status,choice,...inputRows,...outputRows];
}
