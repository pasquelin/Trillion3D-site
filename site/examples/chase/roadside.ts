/**
 * The cinema camera's places, as a film crew would set them along a car chase: cameras on the
 * pavements of every road, every `SPOT_EVERY` metres, by turns on either side and at a tripod's,
 * a crane's or a lamp post's height. The camera cuts to the one ahead of the car, follows it on a
 * long lens as it comes and passes, and cuts again once it has gone by. Plain numbers: a test
 * reads them as the page does.
 */
import { clamp, lerp } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import type { CityPlan, Point3, Road } from './cityPlan.ts'

/** A camera's place by a road. */
export interface Spot {
  at: Point3
  road: string
}

/** Metres between two cameras along a road, and none nearer its ends than `SPOT_END`. */
const SPOT_EVERY = 60
const SPOT_END = 20
/** A camera's height over the road by turns: a tripod, a crane, a lamp post. */
const HEIGHTS = [1.1, 4.8, 2.4]
/** How far ahead of the car the next camera is wanted, metres, and the band it may be found in. */
const WANTED = 75,
  NEAREST = 25,
  FARTHEST = 150,
  ASIDE = 22

/** The points every `SPOT_EVERY` metres along `road`'s centreline, none nearer its ends than
 *  `SPOT_END`, each with the way the road runs there. */
function stations({ centreline }: Road) {
  const segments: { from: number; length: number; at: number }[] = []
  let total = 0
  for (let at = 0; at + 5 < centreline.length; at += 3) {
    const length = length2(
      centreline[at + 3] - centreline[at],
      centreline[at + 5] - centreline[at + 2],
    )
    segments.push({ from: total, length, at })
    total += length
  }
  const points: { at: Point3; way: [number, number] }[] = []
  for (let walked = SPOT_END; walked <= total - SPOT_END; walked += SPOT_EVERY) {
    const segment = segments.find(({ from, length }) => length > 0 && walked <= from + length)
    if (!segment) break
    const [ax, ay, az, bx, by, bz] = centreline.slice(segment.at, segment.at + 6),
      t = (walked - segment.from) / segment.length
    points.push({
      at: [lerp(ax, bx, t), lerp(ay, by, t), lerp(az, bz, t)],
      way: [(bx - ax) / segment.length, (bz - az) / segment.length],
    })
  }
  return points
}

/** Every camera's place in `plan`: on the pavement, off the kerb of each road, by turns right and
 *  left of its way and at each height; on a bridge, just off its deck. */
export function roadsideSpots(plan: CityPlan): Spot[] {
  return plan.roads.flatMap((road) =>
    stations(road).map(({ at: [x, y, z], way: [wx, wz] }, k) => {
      const side = k % 2 ? -1 : 1,
        off = side * (road.width / 2 + (road.bridge ? 1.2 : 2.6)),
        up = road.bridge ? 2.5 : HEIGHTS[k % HEIGHTS.length]
      return { at: [x - wz * off, y + up, z + wx * off] as const, road: road.id }
    }),
  )
}

/** How far `spot` stands ahead of `position` along the unit `heading` (`[x, z]`), and aside of
 *  that line. */
function placed({ at }: Spot, position: Point3, [hx, hz]: readonly [number, number]) {
  const dx = at[0] - position[0],
    dz = at[2] - position[2]
  return { ahead: dx * hx + dz * hz, aside: Math.abs(dx * hz - dz * hx), away: length2(dx, dz) }
}

/** The camera to cut to for a car at `position` heading `heading`: the one nearest `WANTED`
 *  metres ahead and nearest its line, within its band; where none stands there (a dead end, a
 *  quay), the nearest other one within the band's reach, whichever way it stands. */
export function nextSpot(
  spots: readonly Spot[],
  position: Point3,
  heading: readonly [number, number],
  shooting?: Spot | null,
): Spot | null {
  let best: Spot | null = null,
    least = Infinity,
    nearest: Spot | null = null,
    closest = FARTHEST
  for (const spot of spots) {
    if (spot === shooting) continue
    const { ahead, aside, away } = placed(spot, position, heading)
    if (away < closest) [nearest, closest] = [spot, away]
    if (ahead < NEAREST || ahead > FARTHEST || aside > ASIDE) continue
    const score = Math.abs(ahead - WANTED) + 2.5 * aside
    if (score < least) [best, least] = [spot, score]
  }
  return best ?? nearest
}

/** Whether the camera at `spot` has had its shot after `held` seconds: the car has gone 10 m past
 *  it, or left it far behind, or the shot has run long. A shot holds a second and a half at least. */
export function shotDone(
  spot: Spot,
  position: Point3,
  heading: readonly [number, number],
  held: number,
) {
  if (held < 1.5) return false
  const { ahead, away } = placed(spot, position, heading)
  return ahead < -10 || away > 170 || held > 12
}

/** The focal length, millimetres, that frames a car `distance` metres away on the letterboxed
 *  film: some five metres of the scene across the picture's height, from a wide 24 mm near to a
 *  300 mm far. */
export const roadsideFocal = (distance: number) => clamp(distance * 2, 24, 300)
