import { TAU } from '#engine/packages/math/src/constants.ts'
import { clamp, lerp } from '#engine/packages/math/src/scalar/reals.ts'
import type { District, Point2 } from '../../../site/examples/chase/cityPlan.ts'
import { ease } from '../../../site/examples/kit/opening.ts'
import { snap } from './random.ts'

/**
 * The ground of `coastal-city` (`coastal-city-plan.ts`): its two land regions, each a grid of
 * road lines, and the one height function every piece of the city follows. Each intersection is
 * a flat square `2 * PLATEAU` metres a side at its own height; between two, a road climbs at one
 * grade; inside a block the ground is the bilinear blend of those heights. Every road line and
 * every plateau's edge lies on the `STEP` grid, so the cooked height field, sampled on that grid,
 * holds the roads exactly, and a page reading the grid bilinearly finds them too. The climbs are
 * held under `MAX_GRADE`: a car driving up onto a plateau, or off one downhill, leaves the ground
 * at speed.
 */

/** The city's seed: every draw of its layout comes from it. */
export const CITY_SEED = 1971
/** The steepest grade a road may climb. */
export const MAX_GRADE = 0.17

/** Half the side of the square the city covers; the ground's grid step; half the side of an
 *  intersection's flat square; a lane's width; a raised block's height over the street; the
 *  seabed; a sidewalk's width; half the bridge's deck. */
export const HALF = 1024,
  STEP = 8,
  PLATEAU = 16,
  LANE = 3.5,
  KERB = 0.15,
  SEABED = -6,
  SIDEWALK = 4.5,
  DECK = 8.5
/** How far a quay reaches past the land's edge, under a block's slab; the grade the heights are
 *  held under, below `MAX_GRADE` for their rounding. */
const QUAY = 8,
  RELAXED = 0.165

/** A value to the centimetre, a grade or an angle to 10⁻⁴: the plan's numbers, the same on every
 *  machine (`snap`); a height on the cooked grid's 1/256 m. */
export const cm = (value: number) => Math.round(snap(value) * 100) / 100
export const fine = (value: number) => Math.round(snap(value) * 1e4) / 1e4
export const quantised = (value: number) => Math.round(snap(value) * 256) / 256

/** The yaw turning +z onto the heading `(x, z)`; the one turning +x onto it. */
export const headingYaw = (x: number, z: number) => Math.atan2(x, z)
export const axisYaw = (x: number, z: number) => Math.atan2(-z, x)

export type Side = 'north' | 'south' | 'west' | 'east'
export const SIDES: readonly Side[] = ['north', 'south', 'west', 'east']
/** An axis rectangle on the ground, `[x0, z0, x1, z1]`, north (−z) first. */
export type Rect = readonly [number, number, number, number]

/** The outline of `rect`, counter-clockwise seen from above, north up, to the centimetre. */
export const outlineOf = ([x0, z0, x1, z1]: Rect) => [x0, z1, x1, z1, x1, z0, x0, z0].map(cm)

/** Whether `(x, z)` lies in `rect`, its edges included. */
const within = ([x0, z0, x1, z1]: Rect, x: number, z: number) =>
  x >= x0 && x <= x1 && z >= z0 && z <= z1

/** The lowest of `height` under the corners of a footprint `2 hx` by `2 hz` centred on `(x, z)`. */
export const lowestCorner = (
  height: (x: number, z: number) => number,
  [x, z]: Point2,
  hx: number,
  hz: number,
) => Math.min(...[-1, 1].flatMap((u) => [-1, 1].map((v) => height(x + u * hx, z + v * hz))))

/** A land region: its road lines (`columns` run along z at their x, `rows` along x at their z),
 *  which of them are avenues, its land's rectangle and the sides of it on the sea, and its
 *  intersections' heights. */
export interface Region {
  name: 'mainland' | 'peninsula'
  key: string
  columns: readonly number[]
  rows: readonly number[]
  avenueColumns: readonly number[]
  avenueRows: readonly number[]
  land: Rect
  coast: Readonly<Record<Side, boolean>>
  heights: number[][]
}

