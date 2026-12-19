export const RUIN = Object.freeze({
  id: 'signal-shelter', region: 'Landing Basin', routeId: 'mast-baseline', title: 'Signal Shelter',
  intro: 'An optional detour off the Wind Mast route. Recover a field oxygen blueprint without changing the main operation.',
  mast: { x: 20, z: 13 },
  entrance: { x: 12.5, z: 24.5 },
  vestibule: { x: 8, z: 24.5 },
  hatch: { x: 8, z: 27 },
  terminal: { x: 8, z: 29.25 },
  fallback: { x: 8, z: 32.25 },
  rooms: [
    { id: 'entry', title: 'Entry Court', minX: 4, maxX: 12, minZ: 22.5, maxZ: 27 },
    { id: 'records', title: 'Records Bay', minX: 4, maxX: 12, minZ: 27, maxZ: 31.5 },
  ],
  // Authored panels: east gate, connecting doorway, and south opening are permanent and require no power.
  walls: [
    [4,22.5,12,22.5], [4,22.5,4,31.5], [12,22.5,12,23.3], [12,25.7,12,31.5],
    [4,27,6.7,27], [9.3,27,12,27], [4,31.5,6.7,31.5], [9.3,31.5,12,31.5],
  ],
  blueprintId: 'field_oxygen_capsule', blueprintLabel: 'Field Oxygen Capsule',
  archive: {
    title: 'The Second Signal',
    reveal: 'The crew left an unpowered relay east of the south exit. Check the downlink beside the green path.',
    epilogue: 'The second signal came from a hand-cranked relay, not an automated loop. The crew stopped to send a warning before they moved north.',
    targets: {
      maintenance: { id: 'maintenance', room: 'entry', x: 10.5, z: 24, title: 'Maintenance recorder', text: 'We shut down the tower at sunset. If there is a second pulse, it is coming from a hand-cranked relay, not the mast.' },
      pressure: { id: 'pressure', room: 'records', x: 8, z: 29.25, title: 'Pressure records', text: 'Final survey: our spare relay is east of the south exit. We tagged it with a white downlink plate.' },
      downlink: { id: 'downlink', room: 'outside', x: 11.2, z: 33, title: 'Hidden downlink', text: 'Recovered the shelter flight seal.' },
    },
  },
});
export const RUIN_PANEL_DEPTH = .35;
const reach = 1.6;
const gap = (p, point) => Math.hypot(p.x - point.x, p.z - point.z);
const panelDistance = (x,z,[x0,z0,x1,z1]) => Math.hypot(x-Math.min(x1,Math.max(x0,x)), z-Math.min(z1,Math.max(z0,z)));
export const ruinContainsSolid = (x,z,r=.25) => RUIN.walls.some(wall => panelDistance(x,z,wall) < RUIN_PANEL_DEPTH / 2 + r);
export const ruinBlocksMove = (fx,fz,x,z,r=.25) => RUIN.walls.some(wall => {
  const d = panelDistance(x,z,wall);
  return d < RUIN_PANEL_DEPTH / 2 + r && d + 1e-8 < panelDistance(fx,fz,wall);
});
export const ruinReservesBuild = (x,z,r=0) => x+r>3 && x-r<14.5 && z+r>21.5 && z-r<34;
const required = ['maintenance','pressure'];
const outside = pose => pose.z >= 31.72;
export const newRuinState = () => ({ schema: 2, blueprints: [], evidence: [], discoveries: [] });
export const archiveLinked = state => required.every(id => state?.evidence?.includes(id));
export const hasRuinBlueprint = state => state?.blueprints?.includes(RUIN.blueprintId) === true;
export const hasRuinDownlink = state => state?.discoveries?.includes('downlink') === true;

export function restoreRuin(data) {
  const normalized = newRuinState();
  if (data?.schema !== 1 && data?.schema !== 2) return normalized;
  if (Array.isArray(data.blueprints) && hasRuinBlueprint(data)) normalized.blueprints = [RUIN.blueprintId];
  if (data.schema !== 2) return normalized;
  if (Array.isArray(data.evidence)) normalized.evidence = required.filter(id => data.evidence.includes(id));
  if (archiveLinked(normalized) && Array.isArray(data.discoveries) && hasRuinDownlink(data)) normalized.discoveries = ['downlink'];
  return normalized;
}

function canReach(pose, target) {
  if (!Number.isFinite(pose?.x) || !Number.isFinite(pose?.z) || gap(pose,target) > reach) return false;
  if (target.room === 'outside') {
    if (!outside(pose)) return false;
  } else {
    const room = RUIN.rooms.find(room => room.id === target.room);
    if (pose.x < room.minX || pose.x > room.maxX || pose.z < room.minZ || pose.z > room.maxZ) return false;
  }
  // Near a thin partition isn't the same as reaching the device. Trace the short interaction segment.
  for (let i=1; i<12; i++) if (ruinContainsSolid(pose.x+(target.x-pose.x)*i/12,pose.z+(target.z-pose.z)*i/12,.02)) return false;
  return true;
}

export const inRuinReach = pose => canReach(pose,RUIN.archive.targets.pressure);
function isRead(state,id) {
  if (id === 'downlink') return hasRuinDownlink(state);
  return state?.evidence?.includes(id) && (id !== 'pressure' || hasRuinBlueprint(state));
}

const actionNames = {
  maintenance: ['Read maintenance recorder','Maintenance recorder archived'],
  pressure: ['Recover Field Oxygen Capsule blueprint','Blueprint already recovered'],
  downlink: ['Recover shelter flight seal','Shelter flight seal already recovered'],
};
export function ruinTargetAt(state, pose) {
  return Object.values(RUIN.archive.targets).filter(target =>
    (target.id !== 'downlink' || archiveLinked(state)) && canReach(pose,target))
    .sort((a,b) => gap(pose,a)-gap(pose,b)).map(target => {
      const read = Boolean(isRead(state,target.id));
      const label = target.id === 'pressure' && hasRuinBlueprint(state) && !read ? 'Read pressure records' : actionNames[target.id][+read];
      return { id: target.id, name: target.title, read, label };
    })[0] ?? null;
}

export function performRuinAction(state, pose, id, commit) {
  if (!Object.hasOwn(RUIN.archive.targets,id)) return { state, outcome: 'unavailable' };
  if (id === 'downlink' && !archiveLinked(state)) return { state, outcome: 'unavailable' };
  if (!canReach(pose,RUIN.archive.targets[id])) return { state, outcome: 'out-of-range' };
  if (isRead(state,id)) return { state, outcome: 'claimed' };
  const next = restoreRuin(state);
  const blueprintAwarded = id === 'pressure' && !hasRuinBlueprint(next);
  if (id === 'downlink') next.discoveries = ['downlink'];
  else next.evidence = required.filter(entry => entry === id || next.evidence.includes(entry));
  if (id === 'pressure') next.blueprints = [RUIN.blueprintId];
  const archiveRevealed = !archiveLinked(state) && archiveLinked(next);
  if (commit(next) !== true) return { state, outcome: 'save-failed' };
  return { state: next, outcome: 'awarded', blueprintAwarded, archiveRevealed, id };
}

export function claimRuin(state, pose, commit) {
  return performRuinAction(state,pose,'pressure',commit);
}
