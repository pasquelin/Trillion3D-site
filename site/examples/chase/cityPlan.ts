/**
 * The plan of `coastal-city`, the chase's invented port city: what its generator
 * (`scripts/docs/examples/coastal-city-plan.ts`) writes beside the cooked scene, as
 * `site/assets/examples/coastal-city/city-plan.json`, and what the page reads — the ground to
 * sample, the lanes to drive, the signals to run, the buildings to look past, the furniture to
 * make and the places to start from. Types and pure helpers only: no page, no engine.
 *
 * Metres and radians in the scene's frame: +y up, x east, z south, the city centred on the
 * origin. A `yaw` is a turn about +y, the one that carries +z onto the heading
 * `(sin yaw, cos yaw)`; a polyline is flat `x, y, z` triples, an outline flat `x, z` pairs,
 * counter-clockwise seen from above.
 */
import { clamp, lerp } from '#engine/packages/math/src/scalar/reals.ts'

/** The plan's version: a reader refuses any other. */
export const CITY_PLAN_FORMAT = 1

/** A point on the ground, `[x, z]`, or in space, `[x, y, z]`. */
export type Point2 = readonly [number, number]
export type Point3 = readonly [number, number, number]

/** The city's districts, each present at least once. */
export const DISTRICTS = [
  'downtown',
  'residential',
  'hills',
  'park',
  'seafront',
  'peninsula',
] as const
export type District = (typeof DISTRICTS)[number]

/**
 * The street-level ground on a regular grid: sample `(i, j)` at `origin + (i, j) * step`, its
 * height `offset + value * scale` metres, `value` the `i + j * columns`-th little-endian int16 of
 * `heights` (base64). It is the cooked ground on every road and intersection, exactly between the
 * samples once read bilinearly (`groundAt`); a raised block stands `kerb` above it; on the water
 * it is the seabed. A bridge's lanes carry their own heights.
 */
export interface GroundGrid {
  origin: Point2
  step: number
  columns: number
  rows: number
  scale: number
  offset: number
  heights: string
}

/** One approach's signal head, made by the page: the pole that carries it is cooked at `pole`,
 *  the head hangs at `head` facing the approaching traffic (`yaw`). */
export interface SignalHead {
  road: string
  pole: Point3
  head: Point3
  yaw: number
}

/** One phase of a signal's cycle: the approaches (`roads`) green together, then amber, then red
 *  everywhere before the next phase. */
export interface SignalPhase {
  roads: string[]
  green: number
  amber: number
  allRed: number
}

/** A meeting of roads. `crest`: a summit along one of its roads, which falls away on both sides —
 *  a car crossing it fast leaves the ground. A signalled one has a head per approach and a cycle
 *  of phases started `offset` seconds into it at time zero; any other has stop lines alone. */
export interface Intersection {
  id: string
  at: Point3
  roads: string[]
  signalled: boolean
  crest: boolean
  heads: SignalHead[]
  phases: SignalPhase[]
  offset: number
}

/** A road from one intersection's centre to the next's: `lanes` each way, its carriageway `width`,
 *  its limit (m/s), its centreline on the ground (or the deck), its steepest grade. */
export interface Road {
  id: string
  from: string
  to: string
  lanes: number
  width: number
  speedLimit: number
  centreline: number[]
  grade: number
  avenue: boolean
  bridge: boolean
  hill: boolean
}

/** A turn through an intersection, from a lane's end to the start of the next. */
export type Turn = 'straight' | 'left' | 'right'

/** One lane of a road: `forward` from its road's `from` to its `to`, `index` 0 beside the centre
 *  line; its polyline from the intersection it leaves to its stop line, across the lane
 *  (`stopLine`, two points, absent where it meets one road alone); the lanes it may go on to. */
export interface Lane {
  id: string
  road: string
  forward: boolean
  index: number
  polyline: number[]
  stopLine?: number[]
  next: { lane: string; turn: Turn }[]
}

/** A building's oriented footprint, its front (+z) facing the street: centre, sides (`width`
 *  along its own x, `depth` along its z), `base` and `height` metres; the model it places. */
export interface Building {
  model: string
  at: Point2
  width: number
  depth: number
  yaw: number
  base: number
  height: number
}

/** What a raised block holds: buildings on plots, a park, a promenade by the water, a verge of
 *  trees at the map's edge. */
