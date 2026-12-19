// Optional branches after the basic supplies. Existing recipes and costs are unchanged.
export const REFINED_SUPPLY_RECIPES = Object.freeze({
  filter_mesh: Object.freeze({ id:'filter_mesh', name:'Press Filter Mesh', output:'filter_mesh', qty:2,
    cost:Object.freeze({silicate:1,magnesium:1}), minStage:1, station:true,
    desc:'Make two filters from Silicate and Magnesium. Use each filter for an oxygen or water batch.' }),
  oxygen_batch: Object.freeze({ id:'oxygen_batch', name:'Batch Oxygen Capsules', output:'oxygen_capsule', qty:2,
    cost:Object.freeze({filter_mesh:1,cobalt:3}), minStage:1, station:true,
    desc:'Turn one Filter Mesh and 3 Cobalt into 2 capsules. Saves 1 Cobalt versus two single crafts.' }),
  filtered_water_batch: Object.freeze({ id:'filtered_water_batch', name:'Filter Brine Batch', output:'water_bottle', qty:4,
    cost:Object.freeze({filter_mesh:1,brine:3}), minStage:2, station:true,
    desc:'Turn one Filter Mesh and 3 Brine Salts into 4 Water Bottles.' }),
});
