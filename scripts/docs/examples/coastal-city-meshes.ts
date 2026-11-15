import { resolve } from 'node:path'
import { lerp } from '#engine/packages/math/src/scalar/reals.ts'
import type { Point3 } from '../../../site/examples/chase/cityPlan.ts'
import { cable, cuboid, materials, rod, tree } from './district.ts'
import { writeDistrictTextures, writeTextures } from './district-textures.ts'
import { SceneGltf } from './gltf-scene.ts'
import {
  barn,
  boat,
  church,
  cottage,
  farmhouse,
  ISLAND_TREES,
  lighthouse,
  pier,
  townhouse,
  writeModel,
} from './island-world.ts'
import { icosphere } from './solids.ts'
import { lathe, merge, moved, pairs, solid, type Mesh } from './mesh.ts'
import { randomStream, type Vec3 } from './random.ts'
import { fillRect, raster, valueNoise } from './raster.ts'
import { heightGrid } from './terrain.ts'
import {
  CITY_SEED,
  DECK,
  HALF,
  LANE,
  PLATEAU,
  profileTop,
  SEABED,
  SIDES,
  SIDEWALK,
  STEP,
  stations,
  type Side,
} from './coastal-city-ground.ts'
import {
  bench,
  bridgeTower,
  crownTower,
  fountain,
  lookout,
  moduleParts,
  pleasurePier,
  type Look,
  type Parts,
} from './coastal-city-buildings.ts'
import {
  BRIDGE_TOWER,
  DISTRICT_TREES,
  MODULES,
  PIER,
  type BlockShape,
  type CityLayout,
} from './coastal-city-plan.ts'
import {
  CROSSWALK,
  POLE_ARMS,
  POLE_HEIGHT,
  pointOn,
  STOP_LINE,
  stopOf,
  widthOf,
  type RoadShape,
} from './coastal-city-roads.ts'

/**
 * The models of `coastal-city` (`coastal-city.ts`), each one glTF under `models/`: the ground, one
 * height field a 128 m tile; the streets — every block's raised slab with its kerbs, sidewalks,
 * quays, railings and walls, every road's paint —; the suspension bridge; the buildings, the long
 * district's blocks in their dress and its towers (`coastal-city-buildings.ts`); the landmarks;
 * the district's trees and the island's oak and pine; benches; two signal poles; the island's
 * lighthouse, harbour pier and boat, and its houses for the far field's villages and farms
 * (`island-world.ts`); and the far field round the city, a height field a tile
 * (`coastal-city-hinterland.ts`). The materials are named once (`palette`)
 * and written into a model only when a part of it uses one; the images — the asphalt, the paving,
 * the grass, the seabed, the hillside, and the district's signs, railing and ribs — are drawn here and in
 * `district-textures.ts`, under `models/textures/`.
 */

type MaterialCall = Parameters<SceneGltf['material']>

/** Materials named once and numbered (`book`), each written into a glTF the first time one of its
 *  parts uses it (`on`). */
function palette() {
  const calls: MaterialCall[] = []
  const book = { material: (...call: MaterialCall) => calls.push(call) - 1 }
  const on = (gltf: SceneGltf) => {
    const made = new Map<number, number>()
    return (parts: Parts) =>
      parts.map(([mesh, k]): [Mesh, number] => {
        if (!made.has(k)) made.set(k, gltf.material(...calls[k]))
        return [mesh, made.get(k)!]
      })
  }
  return { book, on }
}

/** A tiling image `size` pixels a side: `base` lit up and down by `contrast` with value noise of
 *  `cells` cells. */
function grain(
  size: number,
  cells: number,
  base: readonly number[],
  contrast: number,
  seed: number,
) {
  const image = raster(size, base),
    noise = valueNoise(size, cells, 4, randomStream(seed))
  for (let p = 0; p < size * size; p++)
    for (let k = 0; k < 3; k++) image.data[p * 3 + k] = base[k] * (1 + contrast * (noise[p] - 0.5))
  return image
}