/** Road lines from `start`, each `spacings` after the last. */
const lines = (start: number, spacings: readonly number[]) =>
  spacings.reduce((at, spacing) => [...at, at[at.length - 1] + spacing], [start])

/** A round hill `[x, z, height, radius]`'s height at `(x, z)`. */
const hill = (x: number, z: number, [cx, cz, height, radius]: readonly number[]) =>
  height * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / radius ** 2)

/** The mainland's rise before its grades are held: three metres at the sea, a gentle climb
 *  inland, four hills to the north-west and one to the north, rippled where they stand so their
 *  streets go up and down. */
function mainlandRise(x: number, z: number) {
  const inland = Math.min(528 - z, 264 - x),
    hills = [
      [-720, -720, 58, 260],
      [-400, -880, 34, 170],
      [-890, -430, 28, 170],
      [-40, -660, 16, 130],
    ].reduce((sum, at) => sum + hill(x, z, at), 0),
    northWest = ease.smooth((-300 - x) / 300) * ease.smooth((-300 - z) / 300)
  return (
    3 +
    9 * ease.smooth(inland / 700) +
    hills +
    7 * northWest * Math.sin((TAU * x) / 470) * Math.sin((TAU * z) / 430)
  )
}

/** The peninsula's rise: a low back along its length. */
const peninsulaRise = (x: number, z: number) =>
  3.5 + hill(x, ((z + 200) * 160) / 260, [880, 0, 6, 160])

/** The park: the mainland's four cells between columns 3 and 5 and rows 7 and 9, its middle
 *  intersection and the roads to it left out. */
export const PARK = { columns: [3, 5], rows: [7, 9] } as const

/** Holds every climb between neighbouring intersections of `region` under `RELAXED`, moving both
 *  ends of a steeper one towards each other until none is left; then rounds the heights to the
 *  cooked grid's 1/256 m, so every plateau is exactly on it. */
function holdGrades({ columns, rows, heights }: Region) {
  const climbs: [number, number, number, number, number][] = []
  for (let i = 0; i < columns.length; i++)
    for (let j = 0; j < rows.length; j++) {
      if (i + 1 < columns.length)
        climbs.push([i, j, i + 1, j, RELAXED * (columns[i + 1] - columns[i] - 2 * PLATEAU)])
      if (j + 1 < rows.length)
        climbs.push([i, j, i, j + 1, RELAXED * (rows[j + 1] - rows[j] - 2 * PLATEAU)])
    }
  for (let pass = 0, steep = true; steep && pass < 2000; pass++) {
    steep = false
    for (const [i0, j0, i1, j1, limit] of climbs) {
      const rise = heights[i1][j1] - heights[i0][j0],
        over = Math.abs(rise) - limit
      if (over <= 0) continue
      steep = true
      const shift = Math.sign(rise) * (over / 2 + 1e-4)
      heights[i0][j0] += shift
      heights[i1][j1] -= shift
    }
  }
  for (const column of heights) column.forEach((h, j) => (column[j] = quantised(h)))
}

/** The two regions, their intersections' heights worked out and held: the mainland, its west and
 *  north on the map's edge, its south and east on the sea; and the peninsula across the bay, on
 *  the sea but for its east, where the map ends. */
export function regions(): [Region, Region] {
  const mainland: Region = {
    name: 'mainland',
    key: 'm',
    columns: lines(-960, [120, 112, 128, 120, 104, 136, 120, 112, 128, 120]),
    rows: lines(-960, [120, 128, 112, 120, 136, 104, 120, 112, 128, 120, 120, 120]),
    avenueColumns: [3, 7],
    avenueRows: [3, 7, 12],
    land: [-HALF, -HALF, 264, 528],
    coast: { north: false, west: false, south: true, east: true },
    heights: [],
  }
  const peninsula: Region = {
    name: 'peninsula',
    key: 'p',
    columns: [800, 920],
    rows: [-480, -344, -240, -120, -8, 120],
    avenueColumns: [],
    avenueRows: [3],
    land: [776, -512, HALF, 152],
    coast: { north: true, west: true, south: true, east: false },
    heights: [],
  }
  for (const [region, rise] of [
    [mainland, mainlandRise],
    [peninsula, peninsulaRise],
  ] as const) {
    region.heights = region.columns.map((x) => region.rows.map((z) => rise(x, z)))
    holdGrades(region)
  }
  return [mainland, peninsula]
}

