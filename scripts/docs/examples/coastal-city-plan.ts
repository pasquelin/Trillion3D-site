import { HALF_PI, TAU } from '#engine/packages/math/src/constants.ts'
import { lerp } from '#engine/packages/math/src/scalar/reals.ts'
import { length3 } from '#engine/packages/math/src/vector/vector.ts'
import type {
  Block,
  BlockUse,
  Building,
  CityPlan,
  District,
  Furniture,
  FurnitureKind,
  GroundGrid,
  Intersection,
  Landmark,
  Lane,
  Point2,
  Point3,
  Spawn,
  View,
} from '../../../site/examples/chase/cityPlan.ts'
import {
  CITY_SEED,
  cm,
  DECK,
  districtAt,
  fine,
  grounds,
  HALF,
  headingYaw,
  KERB,
  LANE,
  lowestCorner,
  outlineOf,
  PARK,
  PLATEAU,
  profileTop,
  quantised,
  quayOf,
  regions,
  SIDES,
  SIDEWALK,
  STEP,
  type Rect,
  type Region,
  type Side,
} from './coastal-city-ground.ts'
import { at3, pointOn, streets, type Placed, type RoadShape } from './coastal-city-roads.ts'
import { randomStream } from './random.ts'
import { farHeight, farScenery, farTiles, stitchedHeight } from './coastal-city-hinterland.ts'

/**
 * `coastal-city`'s layout, worked out from `CITY_SEED` so it is the same on every run: an invented
 * port city of some 2 × 2 km — a mainland on a grid of streets (a lane each way) and avenues (two),
 * blocks of 90 to 140 m between them: a dense downtown of towers by the water, low residential
 * blocks, hills to the north-west whose steep streets cross summits at their intersections, a
 * park, a promenade along the sea; and a bridge of half a kilometre over the bay to a peninsula of
 * a few blocks. Its ground (`coastal-city-ground.ts`) and its streets (`coastal-city-roads.ts`)
 * are worked out beside it. Nothing is written here: `cityLayout()` returns the plan the page loads
 * (`site/examples/chase/cityPlan.ts`) and the shapes the scene's writer
 * (`coastal-city-meshes.ts`) draws.
 */

/** What a block's side meets: a road (a kerb), the sea (a quay), the map's edge (a wall), or
 *  another block of the same strip (nothing). */
export type Face = 'road' | 'sea' | 'edge' | 'land'

/** A raised block as the writer draws it: its kerb's rectangle, what stands behind its sidewalk
 *  (`plot`), and what each side meets. */
export interface BlockShape {
  id: string
  district: District
  use: BlockUse
  rect: Rect
  plot?: Rect
  faces: Readonly<Record<Side, Face>>
  /** Gaps in its quay's railing, from and to along the quay: where a pier leaves it. */
  openings?: [number, number][]
}

/** What a block of flats wears beyond the district's own features (`coastal-city-buildings.ts`):
 *  a cornice, lettered fascias over its shops (a rank among the sign atlas's letterings), striped
 *  awnings (a stripe's rank), a fire escape down its front, a billboard on its roof (a lettering's
 *  rank), a timber water tank. All of it stands overhead: its footprint is its walls'. */
export interface Dress {
  cornice?: boolean
  fascia?: number
  awning?: number
  fireEscape?: boolean
  billboard?: number
  waterTank?: boolean
}

/** A building module: a block of flats of `floors` over a shop floor, `width` by `depth` (the
 *  long district's `block`, its `facade` the rank of its walls' material), in its `dress`; or a
 *  tower `width` square of `floors` (its `tower`); and the districts it is built in. */
export interface Module {
  name: string
  kind: 'block' | 'tower'
  width: number
  depth: number
  floors: number
  facade: number
  features: {
    arcade?: boolean
    loggias?: boolean
    glossy?: boolean
    fins?: boolean
    antenna?: boolean
  }
  dress: Dress
  districts: readonly District[]
}

const flats = (
  name: string,
  [width, depth, floors, facade]: readonly number[],
  districts: readonly District[],
  dress: Dress = {},
  features: Module['features'] = {},
): Module => ({ name, kind: 'block', width, depth, floors, facade, features, dress, districts })
const tower = (name: string, width: number, floors: number, features: Module['features'] = {}) =>
  ({
    name,
    kind: 'tower',
    width,
    depth: width,
    floors,
    facade: 0,
    features,
    dress: {},
    districts: [],
  }) as Module

/** The buildings, each a model placed many times; the facades are the district's ranks — red
 *  brick, cream render, grey concrete, ochre render, slate blue. */