/** Writes the city's images under `models/textures/`; returns their paths from `models/`. */
function writeCityTextures(models: string) {
  const paving = grain(256, 12, [150, 146, 138], 0.25, 3)
  // Slabs of a metre and a half, four to the image's three metres, their joints darker.
  for (const at of [0, 127, 128, 255]) {
    fillRect(paving, [at, 0, at, 255], [96, 94, 90])
    fillRect(paving, [0, at, 255, at], [96, 94, 90])
  }
  return writeTextures(models, {
    asphalt: grain(256, 24, [62, 62, 66], 0.45, 1),
    paving,
    grass: grain(256, 10, [62, 92, 40], 0.5, 5),
    seabed: grain(128, 8, [120, 108, 84], 0.4, 7),
    hillside: grain(256, 6, [66, 84, 46], 0.7, 9),
  })
}

/** The city's own materials, named in `book`. */
function cityMaterials(book: ReturnType<typeof palette>['book'], textures: Record<string, string>) {
  const m = book.material
  return {
    asphalt: m('asphalt', [0.5, 0.5, 0.5], { roughness: 0.9, texture: textures.asphalt }),
    seabed: m('seabed', [0.6, 0.6, 0.6], { roughness: 0.95, texture: textures.seabed }),
    paving: m('paving', [0.95, 0.95, 0.95], { roughness: 0.85, texture: textures.paving }),
    plaza: m('plaza paving', [0.7, 0.68, 0.66], { roughness: 0.85, texture: textures.paving }),
    grass: m('lawn', [0.9, 0.9, 0.9], { roughness: 0.95, texture: textures.grass }),
    hillside: m('hillside', [0.9, 0.9, 0.9], { roughness: 0.95, texture: textures.hillside }),
    kerb: m('kerb stone', [0.62, 0.6, 0.57], { roughness: 0.75 }),
    quay: m('quay stone', [0.42, 0.4, 0.37], { roughness: 0.85 }),
    concrete: m('concrete', [0.5, 0.5, 0.48], { roughness: 0.9 }),
    white: m('white road paint', [0.85, 0.85, 0.82], { roughness: 0.6 }),
    yellow: m('yellow road paint', [0.85, 0.62, 0.08], { roughness: 0.6 }),
    awnings: [
      m('red awning', [0.5, 0.06, 0.05], { roughness: 0.9 }),
      m('green awning', [0.06, 0.28, 0.12], { roughness: 0.9 }),
      m('navy awning', [0.05, 0.08, 0.25], { roughness: 0.9 }),
    ],
    timber: m('weathered timber', [0.3, 0.22, 0.15], { roughness: 0.9 }),
  }
}
type CityMaterials = ReturnType<typeof cityMaterials>

/** A ribbon between the polylines `a` and `b`, as many points each, every triangle wound to face
 *  `facing`; its (u, v) from `uv` of each point and its row, when given. */
function ribbon(
  a: readonly Point3[],
  b: readonly Point3[],
  facing: Vec3,
  uv?: (point: Point3, row: number) => readonly [number, number],
): Mesh {
  const points = [...a, ...b],
    positions = points.flat(),
    n = a.length,
    indices: number[] = []
  const triangle = (i: number, j: number, k: number) => {
    const [p, q, r] = [points[i], points[j], points[k]]
    const [ux, uy, uz, vx, vy, vz] = [
      q[0] - p[0],
      q[1] - p[1],
      q[2] - p[2],
      r[0] - p[0],
      r[1] - p[1],
      r[2] - p[2],
    ]
    const towards =
      (uy * vz - uz * vy) * facing[0] +
      (uz * vx - ux * vz) * facing[1] +
      (ux * vy - uy * vx) * facing[2]
    indices.push(...(towards >= 0 ? [i, j, k] : [i, k, j]))
  }
  for (let k = 0; k + 1 < n; k++) {
    triangle(k, k + 1, n + k)
    triangle(k + 1, n + k + 1, n + k)
  }
  return solid(
    positions,
    indices,
    uv ? points.flatMap((point, i) => [...uv(point, i < n ? 0 : 1)]) : [],
  )
}

