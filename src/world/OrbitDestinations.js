export const PRIME_WORLD = 'red-dawn';
export const RELAY_WORLD = 'relay-01'; // The original prototype stays addressable for existing saves.
export const VESPER_WORLD = 'vesper-basin';

export const DESTINATIONS = Object.freeze({
  [PRIME_WORLD]: Object.freeze({ name: 'Red Dawn', description: 'The original Red Dawn landing field.' }),
  [RELAY_WORLD]: Object.freeze({ name: 'Relay 01', description: 'The original review site, using the Red Dawn map.', legacy: true }),
  [VESPER_WORLD]: Object.freeze({ name: 'Vesper Basin', description: 'A cold impact hollow below Gale Rim, with starter ore near Landing Bench and ice deposits on its floor.', arrivalYaw: -.62 }),
});

export const WORLDS = Object.freeze(Object.keys(DESTINATIONS));

export function routesFrom(state) {
  if (!state?.activeWorld) return [];
  // Prefer Vesper from Prime and Prime from the outer destinations. Preserve
  // access to Relay 01 only for players who have already visited the prototype.
  return [VESPER_WORLD, PRIME_WORLD, RELAY_WORLD].filter(id => id !== state.activeWorld &&
    (!DESTINATIONS[id].legacy || Object.hasOwn(state.worlds, id)));
}