export const MODULES: readonly Module[] = [
  flats('flats-brick', [24, 16, 4, 0], ['residential', 'peninsula'], {
    cornice: true,
    fireEscape: true,
    waterTank: true,
  }),
  flats('flats-brick-tall', [22, 16, 6, 0], ['residential'], {
    cornice: true,
    fireEscape: true,
    fascia: 0,
  }),
  flats('flats-brick-low', [18, 14, 3, 0], ['residential'], { cornice: true, awning: 2 }),
  flats('flats-cream', [20, 14, 3, 1], ['residential'], { awning: 0, fascia: 3 }),
  flats('flats-ochre', [30, 18, 5, 3], ['residential'], { cornice: true, fascia: 1, awning: 1 }),
  flats('flats-slate', [16, 14, 4, 4], ['residential', 'hills'], { fireEscape: true }),
  flats('flats-grey', [26, 16, 3, 2], ['residential'], { awning: 2, fascia: 2, waterTank: true }),
  flats('house-cream', [12, 13, 3, 1], ['hills'], { cornice: true }),
  flats('house-slate', [10, 12, 3, 4], ['hills'], { awning: 0 }),
  flats('house-ochre', [14, 13, 2, 3], ['hills'], { awning: 1 }),
  flats('house-brick', [11, 12, 3, 0], ['hills'], { cornice: true, fireEscape: true }),
  flats('office-grey', [32, 22, 9, 2], ['downtown'], { cornice: true, fascia: 3, billboard: 0 }),
  flats('office-slate', [26, 20, 8, 4], ['downtown'], { cornice: true, waterTank: true }),
  flats(
    'office-brick',
    [34, 20, 7, 0],
    ['downtown'],
    { cornice: true, fascia: 1 },
    { arcade: true },
  ),
  flats('office-ochre', [28, 20, 10, 3], ['downtown'], {
    cornice: true,
    billboard: 2,
    fireEscape: true,
  }),
  flats(
    'hotel-cream',
    [28, 18, 6, 1],
    ['seafront'],
    { cornice: true, fascia: 0 },
    {
      arcade: true,
      loggias: true,
    },
  ),
  flats('hotel-ochre', [22, 16, 5, 3], ['seafront'], { awning: 0 }, { loggias: true }),
  flats(
    'hotel-slate',
    [26, 16, 7, 4],
    ['seafront'],
    { cornice: true, billboard: 1 },
    {
      loggias: true,
    },
  ),
  flats('warehouse-grey', [40, 24, 2, 2], ['peninsula'], {}, { glossy: true }),
  flats('warehouse-slate', [32, 20, 2, 4], ['peninsula'], { fascia: 2 }, { glossy: true }),
  flats('warehouse-brick', [36, 22, 3, 0], ['peninsula'], { cornice: true, fascia: 3 }),
  tower('tower-tall', 30, 32),
  tower('tower-finned', 36, 24, { fins: true }),
  tower('tower-mast', 26, 40, { antenna: true }),
  tower('tower-broad', 40, 18),
]

/** The landmarks the scene cooks once, `[model, width, depth, height]`: the crown tower, the
 *  lookout, the fountain, the island's lighthouse, the pleasure pier — 150 m of deck and its
 *  pavilion —, a harbour pier of the island's, and the island's boat. */
const LANDMARKS = {
  crown: ['crown-tower', 41, 41, 220],
  lookout: ['lookout', 13, 13, 51],
  fountain: ['fountain', 12, 12, 4],
  lighthouse: ['lighthouse', 9, 9, 31],
  pier: ['pleasure-pier', 18, 163, 13],
  harbour: ['pier', 4, 61, 2],
  boat: ['boat', 3.4, 9, 6],
} as const
/** The pleasure pier's length. */
export const PIER = 150

/** The storeys of the long district's buildings (`district.ts`): a block's shop floor and each
 *  floor over it, a tower's floor; and a block's walls' top over its foot. */
export const SHOP = 4.2,
  FLOOR = 3.2,
  STOREY = 3.6
export const wallsOf = ({ floors }: Module) => SHOP + floors * FLOOR

/** A module's footprint, `width` by `depth`, every ledge, frame and louvre inside it, and the
 *  height of its walls' top over its foot. */
function footprintOf(module: Module) {
  const { kind, width, depth, floors, features } = module
  if (kind === 'tower') {
    const side = width + (features.fins ? 1.6 : 0.6)
    return { width: side, depth: side, height: floors * STOREY + 4 }
  }
  return {
    width: width + 0.4,
    depth: depth + (features.glossy ? 1.4 : 0.4),
    height: wallsOf(module) + 1,
  }
}

/** How deep a district's row of buildings stands behind its sidewalk at most. */
const ROW_DEPTH: Record<District, number> = {
  downtown: 24,
  residential: 20,
  hills: 16,
  park: 0,
  seafront: 22,
  peninsula: 26,
}

/** The long district's trees the scene cooks, `tree-0` to `tree-2` — the island's `oak` and
 *  `pine` beside them —; and the trees each ground grows. */
export const DISTRICT_TREES = 3
const GROVES: Record<'park' | 'promenade' | 'hills' | 'verge', readonly string[]> = {
  park: ['oak', 'oak', 'tree-0', 'tree-1'],
  promenade: ['tree-0', 'tree-2'],
  hills: ['pine', 'pine', 'oak'],
  verge: ['oak', 'tree-1', 'pine'],
}

/** The blocks of `region`: one between each four roads, the park's four cells as one, and the
 *  strips past its last roads, cut where its road lines would cross them — a promenade on its quay
 *  to the sea, a verge of trees on the mainland's edge, warehouses on the peninsula's —, the
 *  bridge's approach cutting its way through at `bridgeRow` where it leaves (`bridgeSide`). */
