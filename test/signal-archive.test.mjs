import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveLinked, hasRuinBlueprint, hasRuinDownlink, newRuinState, performRuinAction, restoreRuin, RUIN, ruinTargetAt } from '../src/gameplay/AuthoredRuin.js';
const { maintenance, pressure, downlink } = RUIN.archive.targets;
const commit = () => true;
const jsonReload = s => restoreRuin(JSON.parse(JSON.stringify(s)));

for (const order of [[maintenance,pressure],[pressure,maintenance]]) {
  test(`archive accepts ${order.map(x=>x.id).join(' then ')}; hidden downlink is a separate one-time action`,()=>{
    const initial=newRuinState();
    assert.equal(ruinTargetAt(initial,downlink),null);
    assert.equal(performRuinAction(initial,downlink,'downlink',commit).outcome,'unavailable');
    const once=performRuinAction(initial,order[0],order[0].id,commit);
    assert.equal(once.outcome,'awarded');
    assert.equal(once.archiveRevealed,false);
    assert.equal(ruinTargetAt(jsonReload(once.state),order[0]).read,true);
    const twice=performRuinAction(jsonReload(once.state),order[1],order[1].id,commit);
    assert.equal(twice.archiveRevealed,true);
    assert.equal(hasRuinBlueprint(twice.state),true);
    assert.deepEqual(twice.state.evidence,['maintenance','pressure']);
    assert.equal(ruinTargetAt(twice.state,downlink).label,'Recover shelter flight seal');
    let writes=0;
    const save=()=>{writes++;return true;};
    const final=performRuinAction(twice.state,downlink,'downlink',save);
    assert.equal(hasRuinDownlink(final.state),true);
    assert.equal(performRuinAction(jsonReload(final.state),downlink,'downlink',save).outcome,'claimed');
    assert.equal(writes,1);
    assert.deepEqual(initial,newRuinState());
  });
}

test('legacy Signal Shelter save retains blueprint and can read records without a second award',()=>{
  const prior=restoreRuin({schema:1,blueprints:[RUIN.blueprintId]});
  assert.equal(hasRuinBlueprint(prior),true);
  assert.equal(archiveLinked(prior),false);
  assert.equal(ruinTargetAt(prior,pressure).label,'Read pressure records');
  const updated=performRuinAction(prior,pressure,'pressure',commit);
  assert.equal(updated.blueprintAwarded,false);
  assert.deepEqual(updated.state.blueprints,[RUIN.blueprintId]);
  assert.deepEqual(updated.state.evidence,['pressure']);
});

test('failed save, stale or out-of-room input, and malformed snapshots never mint progress',()=>{
  const original=newRuinState(); let writes=0;
  const commitCount=()=>{writes++;return true;};
  // Outside side of the thin east wall, within distance of the recorder but not in its room.
  assert.equal(ruinTargetAt(original,{x:12.04,z:23.1}),null);
  assert.equal(performRuinAction(original,{x:12.01,z:24},'maintenance',commitCount).outcome,'out-of-range');
  assert.equal(performRuinAction(original,pressure,'toString',commitCount).outcome,'unavailable');
  assert.equal(writes,0);
  const failed=performRuinAction(original,maintenance,'maintenance',()=>false);
  assert.equal(failed.outcome,'save-failed');
  assert.equal(failed.state,original);
  assert.deepEqual(restoreRuin({schema:2,blueprints:['unknown'],evidence:['maintenance','maintenance','forged'],discoveries:['downlink']}),{schema:2,blueprints:[],evidence:['maintenance'],discoveries:[]});
  assert.deepEqual(restoreRuin({schema:3,blueprints:[RUIN.blueprintId]}),newRuinState());
});
