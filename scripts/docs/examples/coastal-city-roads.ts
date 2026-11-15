import { wrap } from '#engine/packages/math/src/scalar/reals.ts'
import {
  cycleLength,
  type Crosswalk,
  type Intersection,
  type Lane,
  type Point2,
  type Point3,
  type Road,
  type SignalHead,
  type SignalPhase,
  type Turn,
} from '../../../site/examples/chase/cityPlan.ts'
import {
  axisYaw,
  cm,
  districtAt,
  fine,
  headingYaw,
  KERB,
  LANE,
  PARK,
  PLATEAU,
  profileAt,
  stations,
  type Profile,
  type Region,
} from './coastal-city-ground.ts'

/**
 * The streets of `coastal-city` (`coastal-city-plan.ts`): an intersection at every crossing of
 * a region's road lines, a road between each two neighbours, the bridge from the mainland's
 * avenue of row 7 to the peninsula's; every road's lanes, right-hand traffic, and the turns that
 * join them through each intersection; a signal where an avenue meets another road, and at every
 * downtown crossing, stop lines everywhere else three roads meet.
 */

/** An end of a road at an intersection: half the crossing carriageway (`core`), and whether its
 *  approach is painted — a crosswalk and a stop line —, where three roads or more meet. */
export interface RoadEnd {
  core: number
  painted: boolean
}

/** A road as the writer draws it: its `from` intersection's centre, its unit `axis` towards `to`,
 *  its length, lanes each way, kind, height profile, and its ends at `from` and at `to`. */
export interface RoadShape {
  id: string
  from: string
  to: string
  origin: Point2
  axis: Point2
  length: number
  lanes: number
  avenue: boolean
  bridge: boolean
  profile: Profile
  ends: [RoadEnd, RoadEnd]
}

/** An intersection as the layout knows it. */
export interface Node {
  id: string
  region: Region
  at: Point2
  height: number
  roads: RoadShape[]
}

/** A crosswalk's stripes lie from `core + CROSSWALK[0]` to `core + CROSSWALK[1]` metres from its
 *  intersection's centre; a stop line `STOP_LINE` wide ends `core + STOP` from it, where its lanes
 *  stop. */
export const CROSSWALK = [0.6, 3.6] as const,
  STOP_LINE = 0.4
const STOP = 4.6

/** How far from its intersection a road's lanes stop at end `end`. */
export const stopOf = ({ core, painted }: RoadEnd) => core + (painted ? STOP : 0)

/** A road's carriageway width. */
export const widthOf = (road: RoadShape) => road.lanes * 2 * LANE

/** The point `s` metres along `road` and `offset` metres right of its axis, on its profile. */
export function pointOn(road: RoadShape, s: number, offset: number): Point3 {
  const [[ox, oz], [ax, az]] = [road.origin, road.axis]
  return [ox + ax * s - az * offset, profileAt(road.profile, s), oz + az * s + ax * offset]
}

/** `[x, y, z]` to the centimetre. */
export const at3 = ([x, y, z]: Point3): Point3 => [cm(x), cm(y), cm(z)]

/** The grade a summit must fall away at on both sides along one road line to be a crest. */
const CREST = 0.05

/** A signal pole's arm over the lanes, from the pole two metres past the kerb to over the middle of
 *  a street's lane or an avenue's two: each a model the scene cooks, the arm along its −x at
 *  `POLE_HEIGHT` over its foot. */
export const POLE_ARMS = { 'signal-street': 2 + LANE / 2, 'signal-avenue': 2 + LANE } as const,
  POLE_HEIGHT = 6.2