function blocksOf(region: Region, bridgeRow: number, bridgeSide: Side): BlockShape[] {
  const { columns: c, rows: r } = region,
    [nc, nr] = [c.length, r.length],
    out: BlockShape[] = []
  const halfColumn = (i: number) => (region.avenueColumns.includes(i) ? 2 : 1) * LANE,
    halfRow = (j: number) => (region.avenueRows.includes(j) ? 2 : 1) * LANE
  const add = (id: string, rect: Rect, faces: Record<Side, Face>, use: BlockUse) => {
    const [x0, z0, x1, z1] = rect
    const district = districtAt(region, (x0 + x1) / 2, (z0 + z1) / 2)
    out.push({ id: `${region.key}${id}`, district, use, rect, faces })
  }
  const park = (i: number, j: number) =>
    region.name === 'mainland' &&
    i >= PARK.columns[0] &&
    i < PARK.columns[1] &&
    j >= PARK.rows[0] &&
    j < PARK.rows[1]
  const roadsRound: Record<Side, Face> = {
    north: 'road',
    south: 'road',
    west: 'road',
    east: 'road',
  }
  for (let i = 0; i + 1 < nc; i++)
    for (let j = 0; j + 1 < nr; j++) {
      if (park(i, j) && (i !== PARK.columns[0] || j !== PARK.rows[0])) continue
      const [i1, j1] = park(i, j) ? [PARK.columns[1], PARK.rows[1]] : [i + 1, j + 1]
      const rect: Rect = [
        c[i] + halfColumn(i),
        r[j] + halfRow(j),
        c[i1] - halfColumn(i1),
        r[j1] - halfRow(j1),
      ]
      add(`${i}.${j}`, rect, roadsRound, park(i, j) ? 'park' : 'buildings')
    }
  const [qx0, qz0, qx1, qz1] = quayOf(region),
    [north, south] = [r[0] - halfRow(0), r[nr - 1] + halfRow(nr - 1)],
    [west, east] = [c[0] - halfColumn(0), c[nc - 1] + halfColumn(nc - 1)]
  const outer = (side: Side): Face => (region.coast[side] ? 'sea' : 'edge'),
    useOf = (side: Side): BlockUse =>
      region.coast[side] ? 'promenade' : region.name === 'mainland' ? 'verge' : 'buildings'
  const cuts = (at: readonly number[], first: number, last: number) => [
    first,
    ...at.slice(1, -1),
    last,
  ]
  for (const side of ['north', 'south'] as const) {
    const xs = cuts(c, qx0, qx1),
      [za, zb] = side === 'north' ? [qz0, north] : [south, qz1]
    xs.slice(1).forEach((xb, k) =>
      add(
        `${side}${k}`,
        [xs[k], za, xb, zb],
        {
          north: side === 'north' ? outer('north') : 'road',
          south: side === 'south' ? outer('south') : 'road',
          west: k === 0 ? outer('west') : 'land',
          east: k === xs.length - 2 ? outer('east') : 'land',
        },
        useOf(side),
      ),
    )
  }
  for (const side of ['west', 'east'] as const) {
    const zs = cuts(r, north, south),
      [xa, xb] = side === 'west' ? [qx0, west] : [east, qx1],
      bridged = (z: number) => side === bridgeSide && Math.abs(z - bridgeRow) < 1
    zs.slice(1).forEach((zb, k) => {
      const [cutA, cutB] = [bridged(zs[k]), bridged(zb)]
      add(
        `${side}${k}`,
        [xa, zs[k] + (cutA ? DECK : 0), xb, zb - (cutB ? DECK : 0)],
        {
          north: cutA ? 'road' : 'land',
          south: cutB ? 'road' : 'land',
          west: side === 'west' ? outer('west') : 'road',
          east: side === 'east' ? outer('east') : 'road',
        },
        useOf(side),
      )
    })
  }
  // Behind the sidewalk of a block of buildings, its plot: a sidewalk's width in from a road, a
  // wall's room in from the map's edge, two metres from the next block of its strip.
  for (const block of out)
    if (block.use === 'buildings') {
      const inset = (side: Side) =>
        ({ road: SIDEWALK, edge: 3, land: 2, sea: SIDEWALK })[block.faces[side]]
      const [x0, z0, x1, z1] = block.rect
      block.plot = [
        x0 + inset('west'),
        z0 + inset('north'),
        x1 - inset('east'),
        z1 - inset('south'),
      ]
    }
  return out
}

/** Fills each block's plot of `blocks`: a row of buildings along each side on a road, its fronts to
 *  it — those along x the plot's length, those along z between them —, drawn from its district's
 *  modules until none fits; downtown, a tower in the yard the rows leave. */
function buildingsOf(
  blocks: readonly BlockShape[],
  slabTop: (x: number, z: number) => number,
  seed: number,
  crown: string,
) {
  const random = randomStream(seed),
    footprints = new Map(MODULES.map((module) => [module.name, footprintOf(module)])),
    sized = (module: Module) => footprints.get(module.name)!
  const place = (module: Module, [cx, cz]: Point2, yaw: number): Building => {
    const { width, depth, height } = sized(module),
      across = Math.abs(Math.sin(yaw)) > 0.5,
      [hx, hz] = across ? [depth / 2, width / 2] : [width / 2, depth / 2]
    return {
      model: module.name,
      at: [cm(cx), cm(cz)],
      width,
      depth,
      yaw: fine(yaw),
      base: cm(footOf(slabTop, [cx, cz], hx, hz)),
      height: cm(height),
    }
  }
  const built = new Map<string, Building[]>()
  for (const block of blocks) {
    const list: Building[] = []
    built.set(block.id, list)
    if (!block.plot) continue
    const [px0, pz0, px1, pz1] = block.plot,
      deep = ROW_DEPTH[block.district],
      choices = MODULES.filter((module) => module.districts.includes(block.district)),
      onRoad = (side: Side) => block.faces[side] === 'road'
    for (const side of SIDES.filter(onRoad)) {
      const alongX = side === 'north' || side === 'south',
        facing = alongX ? onRoad('north') && onRoad('south') : onRoad('west') && onRoad('east'),
        room = Math.min(deep, (alongX ? pz1 - pz0 : px1 - px0) / (facing ? 2 : 1) - 1),
        [a, b] = alongX
          ? [px0, px1]
          : [pz0 + (onRoad('north') ? deep : 0), pz1 - (onRoad('south') ? deep : 0)],
        yaw = { north: Math.PI, south: 0, west: -HALF_PI, east: HALF_PI }[side]
      for (let cursor = a + random.uniform(0, 2); ;) {
        const fits = choices.filter(
          (module) => sized(module).width <= b - cursor && sized(module).depth <= room,
        )
        if (!fits.length) break
        const module = fits[random.integer(fits.length)],
          { width, depth } = sized(module),
          [middle, inward] = [cursor + width / 2, depth / 2 + 0.3]
        const at: Record<Side, Point2> = {
          north: [middle, pz0 + inward],
          south: [middle, pz1 - inward],
          west: [px0 + inward, middle],
          east: [px1 - inward, middle],
        }
        list.push(place(module, at[side], yaw))
        cursor += width + random.uniform(1, 4)
      }
    }
    if (block.district === 'downtown' && block.id !== crown) {
      const yard = Math.min(px1 - px0, pz1 - pz0) - 2 * deep - 6,
        towers = MODULES.filter((module) => module.kind === 'tower' && sized(module).width <= yard)
      if (towers.length)
        list.push(
          place(towers[random.integer(towers.length)], [(px0 + px1) / 2, (pz0 + pz1) / 2], 0),
        )
    }
  }
  return built
}

