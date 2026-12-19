import './AutomationPanel.css';

// Generates rows for the game's existing field dialog. No global events or playback changes.
export function automationRows(view, action) {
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
  main.append(create('p',view.status,'requirements'));
  if (rig) {
    const seconds=Math.floor(view.progress);
    main.append(create('p',`${view.oreName??'Unlinked'} · ${seconds}/${view.cycle}s of powered extraction.`, 'detail'));
  }
  const rows=view.items.filter(({id,stored,carried})=>rig?stored>0||id===view.ore:stored>0||carried>0).map(({id,name,stored,carried,held})=>{
    const row=create('div',null,'item');
    row.dataset.testid=`automation-${id}`;
    const actions=create('div',null,'automation-actions');
    const free=Math.max(0,stored-held);
    const take=free>1?`Take ${free}`:'Take 1';
    actions.append(button(take,`automation-take-${id}`,()=>action('take',id,free),free===0));
    if (!rig) actions.append(button('Store 1',`automation-put-${id}`,()=>action('put',id,1),!carried||view.used>=view.capacity));
    row.append(create('b',name),actions,create('p',`${stored} stored · ${carried} in suit${held?` · ${held} reserved`:``}`));
    return row;
  });
  if (!rows.length) rows.push(create('p',rig?'No ore collected yet.':'No basic ore in the suit or crate.','detail'));
  return [main,...rows];
}