export type BlockUse = 'buildings' | 'park' | 'promenade' | 'verge'

/** A block raised `kerb` over the street: its kerb's outline — all of it pavement to a car —, the
 *  outline of what stands behind its sidewalk (`plot`, none where it is all pedestrian ground),
 *  and its buildings. */
export interface Block {
  id: string
  district: District
  use: BlockUse
  kerb: number[]
  plot?: number[]
  buildings: Building[]
}

/** A crosswalk's painted stripes across `road` at `intersection`, as one quad's corners. */
export interface Crosswalk {
  intersection: string
  road: string
  quad: number[]
}

/** The street furniture the page makes — each a body that sleeps until struck. */
export type FurnitureKind = 'lamp' | 'bin' | 'hydrant' | 'box' | 'cone' | 'barrier'

/** An item of furniture, on its foot at `at`, its front facing `yaw` (a lamp's arm, a barrier's
 *  face): towards the road at a kerb. */
export interface Furniture {
  kind: FurnitureKind
  at: Point3
  yaw: number
}

/** A landmark the scene cooks once, for the camera to frame and a line of sight to stop at: its
 *  foot, its yaw, its footprint along its own x (`width`) and z (`depth`), its height. */
export interface Landmark {
  name: string
  model: string
  at: Point3
  yaw: number
  width: number
  depth: number
  height: number
}

/** A camera's place for the opening sequence: where it stands, what it looks at. */
export interface View {
  name: string
  eye: Point3
  target: Point3
}

/** A place to start from on a lane, heading along it. */
export interface Spawn {
  name: string
  district: District
  lane: string
  at: Point3
  yaw: number
}

/** The whole plan. */
export interface CityPlan {
  formatVersion: typeof CITY_PLAN_FORMAT
  seed: number
  bounds: { min: Point2; max: Point2 }
  seaLevel: number
  kerb: number
  /** The sea's surface, the page's to draw and to float on: outlines. */
  water: number[][]
  /** The land: each region's outline at its quays and map edges. */
  land: { name: 'mainland' | 'peninsula'; outline: number[] }[]
  ground: GroundGrid
  intersections: Intersection[]
  roads: Road[]
  lanes: Lane[]
  blocks: Block[]
  crosswalks: Crosswalk[]
  furniture: Furniture[]
  landmarks: Landmark[]
  views: View[]
  spawns: { player: Spawn; stations: Spawn[]; patrols: Spawn[]; checkpoints: Spawn[] }
}

/** Seconds one turn of `phases` lasts. */
export const cycleLength = (phases: readonly SignalPhase[]) =>
  phases.reduce((sum, { green, amber, allRed }) => sum + green + amber + allRed, 0)

/** The ground's heights, metres, row after row, read once from `grid`. */
export function groundHeights(grid: GroundGrid): Float32Array {
  const bytes = Uint8Array.from(atob(grid.heights), (c) => c.charCodeAt(0)),
    values = new DataView(bytes.buffer),
    heights = new Float32Array(grid.columns * grid.rows)
  for (let k = 0; k < heights.length; k++)
    heights[k] = grid.offset + values.getInt16(k * 2, true) * grid.scale
  return heights
}

/** The ground's height at `(x, z)`, read bilinearly from `heights` (`groundHeights`), the grid's
 *  edge held beyond it. */
export function groundAt(grid: GroundGrid, heights: Float32Array, x: number, z: number): number {
  const u = clamp((x - grid.origin[0]) / grid.step, 0, grid.columns - 1),
    v = clamp((z - grid.origin[1]) / grid.step, 0, grid.rows - 1)
  const i = Math.min(grid.columns - 2, Math.floor(u)),
    j = Math.min(grid.rows - 2, Math.floor(v))
  const at = (di: number, dj: number) => heights[(j + dj) * grid.columns + i + di]
  return lerp(lerp(at(0, 0), at(1, 0), u - i), lerp(at(0, 1), at(1, 1), u - i), v - j)
}

/** Whether `(x, z)` lies inside the outline `outline` (flat `x, z` pairs; even–odd rule). */
export function insideOutline(outline: readonly number[], x: number, z: number): boolean {
  let inside = false
  for (let k = 0, last = outline.length - 2; k < outline.length; last = k, k += 2) {
    const [ax, az, bx, bz] = [outline[last], outline[last + 1], outline[k], outline[k + 1]]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
  }
  return inside
}