/** The foot of a footprint `2 hx` by `2 hz` centred on `centre`: its lowest corner's slab, sunk a
 *  little, so uphill the slope runs into its walls. */
const footOf = (
  slabTop: (x: number, z: number) => number,
  centre: Point2,
  hx: number,
  hz: number,
) => lowestCorner(slabTop, centre, hx, hz) - 0.25

/** The trees and benches: clumps on the lawns of a park, clear of its ring and of its two paths
 *  across, benches facing each path; a row of trees along each promenade, benches facing the sea;
 *  two rows along each verge, pines on the hills. */
function treesOf(
  blocks: readonly BlockShape[],
  slabTop: (x: number, z: number) => number,
  seed: number,
) {
  const random = randomStream(seed),
    trees: Placed[] = [],
    benches: Placed[] = []
  const plant = (grove: keyof typeof GROVES, x: number, z: number) =>
    trees.push({
      model: GROVES[grove][random.integer(GROVES[grove].length)],
      at: [x, slabTop(x, z), z],
      yaw: random.uniform(0, TAU),
      scale: random.uniform(0.85, 1.2),
    })
  const seat = (x: number, z: number, [fx, fz]: Point2) =>
    benches.push({ model: 'bench', at: [x, slabTop(x, z), z], yaw: headingYaw(fx, fz) })
  for (const { use, rect, faces, district } of blocks) {
    const [x0, z0, x1, z1] = rect
    if (use === 'park') {
      const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2]
      for (let x = x0 + SIDEWALK + 6; x < x1 - SIDEWALK - 4; x += 13)
        for (let z = z0 + SIDEWALK + 6; z < z1 - SIDEWALK - 4; z += 13) {
          const [tx, tz] = [x + random.uniform(-3, 3), z + random.uniform(-3, 3)]
          if (Math.abs(tx - mx) > 10 && Math.abs(tz - mz) > 10 && random.next() < 0.8)
            plant(district === 'hills' ? 'hills' : 'park', tx, tz)
        }
      for (const side of [-1, 1]) {
        for (let x = x0 + SIDEWALK + 12; x < x1 - SIDEWALK - 8; x += 16)
          if (Math.abs(x - mx) > 12) seat(x, mz + side * 3.6, [0, -side])
        for (let z = z0 + SIDEWALK + 12; z < z1 - SIDEWALK - 8; z += 16)
          if (Math.abs(z - mz) > 12) seat(mx + side * 3.6, z, [-side, 0])
      }
    }
    if (use !== 'promenade' && use !== 'verge') continue
    // Along the strip's long side on its road, `rows` metres in from the kerb.
    const alongX = x1 - x0 >= z1 - z0,
      long = (alongX ? (['north', 'south'] as const) : (['west', 'east'] as const)).find(
        (side) => faces[side] === 'road',
      )
    if (!long) continue
    const rows = use === 'verge' ? [8, 20] : [6],
      [a, b] = alongX ? [x0, x1] : [z0, z1],
      grove = use === 'promenade' ? 'promenade' : district === 'hills' ? 'hills' : 'verge'
    for (const inset of rows) {
      const line = { north: z0 + inset, south: z1 - inset, west: x0 + inset, east: x1 - inset }[
        long
      ]
      for (let t = a + 8 + inset / 4; t < b - 6; t += use === 'verge' ? 11 : 16)
        plant(grove, alongX ? t : line, alongX ? line : t)
    }
    // On a promenade, benches four metres in from the quay, facing the sea.
    const sea = SIDES.find((side) => faces[side] === 'sea')
    if (use !== 'promenade' || !sea) continue
    const kerb = kerbOf(rect, sea)
    for (let t = 15; t < kerb.length - 10; t += 30) seat(...kerb.at(t, 4), kerb.out)
  }
  return { trees, benches }
}

/** The kerb of side `side` of `rect`: its length, the way out to the road, and the point `along`
 *  it from its first end, `inward` from it. */
function kerbOf([x0, z0, x1, z1]: Rect, side: Side) {
  const kerbs: Record<Side, { a: Point2; b: Point2; out: Point2 }> = {
    north: { a: [x0, z0], b: [x1, z0], out: [0, -1] },
    south: { a: [x0, z1], b: [x1, z1], out: [0, 1] },
    west: { a: [x0, z0], b: [x0, z1], out: [-1, 0] },
    east: { a: [x1, z0], b: [x1, z1], out: [1, 0] },
  }
  const { a, b, out } = kerbs[side],
    length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
  const at = (along: number, inward: number): Point2 => [
    lerp(a[0], b[0], along / length) - out[0] * inward,
    lerp(a[1], b[1], along / length) - out[1] * inward,
  ]
  return { length, out, at }
}