/** The intersections and roads of `mainland` and `peninsula`, and the bridge between them. */
function network(mainland: Region, peninsula: Region) {
  const nodes = new Map<string, Node>()
  const idOf = (region: Region, i: number, j: number) => `${region.key}${i}.${j}`
  const parkMiddle = idOf(mainland, PARK.columns[0] + 1, PARK.rows[0] + 1)
  for (const region of [mainland, peninsula])
    region.columns.forEach((x, i) =>
      region.rows.forEach((z, j) => {
        const id = idOf(region, i, j)
        if (id !== parkMiddle)
          nodes.set(id, { id, region, at: [x, z], height: region.heights[i][j], roads: [] })
      }),
    )
  const roads: RoadShape[] = []
  const join = (a: Node, b: Node, avenue: boolean, profile?: Profile) => {
    const length = Math.abs(b.at[0] - a.at[0]) + Math.abs(b.at[1] - a.at[1])
    const road: RoadShape = {
      id: `${a.id}~${b.id}`,
      from: a.id,
      to: b.id,
      origin: a.at,
      axis: [(b.at[0] - a.at[0]) / length, (b.at[1] - a.at[1]) / length],
      length,
      lanes: avenue ? 2 : 1,
      avenue,
      bridge: !!profile,
      profile: profile ?? [
        [0, a.height],
        [PLATEAU, a.height],
        [length - PLATEAU, b.height],
        [length, b.height],
      ],
      ends: [
        { core: 0, painted: false },
        { core: 0, painted: false },
      ],
    }
    roads.push(road)
    a.roads.push(road)
    b.roads.push(road)
    return road
  }
  for (const region of [mainland, peninsula])
    region.columns.forEach((_, i) =>
      region.rows.forEach((_, j) => {
        const here = nodes.get(idOf(region, i, j)),
          east = nodes.get(idOf(region, i + 1, j)),
          south = nodes.get(idOf(region, i, j + 1))
        if (here && east) join(here, east, region.avenueRows.includes(j))
        if (here && south) join(here, south, region.avenueColumns.includes(i))
      }),
    )
  // The bridge carries the mainland's avenue of row 7 on to the peninsula's row 3, over the bay:
  // its deck climbs 160 m from each end's plateau to a span 9.6 m over the higher end.
  const [landing, far] = [nodes.get(idOf(mainland, 10, 7))!, nodes.get(idOf(peninsula, 0, 3))!]
  const span = far.at[0] - landing.at[0],
    top = Math.max(landing.height, far.height) + 9.6
  const bridge = join(landing, far, true, [
    [0, landing.height],
    [PLATEAU, landing.height],
    [PLATEAU + 160, top],
    [span - PLATEAU - 160, top],
    [span - PLATEAU, far.height],
    [span, far.height],
  ])
  const across = (a: RoadShape, b: RoadShape) =>
    Math.abs(a.axis[0] * b.axis[0] + a.axis[1] * b.axis[1]) < 0.5
  for (const road of roads)
    [road.from, road.to].forEach((id, end) => {
      const node = nodes.get(id)!,
        crossing = node.roads.filter((other) => across(other, road))
      road.ends[end] = {
        core: Math.max(0, ...crossing.map((other) => widthOf(other) / 2)),
        painted: node.roads.length >= 3,
      }
    })
  return { nodes, roads, bridge }
}

/** The grades of `road`'s climbs, each one's rise over its run. */
const climbsOf = ({ profile }: RoadShape) =>
  profile.slice(1).flatMap(([s, y], k) => {
    const [s0, y0] = profile[k]
    return s - s0 > 1e-6 && y !== y0 ? [(y - y0) / (s - s0)] : []
  })

/** How steeply `road` falls away from intersection `node` along its first climb from there. */
function fallFrom(road: RoadShape, node: Node) {
  const climbs = climbsOf(road)
  if (!climbs.length) return 0
  return road.from === node.id ? -climbs[0] : climbs[climbs.length - 1]
}

/** A lane with the ends the turns join: its road, its heading, the intersections it leaves and
 *  reaches. */
interface LaneEnds {
  lane: Lane
  road: RoadShape
  heading: Point2
  start: string
  end: string
}