/** `region`'s land with its quays: its rectangle grown `QUAY` on each side on the sea. */
export const quayOf = ({ land: [x0, z0, x1, z1], coast }: Region): Rect => [
  x0 - (coast.west ? QUAY : 0),
  z0 - (coast.north ? QUAY : 0),
  x1 + (coast.east ? QUAY : 0),
  z1 + (coast.south ? QUAY : 0),
]

/** The road line at or before `value` among `at`, and how far up the climb to the next one it
 *  is: 0 on the first's plateau, 1 on the next's, held past the ends. */
function onLines(at: readonly number[], value: number): [number, number] {
  let k = 0
  while (k + 2 < at.length && value >= at[k + 1]) k++
  return [k, clamp((value - at[k] - PLATEAU) / (at[k + 1] - at[k] - 2 * PLATEAU), 0, 1)]
}

/** The height of `region`'s land at `(x, z)`: its intersections' heights blended bilinearly across
 *  the climbs, flat on every plateau and past its last roads. */
function landHeight({ columns, rows, heights }: Region, x: number, z: number) {
  const [i, s] = onLines(columns, x),
    [j, t] = onLines(rows, z)
  return lerp(
    lerp(heights[i][j], heights[i + 1][j], s),
    lerp(heights[i][j + 1], heights[i + 1][j + 1], s),
    t,
  )
}

/** The heights of the ground over `all`: the cooked one, the land or the seabed; the street
 *  level, the land on to its quays, which the blocks' slabs cover; a raised block's top. */
export function grounds(all: readonly Region[]) {
  const over = (quays: boolean) => {
    const areas = all.map((region) => [region, quays ? quayOf(region) : region.land] as const)
    return (x: number, z: number) => {
      const [region] = areas.find(([, area]) => within(area, x, z)) ?? []
      return region ? landHeight(region, x, z) : SEABED
    }
  }
  const street = over(true)
  return { ground: over(false), street, slabTop: (x: number, z: number) => street(x, z) + KERB }
}

/** The district of the ground at `(x, z)` in `region`. */
export function districtAt(region: Region, x: number, z: number): District {
  if (region.name === 'peninsula') return 'peninsula'
  const [c, r] = [region.columns, region.rows]
  const inPark =
    x > c[PARK.columns[0]] && x < c[PARK.columns[1]] && z > r[PARK.rows[0]] && z < r[PARK.rows[1]]
  if (inPark) return 'park'
  if (z > 360 || x > 240) return 'seafront'
  if (x > -240 && x < 240 && z > -120 && z < 360) return 'downtown'
  if (x < -376 && z < -344) return 'hills'
  return 'residential'
}

/** A height profile: `(s, y)` breakpoints, metres along a road from its `from` and heights,
 *  linear between them. */
export type Profile = readonly (readonly [number, number])[]

/** The highest point of a profile. */
export const profileTop = (profile: Profile) => Math.max(...profile.map(([, y]) => y))

/** The height `s` metres along `profile`, held past its ends. */
export function profileAt(profile: Profile, s: number) {
  for (let k = 1; k < profile.length; k++)
    if (s <= profile[k][0] || k === profile.length - 1) {
      const [[s0, y0], [s1, y1]] = [profile[k - 1], profile[k]]
      return s1 > s0 ? lerp(y0, y1, clamp((s - s0) / (s1 - s0), 0, 1)) : y1
    }
  return profile[0][1]
}

/** The stations from `s0` to `s1`, in that order: both ends and every breakpoint of `profile`
 *  between, so the straight pieces between them follow the profile exactly. */
export function stations(profile: Profile, s0: number, s1: number) {
  const [low, high] = s0 <= s1 ? [s0, s1] : [s1, s0]
  const between = profile.map(([s]) => s).filter((s) => s > low + 1e-6 && s < high - 1e-6)
  return [s0, ...(s0 <= s1 ? between : between.reverse()), s1]
}