/** The street furniture the page makes: lamps along every kerb but a verge's, a hydrant at two
 *  corners of each block of buildings, bins at the corners downtown and by the sea and along the
 *  promenades, road works on eight avenues — cones closing the outer lane, a barrier at each end
 *  —, cardboard boxes by the doors of a few offices and warehouses, lamps along the bridge. */
function furnitureOf(
  blocks: readonly BlockShape[],
  built: ReadonlyMap<string, Building[]>,
  roads: readonly RoadShape[],
  bridge: RoadShape,
  slabTop: (x: number, z: number) => number,
  seed: number,
) {
  const random = randomStream(seed),
    furniture: Furniture[] = []
  const put = (kind: FurnitureKind, [x, y, z]: Point3, yaw: number) =>
    furniture.push({ kind, at: at3([x, y, z]), yaw: fine(yaw) })
  for (const block of blocks) {
    if (block.use === 'verge') continue
    for (const side of SIDES.filter((one) => block.faces[one] === 'road')) {
      const { length, out, at } = kerbOf(block.rect, side)
      const atKerb = (kind: FurnitureKind, along: number, inward: number) => {
        const [x, z] = at(along, inward)
        put(kind, [x, slabTop(x, z), z], headingYaw(out[0], out[1]))
      }
      // Lamps some forty metres apart, none within fourteen of a corner.
      const lamps = Math.max(1, Math.floor((length - 28) / 40) + 1)
      for (let k = 0; k < lamps; k++) atKerb('lamp', 14 + ((length - 28) * (k + 0.5)) / lamps, 0.7)
      if (block.use === 'promenade')
        for (let t = 25; t < length - 25; t += 45) atKerb('bin', t, 2.5)
      if (block.use !== 'buildings') continue
      if (side === 'north') atKerb('hydrant', 2.5, 0.6)
      if (side === 'south') atKerb('hydrant', length - 2.5, 0.6)
      if (block.district === 'downtown' || block.district === 'seafront')
        for (const t of [4, length - 4]) atKerb('bin', t, 0.9)
    }
  }
  const works = roads.filter((road) => road.avenue && !road.bridge && road.length >= 100)
  for (let k = 0; k < 8; k++) {
    const road = works.splice(random.integer(works.length), 1)[0],
      [s0, s1] = [road.ends[0].core + 26, road.ends[0].core + 50]
    for (let s = s0; s <= s1 + 1e-6; s += 3) put('cone', pointOn(road, s, LANE), 0)
    for (const s of [s0 - 2, s1 + 2])
      put('barrier', pointOn(road, s, 1.5 * LANE), headingYaw(-road.axis[0], -road.axis[1]))
  }
  const fronts = blocks.filter(
    (block) => block.district === 'downtown' || block.district === 'peninsula',
  )
  for (let k = 0; k < 30; k++) {
    const rows = built
      .get(fronts[random.integer(fronts.length)].id)!
      .filter(({ depth }) => depth < 30)
    if (!rows.length) continue
    const { at, yaw, depth } = rows[random.integer(rows.length)],
      [fx, fz] = [Math.sin(yaw), Math.cos(yaw)],
      reach = depth / 2 + 1
    for (const along of [-0.7, 0, 0.7]) {
      const [x, z] = [at[0] + fx * reach + fz * along, at[1] + fz * reach - fx * along]
      put('box', [x, slabTop(x, z), z], random.uniform(0, TAU))
    }
  }
  for (let s = PLATEAU + 30; s < bridge.length - PLATEAU - 20; s += 40)
    for (const side of [-1, 1]) {
      // On the parapet, its arm over the deck.
      const [x, y, z] = pointOn(bridge, s, side * (DECK - 0.25))
      put('lamp', [x, y + 0.9, z], headingYaw(0, -side))
    }
  return furniture
}

/** The ground on the plan's grid: the street level at every sample, as `GroundGrid` stores it. */
function groundGrid(street: (x: number, z: number) => number): GroundGrid {
  const samples = (2 * HALF) / STEP + 1,
    bytes = new DataView(new ArrayBuffer(samples * samples * 2))
  for (let j = 0; j < samples; j++)
    for (let i = 0; i < samples; i++) {
      const height = quantised(street(-HALF + i * STEP, -HALF + j * STEP))
      bytes.setInt16((j * samples + i) * 2, Math.round(height * 256), true)
    }
  const heights = Buffer.from(bytes.buffer).toString('base64')
  return {
    origin: [-HALF, -HALF],
    step: STEP,
    columns: samples,
    rows: samples,
    scale: 1 / 256,
    offset: 0,
    heights,
  }
}

/** Everything `cityLayout` works out: the plan, and what the writer draws besides. */
export type CityLayout = ReturnType<typeof cityLayout>
/** The streets as `streets` works them out. */
type Streets = ReturnType<typeof streets>

/** The downtown block whose yard holds the crown tower. */
const CROWN_BLOCK = 'm8.9'

/** The middle of a block. */
const centreOf = ({ rect: [x0, z0, x1, z1] }: BlockShape): Point2 => [(x0 + x1) / 2, (z0 + z1) / 2]

/** The hills' summit: the block of the hills standing highest, made a park round the lookout. */
function summitOf(blocks: readonly BlockShape[], slabTop: (x: number, z: number) => number) {
  const summit = blocks
    .filter(({ district, use }) => district === 'hills' && use === 'buildings')
    .reduce((top, one) => (slabTop(...centreOf(one)) > slabTop(...centreOf(top)) ? one : top))
  summit.use = 'park'
  summit.plot = undefined
  return summit
}