const UP: Vec3 = [0, 1, 0],
  DOWN: Vec3 = [0, -1, 0],
  /** Paint lies this far over the asphalt. */
  PAINT = 0.004

/** The point `s` metres along `road`, `offset` right of its axis, `lift` over its surface. */
function onRoad(road: RoadShape, s: number, offset: number, lift = 0): Point3 {
  const [x, y, z] = pointOn(road, s, offset)
  return [x, y + lift, z]
}

/** A strip `width` wide along `road` from `s0` to `s1`, centred `offset` right of its axis, its
 *  face `lift` over the surface: a line of paint, a deck, a parapet's top. */
const strip = (
  road: RoadShape,
  [s0, s1]: readonly number[],
  offset: number,
  width: number,
  lift = PAINT,
) => {
  const at = stations(road.profile, s0, s1)
  return ribbon(
    at.map((s) => onRoad(road, s, offset - width / 2, lift)),
    at.map((s) => onRoad(road, s, offset + width / 2, lift)),
    UP,
  )
}

/**
 * A road's paint, US fashion: an avenue's double yellow centre line, its lanes parted by white
 * dashes and its edges by white lines; a street's yellow dashes down its middle. At each end
 * where three roads meet, a crosswalk's stripes across it and a stop line across the lanes that
 * arrive.
 */
function roadPaint(road: RoadShape, look: CityMaterials): Parts {
  const white: Mesh[] = [],
    yellow: Mesh[] = [],
    half = widthOf(road) / 2,
    [a, b] = [stopOf(road.ends[0]), road.length - stopOf(road.ends[1])]
  const dashes = (offset: number, period: number, into: Mesh[]) => {
    for (let s = a + 1; s + 4 <= b; s += period) into.push(strip(road, [s, s + 3], offset, 0.12))
  }
  if (road.avenue) {
    yellow.push(strip(road, [a, b], -0.2, 0.12), strip(road, [a, b], 0.2, 0.12))
    for (const side of [-1, 1]) {
      dashes(side * LANE, 12, white)
      white.push(strip(road, [a, b], side * (half - 0.3), 0.12))
    }
  } else dashes(0, 9, yellow)
  road.ends.forEach((end, k) => {
    if (!end.painted) return
    const from = (d: number) => (k ? road.length - end.core - d : end.core + d)
    const across = [from(CROSSWALK[0]), from(CROSSWALK[1])].sort((p, q) => p - q)
    for (let offset = -half + 0.55; offset <= half - 0.55 + 1e-6; offset += 1.1)
      white.push(strip(road, across, offset, 0.5))
    // Its lanes arrive on the right of their way: at `to` the forward ones, at `from` the others.
    const line = [from(stopOf(end) - STOP_LINE), from(stopOf(end))].sort((p, q) => p - q)
    white.push(strip(road, line, ((k ? 1 : -1) * (half + 0.05)) / 2, half - 0.45))
  })
  const parts: [Mesh, number][] = [
    [merge(white), look.white],
    [merge(yellow), look.yellow],
  ]
  return parts.filter(([mesh]) => mesh.indices.length)
}

/** The cuts across `[a, b]`: its ends, `fromA` metres in from the start and `fromB` from the end,
 *  the cuts `more`, and every multiple of the grid's `STEP` between, so the slab bends where the
 *  ground does. */
function cutsOf(
  a: number,
  b: number,
  fromA: readonly number[],
  fromB: readonly number[],
  more: readonly number[],
) {
  const cuts = [a, b, ...fromA.map((d) => a + d), ...fromB.map((d) => b - d), ...more]
  for (let at = STEP * Math.floor(a / STEP) + STEP; at < b; at += STEP) cuts.push(at)
  return [...new Set(cuts.map((at) => Math.round(at * 100) / 100))]
    .filter((at) => at >= a && at <= b)
    .sort((p, q) => p - q)
}

