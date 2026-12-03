import { HALF_PI, TAU } from '#engine/packages/math/src/constants.ts'
import { clamp, lerp } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { ease } from '../../../site/examples/kit/opening.ts'
import { CITY_SEED, HALF, lowestCorner, SEABED } from './coastal-city-ground.ts'
import type { Placed } from './coastal-city-roads.ts'
import { randomStream, sineNoise, snap } from './random.ts'

/**
 * The land and the sea round `coastal-city` (`coastal-city-plan.ts`), out to `HORIZON`: what the
 * camera sees past the playable square and the car never reaches. The mainland goes on to the
 * west and the north, its south coast and the bay's west shore wandering into coves and headlands;
 * the bay runs north past the map to its head; the peninsula joins a land to the east. Behind the
 * city the ground rises into a ring of mountains some 4 km out, several hundred metres high,
 * wooded on its lower slopes, a few villages and farms in its valleys; at the square's land edges
 * it climbs eighteen metres in sixty behind the verges' walls, so the city is enclosed by slopes
 * and by the sea, never by a cut. Past 6 km every coast turns under the sea, which deepens to the
 * far field's edge: the page's water (`site/examples/chase/sea.ts`) meets land or seabed wherever
 * it lies, out to its own 30 km.
 *
 * Coarse height fields, each a tile of one regular lattice: 32 m steps out to 3 km, 64 m past it,
 * the finer band's outer samples laid on the coarser's lines so the two meet with no crack; at the
 * square, the land two metres over the city's edge, the wall along it hiding the step, the seabed
 * at the city's own.
 */

/** Half the side of the far field's square. */
export const HORIZON = 7168
/** The far field's bands round the square: from and to (half sides), a tile's side, its step. */
export const BANDS = [
  { inner: HALF, outer: 3072, tile: 1024, step: 32 },
  { inner: 3072, outer: HORIZON, tile: 2048, step: 64 },
] as const
/** Where every coast has turned under the sea, half a side. */
const SUNK = 6000

/** How far `(x, z)` lies outside the city's square, metres; 0 inside. */
const outside = (x: number, z: number) => Math.max(0, Math.abs(x) - HALF, Math.abs(z) - HALF)

/**
 * How far inland `(x, z)` lies, metres, below zero out at sea: the union of three lands, each
 * bounded along the axes — the mainland, west of the bay's west shore and north of its south coast;
 * the land past the bay's head; the land east of the bay, north of its south coast —, every shore
 * still at the square, where the city's own coasts meet it, wandering further out; and the sea past
 * `SUNK`.
 */
export function inland(x: number, z: number) {
  const wander = ease.smooth(outside(x, z) / 400),
    eastShore = 272 + wander * (110 * Math.sin(z / 330 + 1) + 45 * Math.sin(z / 120)),
    southCoast = 536 + wander * (130 * Math.sin(x / 410 + 0.5) + 55 * Math.sin(x / 150 + 2)),
    head = -2700 + 220 * Math.sin(x / 520),
    westShore = 1000 + ease.smooth((-520 - z) / 300) * (320 + wander * 80 * Math.sin(z / 260)),
    eastCoast = 160 + wander * (110 * Math.sin(x / 380 + 1.3) + 40 * Math.sin(x / 140))
  const lands = Math.max(
    Math.min(eastShore - x, southCoast - z),
    head - z,
    Math.min(x - westShore, eastCoast - z),
  )
  return Math.min(lands, SUNK - Math.max(Math.abs(x), Math.abs(z)))
}

const relief = sineNoise(CITY_SEED + 5, 4)

/** The height of the land `metres` inland at `(x, z)`: two metres at the shore, a gentle climb,
 *  rolling hills, and the ring of mountains 4.3 km out. */
function landAt(x: number, z: number, metres: number) {
  const mountains =
      520 *
      Math.exp(-(((length2(x, z) - 4300) / 1100) ** 2)) *
      (0.75 + 0.25 * relief([x / 1500, 0, z / 1500])),
    rolling = 60 * (0.5 + 0.5 * relief([x / 600, 1, z / 600]))
  return 2 + 0.05 * Math.min(metres, 1200) + (rolling + mountains) * ease.smooth(metres / 500)
}

/** The seabed `metres` out from the shore: a metre and a half under the surface there, down to
 *  56 m a kilometre and a half out. */
const seabedAt = (metres: number) => -1.5 - Math.min(55, 0.035 * metres)

/** The far field's height at `(x, z)` outside the square, the city's ground `city` at its edge:
 *  at the edge, two metres over the city's land or at its seabed, blending into the far land or
 *  sea within 250 m; and, inland, a bank eighteen metres high within sixty of the edge. */