/** Raises landmark `kind`, named `name`, at `(x, z)`, its footprint's centre `reach` metres along
 *  its own +z from there (a pier's, from its root); its foot at `y`, else on the ground under its
 *  footprint. */
type Raise = (
  name: string,
  kind: keyof typeof LANDMARKS,
  at: Point2,
  yaw: number,
  y?: number,
  reach?: number,
) => Landmark

/** The pleasure pier, leaving the promenade's quay south into the sea, its deck at the quay's level
 *  and lamps along it (into `furniture`); the fishing harbour's three piers, leaving the
 *  peninsula's north quay low over the water, two boats moored at each. The quay's railing opens
 *  where each leaves. */
function piersOf(
  raise: Raise,
  blocks: readonly BlockShape[],
  slabTop: (x: number, z: number) => number,
  furniture: Furniture[],
) {
  const pier: Point2 = [-300, 536],
    deck = slabTop(...pier)
  raise('pleasure pier', 'pier', pier, 0, deck, LANDMARKS.pier[2] / 2)
  const harbour = [830, 880, 930],
    shuffle = randomStream(CITY_SEED + 4)
  harbour.forEach((x, k) => {
    raise(`harbour pier ${k + 1}`, 'harbour', [x, -520], Math.PI, 0, 30)
    raise(`boat ${2 * k + 1}`, 'boat', [x - 7, -545], Math.PI + shuffle.uniform(-0.2, 0.2), 0)
    raise(`boat ${2 * k + 2}`, 'boat', [x + 7, -566], shuffle.uniform(-0.2, 0.2), 0)
  })
  const open = (side: Side, x: number, half: number) => {
    for (const block of blocks)
      if (block.faces[side] === 'sea' && x > block.rect[0] && x < block.rect[2])
        (block.openings ??= []).push([x - half, x + half])
  }
  open('south', pier[0], 5)
  for (const x of harbour) open('north', x, 2.5)
  for (let z = pier[1] + 12; z < pier[1] + PIER; z += 25)
    for (const side of [-1, 1])
      furniture.push({
        kind: 'lamp',
        at: at3([pier[0] + side * 4.7, deck, z]),
        yaw: fine(headingYaw(-side, 0)),
      })
  return { pier, deck }
}

/** The landmarks over `blocks`: the crown tower in its block's yard, the lookout on the `summit`,
 *  the fountain in the park, the lighthouse, the piers (`piersOf`) and the `bridge`; and the
 *  models they place. */
function landmarksOf(
  blocks: readonly BlockShape[],
  slabTop: (x: number, z: number) => number,
  summit: BlockShape,
  bridge: RoadShape,
  furniture: Furniture[],
) {
  const landmarks: Landmark[] = [],
    placed: Placed[] = []
  const raise: Raise = (name, kind, [x, z], yaw, y, reach = 0) => {
    const [model, width, depth, height] = LANDMARKS[kind],
      centre: Point2 = [x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach],
      foot = y ?? footOf(slabTop, centre, width / 2, depth / 2),
      landmark = kind !== 'harbour' && kind !== 'boat' && kind !== 'fountain'
    placed.push({ model, at: [x, foot, z], yaw, landmark })
    const raised = {
      name,
      model,
      at: at3([centre[0], foot, centre[1]]),
      yaw: fine(yaw),
      width,
      depth,
      height,
    }
    if (kind !== 'boat') landmarks.push(raised)
    return raised
  }
  const [px0, pz0, px1, pz1] = blocks.find(({ id }) => id === CROWN_BLOCK)!.plot!,
    crown: Point2 = [(px0 + px1) / 2, (pz0 + pz1) / 2]
  const crownTower = raise('crown tower', 'crown', crown, 0),
    lookout = raise('lookout', 'lookout', centreOf(summit), 0)
  const park = blocks.find(({ district, use }) => district === 'park' && use === 'park')!
  raise('fountain', 'fountain', centreOf(park), 0)
  const lighthouse = raise('lighthouse', 'lighthouse', [1000, 145], 0)
  const { pier, deck } = piersOf(raise, blocks, slabTop, furniture)
  landmarks.push({
    name: 'suspension bridge',
    model: 'bridge',
    at: at3(pointOn(bridge, bridge.length / 2, 0)),
    yaw: 0,
    width: bridge.length,
    depth: 2 * DECK + 4,
    height: BRIDGE_TOWER,
  })
  const crownTop = crownTower.at[1] + LANDMARKS.crown[3]
  return { landmarks, placed, crown, crownTop, lookout, lighthouse, pier, deck }
}

/** The highest crest of the hills. */
const summitCrestOf = ({ intersections, nodes }: Streets): Intersection | undefined =>
  intersections
    .filter(
      ({ id, at: [x, , z], crest }) => crest && districtAt(nodes.get(id)!.region, x, z) === 'hills',
    )
    .sort((a, b) => b.at[1] - a.at[1])[0]

/** The starts `network`'s lanes give: one `t` of the way along a lane, heading along it; and the
 *  lane between two intersections. */
