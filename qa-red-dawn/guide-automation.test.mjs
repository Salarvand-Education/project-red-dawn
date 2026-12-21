import assert from 'node:assert/strict';
import test from 'node:test';
import { automationGuideRows } from '../src/ui/AutomationGuide.js';
import { AUTOMATION } from '../src/gameplay/SoloAutomation.js';
import { FABRICATOR } from '../src/gameplay/SoloFabricator.js';
import { STAGES } from '../src/gameplay/TerraformBalance.js';

test('automation guide reflects the unlock stages and machine limits',()=>{
  const [crate,rig,fab]=automationGuideRows();
  assert.deepEqual([crate.stage,rig.stage,fab.stage],[AUTOMATION.field_crate,AUTOMATION.extractor_t1,FABRICATOR].map(machine=>STAGES[machine.stage].name));
  assert.match(crate.text,new RegExp(`${AUTOMATION.field_crate.capacity} units`));
  assert.match(rig.text,new RegExp(`${AUTOMATION.extractor_t1.link} m.*${AUTOMATION.extractor_t1.kw} kW`));
  assert.match(fab.text,new RegExp(`${FABRICATOR.kw} kW.*${FABRICATOR.reach} m`));
});