/**
 * A block's raised slab: its top a grid over the ground's own lines, `kerb` over the street —
 * its kerb stone along each road, a sidewalk inside it, then its plot of plaza or yard, its lawn,
 * its verge, or a promenade paved to the quay, the park crossed by two paths —; its side down to
 * the street at each kerb, to the seabed at each quay, a railing along the quay; a wall three
 * metres high along the map's edge.
 */
function slab(block: BlockShape, layout: CityLayout, look: CityMaterials, railing: number): Parts {
  const { rect, faces, use, district } = block,
    [x0, z0, x1, z1] = rect,
    top = layout.slabTop
  const bands = (side: Side) =>
    faces[side] === 'road'
      ? use === 'promenade'
        ? [0.3]
        : [0.3, SIDEWALK]
      : faces[side] === 'sea'
        ? [0.5]
        : []
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2],
    paths = use === 'park' ? [-2.5, 2.5] : []
  const gaps = (block.openings ?? []).flat(),
    xs = cutsOf(x0, x1, bands('west'), bands('east'), [...paths.map((d) => mx + d), ...gaps]),
    zs = cutsOf(
      z0,
      z1,
      bands('north'),
      bands('south'),
      paths.map((d) => mz + d),
    )
  const interior =
    use === 'buildings'
      ? district === 'residential' || district === 'hills'
        ? look.grass
        : look.plaza
      : use === 'promenade'
        ? look.paving
        : look.grass
  const materialAt = (x: number, z: number) => {
    const from: Record<Side, number> = { west: x - x0, east: x1 - x, north: z - z0, south: z1 - z }
    for (const side of SIDES) {
      if (faces[side] === 'road' && from[side] < 0.3) return look.kerb
      if (faces[side] === 'sea' && from[side] < 0.5) return look.quay
    }
    if (
      use !== 'promenade' &&
      SIDES.some((side) => faces[side] === 'road' && from[side] < SIDEWALK)
    )
      return look.paving
    if (use === 'park' && (Math.abs(x - mx) < 2.5 || Math.abs(z - mz) < 2.5)) return look.paving
    return interior
  }
  // The top, one mesh per material, each grid point once in each.
  const tops = new Map<
    number,
    { positions: number[]; uvs: number[]; indices: number[]; at: Map<number, number> }
  >()
  for (let j = 0; j + 1 < zs.length; j++)
    for (let i = 0; i + 1 < xs.length; i++) {
      const material = materialAt((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)
      let mesh = tops.get(material)
      if (!mesh) tops.set(material, (mesh = { positions: [], uvs: [], indices: [], at: new Map() }))
      const vertex = (u: number, v: number) => {
        const key = v * xs.length + u
        if (!mesh!.at.has(key)) {
          const [x, z] = [xs[u], zs[v]]
          mesh!.at.set(key, mesh!.positions.length / 3)
          mesh!.positions.push(x, top(x, z), z)
          mesh!.uvs.push(x / 3, z / 3)
        }
        return mesh!.at.get(key)!
      }
      // Cut as the height field cuts its cells, so the two bend alike.
      const [a, b, c, d] = [vertex(i, j), vertex(i, j + 1), vertex(i + 1, j), vertex(i + 1, j + 1)]
      mesh.indices.push(a, b, c, c, b, d)
    }
  const parts: [Mesh, number][] = [...tops].map(([material, { positions, uvs, indices }]) => [
    solid(positions, indices, uvs),
    material,
  ])
  // The sides, each along the grid's points on it.
  const sides: [Mesh, number][] = [],
    outs: Record<Side, Vec3> = {
      north: [0, 0, -1],
      south: [0, 0, 1],
      west: [-1, 0, 0],
      east: [1, 0, 0],
    }
  for (const side of SIDES) {
    const face = faces[side]
    if (face === 'land') continue
    const alongX = side === 'north' || side === 'south',
      edge = { north: z0, south: z1, west: x0, east: x1 }[side],
      out = outs[side],
      line = (alongX ? xs : zs).map((t): [number, number] => (alongX ? [t, edge] : [edge, t]))
    const level = (lift: number, inward = 0) =>
      line.map(([x, z]): Point3 => [x - out[0] * inward, top(x, z) + lift, z - out[2] * inward])
    const foot = face === 'sea' ? () => SEABED - 0.5 : (x: number, z: number) => top(x, z) - 1
    const feet = line.map(([x, z]): Point3 => [x, foot(x, z), z])
    sides.push([
      ribbon(feet, level(0), out),
      face === 'road' ? look.kerb : face === 'sea' ? look.quay : look.concrete,
    ])
    // The quay's railing, in runs between the openings where a pier leaves.
    if (face === 'sea') {
      const [low, high] = [level(0, 0.3), level(1.1, 0.3)],
        open = (t: number) => (block.openings ?? []).some(([a, b]) => t > a + 1e-6 && t < b - 1e-6)
      for (let k = 0; k + 1 < line.length;) {
        let end = k
        while (
          end + 1 < line.length &&
          !open((line[end][alongX ? 0 : 1] + line[end + 1][alongX ? 0 : 1]) / 2)
        )
          end++
        if (end > k)
          sides.push([
            ribbon(low.slice(k, end + 1), high.slice(k, end + 1), out, ([x, , z], row) => [
              alongX ? x : z,
              row,
            ]),
            railing,
          ])
        k = end + 1
      }
    }
    if (face === 'edge') {
      const inner: Vec3 = [-out[0], 0, -out[2]]
      sides.push(
        [ribbon(level(0), level(3), out), look.concrete],
        [ribbon(level(0, 0.6), level(3, 0.6), inner), look.concrete],
        [ribbon(level(3), level(3, 0.6), UP), look.concrete],
      )
    }
  }
  return [...parts, ...sides]
}

