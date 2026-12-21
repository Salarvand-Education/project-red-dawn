import { automationTakeFit } from './AutomationTakeFit.js';
import './AutomationPanel.css';

// Generates rows for the game's existing field dialog. No global events or playback changes.
export function automationRows(view, action, { showCycleMeter = false, showBulkDeposit = false, suitRoom = null } = {}) {
  if (!view) {
    const missing=document.createElement('p');
    missing.textContent='This structure is no longer available.';
    return [missing];
  }
  const create=(tag,text,cls)=>{
    const el=document.createElement(tag);
    if (text != null) el.textContent=text;
    if (cls) el.className=cls;
    return el;
  };
  const button=(label,testId,fn,disabled=false)=>{
    const b=create('button',label);
    b.type='button'; b.dataset.testid=testId; b.disabled=disabled;
    b.addEventListener('click',fn);
    return b;
  };
  const rig=view.kind==='extractor_t1';
  const main=create('div',null,'item');
  main.dataset.testid='automation-status';
  main.append(create('b',`${view.used}/${view.capacity} units stored`));
  if (rig) main.append(button(view.enabled?'Pause extractor':'Enable extractor','automation-toggle',()=>action('toggle')));
  const status=create('p',view.fullCrate?'Crate is full. No room to store more ore.':view.status,'requirements');
  if(view.fullCrate) status.id='field-crate-full-status';
  main.append(status);
  if (rig) {
    const seconds=Math.floor(view.progress);
    main.append(create('p',`${view.oreName??'Unlinked'} · ${seconds}/${view.cycle}s of powered extraction.`, 'detail'));
    if (showCycleMeter && view.cycle > 0) {
      const meter=create('progress',null,'automation-cycle');
      meter.max=view.cycle;
      meter.value=view.progress;
      meter.setAttribute('aria-label','Powered extraction cycle');
      meter.setAttribute('aria-description',`${seconds} of ${view.cycle} powered seconds`);
      main.append(meter);
    }
  }
  const rows=view.items.filter(({id,stored,carried})=>rig?stored>0||id===view.ore:stored>0||carried>0).map(({id,name,stored,carried,held})=>{
    const row=create('div',null,'item');
    row.dataset.testid=`automation-${id}`;
    const actions=create('div',null,'automation-actions');
    const { free, quantity, full } = automationTakeFit(stored, held, suitRoom?.(id));
    const explainHold=view.explainCrateReservation&&held>0;
    const take=explainHold&&free===0?'Reserved':full?'Suit stack full':quantity>1?`Take ${quantity}`:'Take 1';
    actions.append(button(take,`automation-take-${id}`,()=>action('take',id,quantity),quantity===0));
    if (!rig) {
      const store=button('Store 1',`automation-put-${id}`,()=>action('put',id,1),!carried||view.used>=view.capacity);
      if(view.fullCrate&&carried) store.setAttribute('aria-describedby', 'field-crate-full-status');
      actions.append(store);
      if (showBulkDeposit && view.kind === 'field_crate') {
        const amount = Math.min(carried, Math.max(0, view.capacity - view.used));
        if (amount > 1) {
          const bulk = button(`Store ${amount}`, `automation-put-bulk-${id}`, () => action('put', id, amount));
          bulk.setAttribute('aria-label', `Store ${amount} ${name} in Field Crate`);
          actions.append(bulk);
        }
      }
    }
    row.append(create('b',name),actions,create('p',`${stored} stored · ${carried} in suit${held?` · ${held} reserved${explainHold?' by Fabricator':''}`:``}`));
    return row;
  });
  if (!rows.length) rows.push(create('p',rig?'No ore collected yet.':'No basic ore in the suit or crate.','detail'));
  return [main,...rows];
}