function startsOn({ nodes, roads, lanes }: Streets) {
  const roadOf = new Map(roads.map((road) => [road.id, road]))
  const regionOf = (lane: Lane) => nodes.get(roadOf.get(lane.road)!.from)!.region
  const spawn = (name: string, lane: Lane, t = 0.5): Spawn => {
    const points = lane.polyline.length / 3,
      k = Math.min(points - 2, Math.floor(t * (points - 1))),
      f = t * (points - 1) - k
    const [ax, ay, az, bx, by, bz] = lane.polyline.slice(k * 3, k * 3 + 6),
      [x, y, z] = [lerp(ax, bx, f), lerp(ay, by, f), lerp(az, bz, f)]
    return {
      name,
      district: districtAt(regionOf(lane), x, z),
      lane: lane.id,
      at: at3([x, y, z]),
      yaw: fine(headingYaw(bx - ax, bz - az)),
    }
  }
  const laneBetween = (from: string, to: string, index = 0) =>
    lanes.find(
      (lane) =>
        lane.index === index && (lane.forward ? `${from}~${to}` : `${to}~${from}`) === lane.road,
    )!
  return { roadOf, regionOf, spawn, laneBetween }
}

/** The places to start from, each on a lane heading along it: the player downtown, a police
 *  station in three districts, eight patrols over the districts, and the named checkpoints, from
 *  the centre of their intersections — the hills' on their highest crest (`summitCrest`). */
function spawnsOf(network: Streets, summitCrest?: Intersection): CityPlan['spawns'] {
  const { nodes, lanes } = network,
    { roadOf, regionOf, spawn, laneBetween } = startsOn(network),
    random = randomStream(CITY_SEED + 3)
  const stations = [
    spawn('Central station', laneBetween('m7.8', 'm8.8')),
    spawn('Heights station', laneBetween('m2.2', 'm2.3')),
    spawn('Harbour station', laneBetween('p1.1', 'p1.2')),
  ]
  const patrols = (
    [
      'downtown',
      'downtown',
      'residential',
      'residential',
      'hills',
      'hills',
      'seafront',
      'peninsula',
    ] as const
  ).map((district, k) => {
    const choices = lanes.filter((lane) => {
      const road = roadOf.get(lane.road)!,
        [x, , z] = pointOn(road, road.length / 2, 0)
      return !road.bridge && districtAt(regionOf(lane), x, z) === district
    })
    return spawn(`patrol ${k + 1}`, choices[random.integer(choices.length)])
  })
  const checkpoints = (
    [
      ['Tower Row', 'm8.9', 'downtown'],
      ['Linden Green', 'm4.7', 'park'],
      ['High Terrace', summitCrest?.id ?? 'm1.1', 'hills'],
      ['Harbour Steps', 'm6.12', 'seafront'],
      ['Bridge Head', 'm10.7', 'seafront'],
      ['Elm Quarter', 'm2.10', 'residential'],
      ['Gull Point', 'p1.0', 'peninsula'],
      ['Old Quay', 'p0.5', 'peninsula'],
    ] as const
  ).map(([name, id, district]): Spawn => {
    const node = nodes.get(id)!,
      lane = lanes.find((one) => roadOf.get(one.road)![one.forward ? 'from' : 'to'] === id)!
    return {
      ...spawn(name, lane, 0),
      district,
      at: at3([node.at[0], node.height, node.at[1]]),
    }
  })
  const player = spawn('player', laneBetween('m7.11', 'm7.10', 1))
  return { player, stations, patrols, checkpoints }
}

/** The opening sequence's places over the landmarks `marks`: each where a camera stands and what
 *  it frames, nothing of `blocks` built across its sight. The crown tower is looked up at from the
 *  promenade's quay, from the place nearest its axis whose sight clears the blocks before it. */
function viewsOf(
  marks: ReturnType<typeof landmarksOf>,
  blocks: Block[],
  { bridge, nodes }: Streets,
  slabTop: (x: number, z: number) => number,
  summitCrest?: Intersection,
): View[] {
  const { landmarks, crown, crownTop, lookout, lighthouse, pier, deck } = marks,
    crownSight = at3([crown[0], crownTop - 30, crown[1]]),
    top = profileTop(bridge.profile)
  const quayEye = Array.from(
    { length: 61 },
    (_, k) => crown[0] + (k % 2 ? 1 : -1) * 10 * ((k + 1) >> 1),
  )
    .map((x) => at3([x, slabTop(x, 531) + 1.6, 531]))
    .find((eye) => !sightBlocked({ blocks, landmarks }, eye, crownSight))
  // The neighbour the steepest street falls to from the summit.
  const [fall] = (summitCrest ? nodes.get(summitCrest.id)!.roads : [])
    .map((road) => nodes.get(road.from === summitCrest!.id ? road.to : road.from)!)
    .sort((a, b) => a.height - b.height)
  return [
    {
      name: 'the suspension bridge from the bay, downtown behind it',
      eye: at3([bridge.origin[0] + bridge.length / 2, 14, bridge.origin[1] + 170]),
      target: at3([bridge.origin[0] + PLATEAU + 160, top + 40, bridge.origin[1]]),
    },
    ...(quayEye
      ? [{ name: 'the crown tower from the quay', eye: quayEye, target: crownSight }]
      : []),
    {
      name: 'the city from the lookout',
      eye: at3([lookout.at[0] + 6.5, lookout.at[1] + 33, lookout.at[2] + 6.5]),
      target: crownSight,
    },
    ...(summitCrest && fall
      ? [
          {
            name: 'down the steepest street from the summit',
            eye: at3([summitCrest.at[0], summitCrest.at[1] + 1.4, summitCrest.at[2]]),
            target: at3([fall.at[0], fall.height + 1, fall.at[1]]),
          },
        ]
      : []),
    {
      name: 'the skyline from the end of the pleasure pier',
      eye: at3([pier[0], deck + 1.7, pier[1] + PIER + 6]),
      target: crownSight,
    },
    {
      name: 'the lighthouse on the peninsula from the water',
      eye: at3([lighthouse.at[0] - 60, 7, lighthouse.at[2] + 70]),
      target: at3([lighthouse.at[0], lighthouse.at[1] + 26, lighthouse.at[2]]),
    },
  ]
}

