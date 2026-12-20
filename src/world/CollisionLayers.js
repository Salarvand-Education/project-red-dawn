// CPU-only hulls stay out of Three's render traversal without hiding their
// visible children. Only raycasters that explicitly need hulls use this layer.
export const COLLISION_HULL_LAYER = 1;