/** The suspension bridge: its deck between its two plateaus, asphalt on concrete, a parapet and a
 *  railing along each edge, a pier every 48 m standing on the seabed; two towers where the deck
 *  levels out, their legs outside it, a red light on each; a main cable over each pair of legs, out
 *  to an anchor at each end of the deck, hangers down to brackets under its edge every twelve
 *  metres of the main span; and its paint. */
function bridgeParts(layout: CityLayout, look: CityMaterials, district: Look): Parts {
  const road = layout.bridge,
    [s0, s1] = [PLATEAU, road.length - PLATEAU],
    span: number[] = []
  for (let s = s0; s < s1; s += 16) span.push(s)
  const at = stations(road.profile, s0, s1)
    .concat(span)
    .filter((s, k, all) => all.indexOf(s) === k)
    .sort((p, q) => p - q)
  const line = (offset: number, lift: number) => at.map((s) => onRoad(road, s, offset, lift))
  const [ax, az] = road.axis,
    right: Vec3 = [-az, 0, ax],
    left: Vec3 = [az, 0, -ax]
  const concrete: Mesh[] = [
    ribbon(line(-DECK, -1.4), line(DECK, -1.4), DOWN),
    ribbon(line(DECK, -1.4), line(DECK, 0.9), right),
    ribbon(line(-DECK, -1.4), line(-DECK, 0.9), left),
  ]
  const fences: Mesh[] = []
  for (const side of [-1, 1]) {
    const inner = side * (DECK - 0.5),
      rail = side * (DECK - 0.25)
    concrete.push(
      ribbon(line(inner, 0), line(inner, 0.9), side > 0 ? left : right),
      ribbon(line(inner, 0.9), line(side * DECK, 0.9), UP),
    )
    fences.push(ribbon(line(rail, 0.9), line(rail, 1.7), right, ([x], row) => [x, row]))
  }
  const apart = 2 * DECK + 3,
    deckAt = (s: number) => pointOn(road, s, 0)[1],
    steel: Mesh[] = [],
    lights: Mesh[] = []
  const [a, b] = [PLATEAU + 160, road.length - PLATEAU - 160].map((s) => {
    const [x, deck, z] = pointOn(road, s, 0),
      { mesh, top } = bridgeTower(SEABED - 1, deck, apart, BRIDGE_TOWER)
    concrete.push(moved(mesh, [x, 0, z]))
    for (const side of [-1, 1])
      lights.push(moved(icosphere(1), [x, top + 0.6, z + (side * apart) / 2], [0.5, 0.5, 0.5]))
    return { s, top }
  })
  const sag = a.top - (profileTop(road.profile) + 4)
  for (const side of [-1, 1]) {
    const over = (s: number, y: number, offset = (side * apart) / 2): Vec3 => {
      const [x, , z] = pointOn(road, s, offset)
      return [x, y, z]
    }
    steel.push(
      cable(over(s0, deckAt(s0) + 1), over(a.s, a.top), 6, 0.35, 16),
      cable(over(a.s, a.top), over(b.s, b.top), sag, 0.35, 32),
      cable(over(b.s, b.top), over(s1, deckAt(s1) + 1), 6, 0.35, 16),
    )
    for (let s = a.s + 12; s < b.s - 6; s += 12) {
      const t = (s - a.s) / (b.s - a.s),
        deck = deckAt(s)
      steel.push(
        rod(over(s, deck - 0.6), over(s, lerp(a.top, b.top, t) - 4 * sag * t * (1 - t)), 0.06, 6),
      )
      concrete.push(cuboid(over(s, deck - 0.8, side * (DECK + 0.75)), [0.5, 0.5, 1.5]))
    }
  }
  for (let s = 48; s < road.length - 40; s += 48) {
    const [x, y, z] = pointOn(road, s, 0)
    if (layout.ground(x, z) >= 0 || [a, b].some((tower) => Math.abs(tower.s - s) < 12)) continue
    const height = y - 1.4 - (SEABED - 1)
    concrete.push(cuboid([x, SEABED - 1 + height / 2, z], [3, height, 2 * DECK - 4]))
  }
  return [
    [
      ribbon(line(-(DECK - 0.5), 0), line(DECK - 0.5, 0), UP, ([x, , z]) => [x / 8, z / 8]),
      look.asphalt,
    ],
    [merge(concrete), look.concrete],
    [merge(fences), district.railing],
    [merge(steel), district.cable],
    [merge(lights), district.lamp],
    ...roadPaint(road, look),
  ]
}