export function farHeight(city: (x: number, z: number) => number, x: number, z: number) {
  const away = outside(x, z),
    metres = inland(x, z),
    far = metres > 0 ? landAt(x, z, metres) : seabedAt(-metres),
    edge = city(clamp(x, -HALF, HALF), clamp(z, -HALF, HALF)),
    near = edge > SEABED + 1 ? edge + 2 : SEABED
  const bank = 18 * ease.smooth(away / 60) * ease.smooth(metres / 120)
  return snap(lerp(near, far, ease.smooth(away / 250)) + bank)
}

/** The far field's height as its tiles sample it: on the finer band's outer edge, between two
 *  samples of the coarser band, the mean of those two, so the bands meet with no crack. */
export function stitchedHeight(height: (x: number, z: number) => number) {
  const { outer } = BANDS[0],
    coarse = BANDS[1].step,
    half = coarse / 2
  return (x: number, z: number) => {
    if (Math.abs(x) === outer && (z + HORIZON) % coarse !== 0)
      return (height(x, z - half) + height(x, z + half)) / 2
    if (Math.abs(z) === outer && (x + HORIZON) % coarse !== 0)
      return (height(x - half, z) + height(x + half, z)) / 2
    return height(x, z)
  }
}

/** The far field's tiles: each band's tiles outside the band within it, `[x0, z0, side, step]`. */
export function farTiles() {
  const tiles: [number, number, number, number][] = []
  for (const { inner, outer, tile, step } of BANDS)
    for (let z = -outer; z < outer; z += tile)
      for (let x = -outer; x < outer; x += tile)
        if (Math.max(Math.abs(x + tile / 2), Math.abs(z + tile / 2)) > inner)
          tiles.push([x, z, tile, step])
  return tiles
}

/**
 * What stands in the far field: woods on the slopes of the nearer band, pines up high and oaks
 * below, where a slow noise says, none within thirty metres of the square; four villages of the
 * island's cottages and townhouses round a church, in the valleys; six farms, a farmhouse and its
 * barn.
 */
export function farScenery(height: (x: number, z: number) => number) {
  const random = randomStream(CITY_SEED + 6),
    woods = sineNoise(CITY_SEED + 7, 2),
    placed: Placed[] = []
  const stand = (model: string, x: number, z: number, yaw: number, half: number) =>
    placed.push({ model, at: [x, lowestCorner(height, [x, z], half, half) - 0.4, z], yaw })
  const dry = (x: number, z: number, low = 4, y = height(x, z)) => inland(x, z) > 40 && y > low
  for (let z = -3072; z < 3072; z += 36)
    for (let x = -3072; x < 3072; x += 36) {
      const [tx, tz] = [x + random.uniform(-12, 12), z + random.uniform(-12, 12)],
        y = height(tx, tz)
      if (outside(tx, tz) < 30 || !dry(tx, tz, 6, y) || y > 420) continue
      if (woods([tx / 700, 0, tz / 700]) < 0.2 + 0.25 * random.next()) continue
      placed.push({
        model: y > 120 ? 'pine' : random.next() < 0.6 ? 'oak' : 'pine',
        at: [tx, y - 0.2, tz],
        yaw: random.uniform(0, TAU),
        scale: random.uniform(0.8, 1.3),
      })
    }
  const villages: [number, number][] = [
    [-2300, -250],
    [-700, -2350],
    [2150, -1350],
    [-1900, -1700],
  ]
  for (const [vx, vz] of villages) {
    if (!dry(vx, vz)) continue
    stand('church', vx, vz, random.uniform(0, TAU), 12)
    for (let k = 0; k < 9; k++) {
      const angle = (k / 9) * TAU + random.uniform(-0.2, 0.2),
        reach = random.uniform(38, 70),
        [x, z] = [vx + Math.cos(angle) * reach, vz + Math.sin(angle) * reach]
      if (dry(x, z)) stand(random.next() < 0.5 ? 'cottage' : 'townhouse', x, z, angle + HALF_PI, 5)
    }
  }
  for (let farms = 0, tries = 0; farms < 6 && tries < 400; tries++) {
    const angle = random.uniform(0, TAU),
      reach = random.uniform(1500, 2900),
      [x, z] = [Math.cos(angle) * reach, Math.sin(angle) * reach],
      yaw = random.uniform(0, TAU)
    if (!dry(x, z, 8) || height(x, z) > 150) continue
    stand('farmhouse', x, z, yaw, 8)
    stand('barn', x + Math.cos(yaw) * 26, z - Math.sin(yaw) * 26, yaw + HALF_PI, 9)
    farms++
  }
  return placed
}
