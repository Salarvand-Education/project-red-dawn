import { AUTOMATION } from '../gameplay/SoloAutomation.js';
import { FABRICATOR } from '../gameplay/SoloFabricator.js';
import { STRUCTURES } from '../gameplay/Machines.js';
import { STAGES } from '../gameplay/TerraformBalance.js';

/** Local-solo guide copy reads the same limits as the machines. */
export function automationGuideRows() {
  const crate = AUTOMATION.field_crate;
  const extractor = AUTOMATION.extractor_t1;
  return [
    { title: STRUCTURES.field_crate.name, stage: STAGES[crate.stage].name,
      text: `Stores up to ${crate.capacity} units of basic ore. Inspect the crate to move ore to or from your suit.` },
    { title: STRUCTURES.extractor_t1.name, stage: STAGES[extractor.stage].name,
      text: `Mine a basic vein by hand first. Build within ${extractor.link} m. It runs on ${extractor.kw} kW of spare power. Collect its ore yourself.` },
    { title: STRUCTURES.fabricator_t1.name, stage: STAGES[FABRICATOR.stage].name,
      text: `Needs ${FABRICATOR.kw} kW of spare power and a dry Field Crate within ${FABRICATOR.reach} m. Select the crate and recipe, then put the ingredients in the crate.` },
  ];
}