/** A signal pole: its tapering post, the arm `arm` metres along −x at `POLE_HEIGHT`, a brace. */
const signalPole = (arm: number) =>
  merge([
    lathe(pairs([0.14, 0, 0.11, 0.5, 0.09, POLE_HEIGHT + 0.4, 0.07, POLE_HEIGHT + 0.6]), 12),
    rod([0, POLE_HEIGHT, 0], [-arm, POLE_HEIGHT, 0], 0.07, 8),
    rod([0, POLE_HEIGHT - 0.9, 0], [-1.4, POLE_HEIGHT, 0], 0.04, 6),
  ])

/** The ground's tiles are this many metres a side, each one height field. */
const TILE = 128

/** A model of one node the world file places: its name, how it is built into a glTF, and its
 *  mesh's build settings. */
interface Single {
  name: string
  build: (gltf: SceneGltf) => [Mesh, number][]
  extras?: Record<string, unknown>
}

/**
 * The city's models in memory, as `layout` lays them out, their images named by `textures` (the
 * district's and the city's paths from `models/`): those of many nodes, each node streaming in the
 * cell under it — the ground, a height field a tile; the streets; the bridge —, and those of one,
 * placed by the world file — the buildings, the landmarks, the trees, the benches, the poles, and
 * the island's lighthouse, harbour pier and boat. A part's material is a rank in the palette's
 * book, which `on` writes into a glTF; the island's models make their own.
 */