/** Every lane of `roads`, from the intersection it leaves to its stop line. */
function lanesOf(roads: readonly RoadShape[]): LaneEnds[] {
  return roads.flatMap((road) =>
    [true, false].flatMap((forward) =>
      Array.from({ length: road.lanes }, (_, index) => {
        const side = forward ? 1 : -1,
          offset = side * (index + 0.5) * LANE,
          end = road.ends[forward ? 1 : 0]
        const [s0, s1] = forward
          ? [road.ends[0].core, road.length - stopOf(road.ends[1])]
          : [road.length - road.ends[1].core, stopOf(road.ends[0])]
        const stopLine = [
          ...pointOn(road, s1, side * index * LANE),
          ...pointOn(road, s1, side * (index + 1) * LANE),
        ].map(cm)
        const lane: Lane = {
          id: `${road.id}${forward ? '>' : '<'}${index}`,
          road: road.id,
          forward,
          index,
          polyline: stations(road.profile, s0, s1).flatMap((s) => at3(pointOn(road, s, offset))),
          ...(end.painted ? { stopLine } : {}),
          next: [],
        }
        return {
          lane,
          road,
          heading: [road.axis[0] * side, road.axis[1] * side] as Point2,
          start: forward ? road.from : road.to,
          end: forward ? road.to : road.from,
        }
      }),
    ),
  )
}

/** Joins the lanes `ends` through the intersections `nodes`: straight on into the lane of the same
 *  rank (or the last there is, the last into every one past it), left from the inner lane to the
 *  inner, right from the outer to the outer. A lane no rule takes on takes every turn into the
 *  lane of its rank; a lane no rule reaches is reached by every lane turning into its road. */
function joinLanes(ends: readonly LaneEnds[], nodes: ReadonlyMap<string, Node>) {
  const turnOf = ([ax, az]: Point2, [bx, bz]: Point2): Turn =>
    ax * bx + az * bz > 0.5 ? 'straight' : ax * bz - az * bx > 0 ? 'right' : 'left'
  const movements = ends.flatMap((arriving) =>
    nodes
      .get(arriving.end)!
      .roads.filter((road) => road !== arriving.road)
      .map((road) => {
        const out = ends.filter((one) => one.start === arriving.end && one.road === road)
        return { arriving, out, turn: turnOf(arriving.heading, out[0].heading) }
      }),
  )
  const link = (from: Lane, to: Lane, turn: Turn) => {
    if (!from.next.some(({ lane }) => lane === to.id)) from.next.push({ lane: to.id, turn })
  }
  const rank = (index: number, count: number) => Math.min(index, count - 1)
  for (const { arriving, out, turn } of movements) {
    const { lane, road } = arriving,
      [n, m] = [road.lanes, out.length]
    if (turn === 'straight') {
      link(lane, out[rank(lane.index, m)].lane, turn)
      if (lane.index === n - 1) for (let k = n; k < m; k++) link(lane, out[k].lane, turn)
    } else if (turn === 'left' && lane.index === 0) link(lane, out[0].lane, turn)
    else if (turn === 'right' && lane.index === n - 1) link(lane, out[m - 1].lane, turn)
  }
  for (const { arriving, out, turn } of movements)
    if (!arriving.lane.next.length)
      link(arriving.lane, out[rank(arriving.lane.index, out.length)].lane, turn)
  const reached = new Set(ends.flatMap(({ lane }) => lane.next.map((next) => next.lane)))
  for (const { arriving, out, turn } of movements)
    for (const { lane } of out) if (!reached.has(lane.id)) link(arriving.lane, lane, turn)
}

/** A placed model the scene cooks: its name, its foot, its yaw, its scale, and whether it
 *  streams with the landmarks, seen from across the city. */
export interface Placed {
  model: string
  at: Point3
  yaw: number
  scale?: number
  landmark?: boolean
}

/** Whether `node` is a crest: both roads of one of its lines fall away from it. */
const crestAt = (node: Node) =>
  [true, false].some((alongX) => {
    const line = node.roads.filter((road) => Math.abs(road.axis[0]) > 0.5 === alongX)
    return line.length === 2 && line.every((road) => fallFrom(road, node) > CREST)
  })

/** The heads of the signalled `node`, one for the traffic arriving along each of its roads, hung
 *  from the arm of the pole on the far right corner, over the middle of its lanes, facing it; their
 *  poles added to `poles`. */