/** The sea: the whole square but the two regions with their quays `mq` and `pq`, one outline round
 *  them, to the centimetre. */
const seaOutline = (mq: Rect, pq: Rect) =>
  [
    [mq[2], -HALF, mq[2], mq[3], -HALF, mq[3], -HALF, HALF, HALF, HALF],
    [HALF, pq[3], pq[0], pq[3], pq[0], pq[1], HALF, pq[1], HALF, -HALF],
  ]
    .flat()
    .map(cm)

/** Works the city out from `CITY_SEED`. */
export function cityLayout() {
  const [mainland, peninsula] = regions(),
    { ground, street, slabTop } = grounds([mainland, peninsula]),
    far = (x: number, z: number) => farHeight(ground, x, z),
    network = streets(mainland, peninsula),
    { roads, bridge } = network
  const blocks = [
    ...blocksOf(mainland, bridge.origin[1], 'east'),
    ...blocksOf(peninsula, bridge.origin[1], 'west'),
  ]
  const summit = summitOf(blocks, slabTop),
    built = buildingsOf(blocks, slabTop, CITY_SEED, CROWN_BLOCK),
    { trees, benches } = treesOf(blocks, slabTop, CITY_SEED + 1),
    furniture = furnitureOf(blocks, built, roads, bridge, slabTop, CITY_SEED + 2),
    marks = landmarksOf(blocks, slabTop, summit, bridge, furniture),
    summitCrest = summitCrestOf(network)
  const planBlocks = blocks.map((block): Block => ({
    id: block.id,
    district: block.district,
    use: block.use,
    kerb: outlineOf(block.rect),
    ...(block.plot ? { plot: outlineOf(block.plot) } : {}),
    buildings: built.get(block.id)!,
  }))
  const [mq, pq] = [quayOf(mainland), quayOf(peninsula)]
  const plan: CityPlan = {
    formatVersion: 1,
    seed: CITY_SEED,
    bounds: { min: [-HALF, -HALF], max: [HALF, HALF] },
    seaLevel: 0,
    kerb: KERB,
    water: [seaOutline(mq, pq)],
    land: [
      { name: 'mainland', outline: outlineOf(mq) },
      { name: 'peninsula', outline: outlineOf(pq) },
    ],
    ground: groundGrid(street),
    intersections: network.intersections,
    roads: network.planRoads,
    lanes: network.lanes,
    blocks: planBlocks,
    crosswalks: network.crosswalks,
    furniture,
    landmarks: marks.landmarks,
    views: viewsOf(marks, planBlocks, network, slabTop, summitCrest),
    spawns: spawnsOf(network, summitCrest),
  }
  return {
    plan,
    ground,
    slabTop,
    roads,
    bridge,
    blocks,
    placed: [...trees, ...benches, ...network.poles, ...marks.placed, ...farScenery(far)],
    far: { height: stitchedHeight(far), tiles: farTiles() },
  }
}

/** The first of `plan`'s buildings and landmarks (the bridge's deck and cables aside) standing
 *  across the sight from `eye` to `target`, a metre at a time — what stands under the target, and
 *  what the eye stands on, aside —; none when the sight is clear. */
export function sightBlocked(
  plan: Pick<CityPlan, 'blocks' | 'landmarks'>,
  eye: Point3,
  target: Point3,
) {
  const solids = [
    ...plan.blocks.flatMap(({ buildings }) =>
      buildings.map(({ model, at, width, depth, yaw, base, height }) => ({
        name: model,
        at,
        width,
        depth,
        yaw,
        base,
        height,
      })),
    ),
    ...plan.landmarks
      .filter(({ name }) => name !== 'suspension bridge')
      .map(({ name, at: [x, y, z], width, depth, yaw, height }) => ({
        name,
        at: [x, z] as Point2,
        width,
        depth,
        yaw,
        base: y,
        height,
      })),
  ]
  const under = (solid: (typeof solids)[number], x: number, z: number) => {
    const [dx, dz] = [x - solid.at[0], z - solid.at[1]],
      [c, s] = [Math.cos(solid.yaw), Math.sin(solid.yaw)]
    return (
      Math.abs(dx * c - dz * s) <= solid.width / 2 && Math.abs(dx * s + dz * c) <= solid.depth / 2
    )
  }
  const reach = length3(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]),
    steps = Math.floor(reach) + 1
  for (const solid of solids) {
    if (under(solid, target[0], target[2]) || under(solid, eye[0], eye[2])) continue
    const round = (solid.width + solid.depth) / 2
    const [lowX, highX] = [
        Math.min(eye[0], target[0]) - round,
        Math.max(eye[0], target[0]) + round,
      ],
      [lowZ, highZ] = [Math.min(eye[2], target[2]) - round, Math.max(eye[2], target[2]) + round]
    if (solid.at[0] < lowX || solid.at[0] > highX || solid.at[1] < lowZ || solid.at[1] > highZ)
      continue
    for (let k = 1; k < steps; k++) {
      const t = k / steps,
        [x, y, z] = [
          lerp(eye[0], target[0], t),
          lerp(eye[1], target[1], t),
          lerp(eye[2], target[2], t),
        ]
      if (y < solid.base + solid.height && under(solid, x, z)) return solid.name
    }
  }
  return undefined
}

/** How high a suspension bridge's tower stands over its deck. */
export const BRIDGE_TOWER = 62