export function cityModels(layout: CityLayout, textures: Record<string, string>) {
  const { book, on } = palette(),
    look = materials(book, textures),
    city = cityMaterials(book, textures)
  const tiles: [string, Parts][] = []
  for (let z = -HALF; z < HALF; z += TILE)
    for (let x = -HALF; x < HALF; x += TILE) {
      const tile = heightGrid(TILE / STEP + 1, STEP, [x, z], layout.ground, 1),
        dry = tile.positions.some((value, i) => i % 3 === 1 && value > SEABED + 1)
      tiles.push([`ground ${x},${z}`, [[tile, dry ? city.asphalt : city.seabed]]])
    }
  const many: [string, [string, Parts][]][] = [
    ['ground', tiles],
    [
      'streets',
      [
        ...layout.blocks.map((one): [string, Parts] => [
          `block ${one.id}`,
          slab(one, layout, city, look.railing),
        ]),
        ...layout.roads
          .filter((road) => !road.bridge)
          .map((road): [string, Parts] => [`paint ${road.id}`, roadPaint(road, city)]),
      ],
    ],
    ['bridge', [['bridge', bridgeParts(layout, city, look)]]],
    [
      'hinterland',
      layout.far.tiles.map(([x, z, side, step]): [string, Parts] => {
        const tile = heightGrid(side / step + 1, step, [x, z], layout.far.height, 128 / step),
          dry = tile.positions.some((value, i) => i % 3 === 1 && value > 0.5)
        return [`far ${x},${z}`, [[tile, dry ? city.hillside : city.seabed]]]
      }),
    ],
  ]
  const ours = (name: string, parts: Parts): Single => ({ name, build: (gltf) => on(gltf)(parts) })
  const single: Single[] = [
    ...MODULES.map((module, k) =>
      ours(module.name, moduleParts(look, city, module, CITY_SEED + 10 + k)),
    ),
    ours('crown-tower', crownTower(look)),
    ours('lookout', lookout(look)),
    ours('fountain', fountain(look, city.quay)),
    ours('pleasure-pier', pleasurePier(look, city, PIER)),
    ours('bench', bench(look, city)),
    ...Array.from({ length: DISTRICT_TREES }, (_, k) =>
      ours(`tree-${k}`, tree(look, look.leaves[k % 2], 40 + k)),
    ),
    ...Object.entries(POLE_ARMS).map(([name, arm]) => ours(name, [[signalPole(arm), look.metal]])),
    ...Object.entries({ lighthouse, cottage, townhouse, farmhouse, barn, church }).map(
      ([name, build]) => ({ name, build }),
    ),
    { name: 'pier', build: pier },
    { name: 'boat', build: boat },
    ...Object.entries(ISLAND_TREES).map(([name, { build, extras }]) => ({ name, build, extras })),
  ]
  return { many, single, on }
}

/** Writes the city's images and models under `directory/models/`, as `layout` lays them out. */
export async function writeCityModels(directory: string, layout: CityLayout) {
  // Of the district's images, the three the city wears: its signs' letterings, its railings, the
  // warehouses' ribs.
  const models = resolve(directory, 'models'),
    district = await writeDistrictTextures(models, ['signs', 'railing', 'ribs']),
    textures = { ...district, ...(await writeCityTextures(models)) },
    { many, single, on } = cityModels(layout, textures)
  for (const [name, nodes] of many) {
    const gltf = new SceneGltf(),
      dress = on(gltf)
    const children = nodes
      .filter(([, parts]) => parts.length)
      .map(([node, parts]) => gltf.node({ name: node, mesh: gltf.mesh(node, dress(parts)) }))
    gltf.node({ name, children }, true)
    await gltf.write(models, name)
  }
  for (const { name, build, extras } of single) await writeModel(directory, name, build, extras)
}