function signalHeads(node: Node, poles: Placed[]): SignalHead[] {
  const [x, z] = node.at
  return node.roads.map((road) => {
    const end = road.to === node.id ? 1 : 0,
      [dx, dz] = end ? road.axis : [-road.axis[0], -road.axis[1]],
      [rx, rz] = [-dz, dx],
      reach = road.ends[end].core + 1,
      model = road.avenue ? 'signal-avenue' : 'signal-street',
      arm = POLE_ARMS[model],
      beside = (road.lanes * LANE) / 2 + arm,
      [px, py, pz] = [
        x + rx * beside + dx * reach,
        node.height + KERB,
        z + rz * beside + dz * reach,
      ]
    poles.push({ model, at: [px, py, pz], yaw: axisYaw(rx, rz) })
    return {
      road: road.id,
      pole: at3([px, py, pz]),
      head: at3([px - rx * arm, py + POLE_HEIGHT - 0.6, pz - rz * arm]),
      yaw: fine(headingYaw(-dx, -dz)),
    }
  })
}

/** The phases of the signalled `node`: the roads along z, then those along x; an avenue's green
 *  the longer. */
const phasesOf = (node: Node): SignalPhase[] =>
  [true, false].flatMap((alongZ) => {
    const group = node.roads.filter((road) => Math.abs(road.axis[1]) > 0.5 === alongZ)
    const green = group.some((road) => road.avenue) ? 26 : 18
    return group.length ? [{ roads: group.map(({ id }) => id), green, amber: 3, allRed: 1.5 }] : []
  })

/** `node` as the plan holds it: signalled where three roads or more meet, an avenue among them or
 *  downtown; the poles of its heads added to `poles`. */
function intersectionOf(node: Node, poles: Placed[]): Intersection {
  const [x, z] = node.at,
    signalled =
      node.roads.length >= 3 &&
      (node.roads.some((road) => road.avenue) || districtAt(node.region, x, z) === 'downtown')
  const heads = signalled ? signalHeads(node, poles) : [],
    phases = signalled ? phasesOf(node) : [],
    cycle = cycleLength(phases)
  return {
    id: node.id,
    at: at3([x, node.height, z]),
    roads: node.roads.map(({ id }) => id),
    signalled,
    crest: crestAt(node),
    heads,
    phases,
    offset: cycle ? cm(wrap((x + z) / 12, cycle)) : 0,
  }
}

/** The streets of `mainland` and `peninsula`: the intersections, roads and lanes of the plan, its
 *  crosswalks, and what the writer draws them from — the road shapes, the bridge, the signals'
 *  poles. */
export function streets(mainland: Region, peninsula: Region) {
  const { nodes, roads, bridge } = network(mainland, peninsula)
  const ends = lanesOf(roads)
  joinLanes(ends, nodes)
  const poles: Placed[] = []
  const intersections = [...nodes.values()].map((node) => intersectionOf(node, poles))
  const planRoads: Road[] = roads.map((road) => {
    const grade = Math.max(...climbsOf(road).map(Math.abs), 0)
    return {
      id: road.id,
      from: road.from,
      to: road.to,
      lanes: road.lanes,
      width: widthOf(road),
      speedLimit: road.bridge ? 20.1 : road.avenue ? 15.6 : 11.2,
      centreline: stations(road.profile, 0, road.length).flatMap((s) => at3(pointOn(road, s, 0))),
      grade: fine(grade),
      avenue: road.avenue,
      bridge: road.bridge,
      hill: grade >= 0.08,
    }
  })
  const crosswalks: Crosswalk[] = roads.flatMap((road) =>
    road.ends.flatMap((end, k) => {
      if (!end.painted) return []
      const half = widthOf(road) / 2,
        [near, far] = CROSSWALK.map((d) => (k ? road.length - end.core - d : end.core + d))
      const quad = [
        ...pointOn(road, near, -half),
        ...pointOn(road, near, half),
        ...pointOn(road, far, half),
        ...pointOn(road, far, -half),
      ].map(cm)
      return [{ intersection: k ? road.to : road.from, road: road.id, quad }]
    }),
  )
  return {
    nodes,
    roads,
    bridge,
    lanes: ends.map(({ lane }) => lane),
    intersections,
    planRoads,
    crosswalks,
    poles,
  }
}
