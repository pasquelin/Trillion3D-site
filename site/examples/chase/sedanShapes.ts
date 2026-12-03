/**
 * The shapes the chase's sedan is made of (`sedan.ts`), in code: flat lists a geometry is written
 * from (`geometry.createBuffer`), each surface's normals its own — a rounded rim turning from one
 * face to the next, a flat face flat to its edge —, so that every edge that catches the light shows
 * a smooth highlight, never a faceted one. Nothing here knows the engine: a `Sheet` is numbers.
 *
 * - `outline`: a closed outline in a plane, its corners rounded and its arcs sampled.
 * - `slab`: an outline pushed through its plane, its two rims rounded — a panel, a pillar, a
 *   bumper.
 * - `lathe`: a profile turned about an axis — a tyre, a hubcap, a lamp.
 * - `roundedBox`: a box, every edge rounded.
 * - `Sheet.warp`: a surface lifted by a height that varies over it — a hood's crown —, its normals
 *   turned with it.
 */
import { DEG2RAD, HALF_PI, PI, TAU } from '#engine/packages/math/src/constants.ts'
import { clamp, wrap } from '#engine/packages/math/src/scalar/reals.ts'
import { cross2, length2, length3 } from '#engine/packages/math/src/vector/vector.ts'

export type P2 = readonly [number, number]
export type V3 = readonly [number, number, number]

/** Two corners nearer than this, metres, are one. */
const SAME = 1e-7
/** A triangle of less area than this, square metres (twice it), draws nothing and is dropped. */
const NO_AREA = 1e-12
/** Two edges meeting at more than this turn make a crease: each keeps its own normal there. Arcs
 *  sampled at four points a quarter turn (22.5° a step) stay smooth. */
const CREASE = Math.cos(40 * DEG2RAD)
/** Points per quarter turn of a rounded corner or an arc. */
const PER_QUARTER = 4

/** A unit vector along `v`. */
export function unit([x, y, z]: V3): V3 {
  const length = length3(x, y, z)
  return [x / length, y / length, z / length]
}

/** `a × b`. */
const cross = ([ax, ay, az]: V3, [bx, by, bz]: V3): V3 => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
]

/** A surface in the making: what each vertex is, and the triangles between them. */
export class Sheet {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly uvs: number[] = []
  readonly indices: number[] = []

  get vertexCount() {
    return this.positions.length / 3
  }
  get triangleCount() {
    return this.indices.length / 3
  }
  /** A vertex: where it is, which way it faces, its texture point; its index. */
  vertex([x, y, z]: V3, [nx, ny, nz]: V3, [u, v]: P2) {
    this.positions.push(x, y, z)
    this.normals.push(nx, ny, nz)
    this.uvs.push(u, v)
    return this.vertexCount - 1
  }
  /** A triangle, wound to face the way its corners' normals do; one of no area is dropped. */
  triangle(a: number, b: number, c: number) {
    const p = this.positions,
      n = this.normals
    const e1: V3 = [p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]]
    const e2: V3 = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]]
    const face = cross(e1, e2)
    if (length3(...face) < NO_AREA) return
    let facing = 0
    for (const corner of [a, b, c])
      for (let k = 0; k < 3; k++) facing += face[k] * n[corner * 3 + k]
    if (facing >= 0) this.indices.push(a, b, c)
    else this.indices.push(a, c, b)
  }
  /** Two triangles over the quadrilateral `a b c d`. */
  quad(a: number, b: number, c: number, d: number) {
    this.triangle(a, b, c)
    this.triangle(a, c, d)
  }
  /** Takes in every vertex and triangle of `others`. */
  add(...others: Sheet[]) {
    for (const other of others) {
      const base = this.vertexCount
      // One push a number: a long list spread into one call passes JavaScript's limit of arguments.
      for (const value of other.positions) this.positions.push(value)
      for (const value of other.normals) this.normals.push(value)
      for (const value of other.uvs) this.uvs.push(value)
      for (const index of other.indices) this.indices.push(index + base)
    }
    return this
  }
  /** Moves every vertex by `[x, y, z]`. */
  translate(x: number, y: number, z: number) {
    for (let i = 0; i < this.positions.length; i += 3) {
      this.positions[i] += x
      this.positions[i + 1] += y
      this.positions[i + 2] += z
    }
    return this
  }
  /**
   * Lifts every vertex along the axis `axis` (0 x, 1 y, 2 z) by `lift` of where it stands, and
   * turns its normal as the surface turns: `slope` is the lift's gradient, its own `axis` part 0.
   * The normal of a surface moved by `e·f(p)` is `n − ∇f (e · n)`, made unit again.
   */
  warp(axis: 0 | 1 | 2, lift: (p: V3) => number, slope: (p: V3) => V3) {
    const p = this.positions,
      n = this.normals
    for (let i = 0; i < p.length; i += 3) {
      const at: V3 = [p[i], p[i + 1], p[i + 2]],
        gradient = slope(at),
        along = n[i + axis]
      const turned = unit([
        n[i] - gradient[0] * along,
        n[i + 1] - gradient[1] * along,
        n[i + 2] - gradient[2] * along,
      ])
      for (let k = 0; k < 3; k++) n[i + k] = turned[k]
      p[i + axis] += lift(at)
    }
    return this
  }
}

/** A corner of an outline, `[u, v]`, rounded at `radius` metres (left out, sharp). */
export type Corner = readonly [number, number, number?]
/** An arc of an outline: about `centre`, `radius` metres, from the angle `from` to `to` (radians
 *  from the plane's first axis toward its second), sampled as the outline samples a quarter turn;
 *  its ends are corners of the outline, sharp. */
export interface Arc {
  centre: P2
  radius: number
  from: number
  to: number
}

/** The points of `count` + 1 along an arc about `[cu, cv]` from `from` over `sweep`. */
function arcSamples([cu, cv]: P2, radius: number, from: number, sweep: number, perQuarter: number) {
  const count = Math.max(1, Math.ceil(Math.abs(sweep) * (perQuarter / HALF_PI)))
  return Array.from({ length: count + 1 }, (_, k): P2 => {
    const angle = from + (sweep * k) / count
    return [cu + radius * Math.cos(angle), cv + radius * Math.sin(angle)]
  })
}

/** Corner `at`, between `before` and `after`, rounded at `radius` — or less, so that the round
 *  takes at most half of either edge: the arc tangent to both edges. */
function fillet(before: Corner, at: Corner, after: Corner, radius: number, perQuarter: number) {
  const [pu, pv] = at
  const [au, av] = [before[0] - pu, before[1] - pv],
    [bu, bv] = [after[0] - pu, after[1] - pv]
  const [la, lb] = [length2(au, av), length2(bu, bv)]
  if (la < SAME || lb < SAME) return [[pu, pv] as P2]
  const half = Math.acos(clamp((au * bu + av * bv) / (la * lb), -1, 1)) / 2
  // A straight corner, or one doubling back: nothing to round.
  if (half > HALF_PI - 1e-4 || half < 1e-4) return [[pu, pv] as P2]
  const tangent = Math.min(radius / Math.tan(half), la / 2, lb / 2),
    round = tangent * Math.tan(half)
  const [su, sv] = [au / la + bu / lb, av / la + bv / lb],
    reach = round / Math.sin(half) / length2(su, sv)
  const centre: P2 = [pu + su * reach, pv + sv * reach]
  const start = Math.atan2(
    pv + (av / la) * tangent - centre[1],
    pu + (au / la) * tangent - centre[0],
  )
  const end = Math.atan2(pv + (bv / lb) * tangent - centre[1], pu + (bu / lb) * tangent - centre[0])
  return arcSamples(centre, round, start, wrap(end - start + PI, TAU) - PI, perQuarter)
}

/** `points` without a point on the one before it, nor a last on the first. */
function withoutRepeats(points: readonly P2[]) {
  const kept = points.filter((p, i) => {
    const q = points[(i + points.length - 1) % points.length]
    return i === 0 || length2(p[0] - q[0], p[1] - q[1]) > SAME
  })
  const [first, last] = [kept[0], kept[kept.length - 1]]
  if (kept.length > 1 && length2(first[0] - last[0], first[1] - last[1]) <= SAME) kept.pop()
  return kept
}

/**
 * A closed outline: corners, each rounded at its radius, and arcs sampled; the last joins the
 * first. `perQuarter` points sample a quarter turn.
 */
export function outline(pieces: readonly (Corner | Arc)[], perQuarter = PER_QUARTER): P2[] {
  const corners = pieces.flatMap((piece): Corner[] =>
    'centre' in piece
      ? arcSamples(piece.centre, piece.radius, piece.from, piece.to - piece.from, perQuarter)
      : [piece],
  )
  const count = corners.length
  return withoutRepeats(
    corners.flatMap((corner, i): P2[] =>
      corner[2]
        ? fillet(
            corners[(i + count - 1) % count],
            corner,
            corners[(i + 1) % count],
            corner[2],
            perQuarter,
          )
        : [[corner[0], corner[1]]],
    ),
  )
}

/** Twice the signed area of `points`: above 0 counterclockwise. */
const signedArea = (points: readonly P2[]) =>
  points.reduce((sum, [u, v], i) => {
    const [nu, nv] = points[(i + 1) % points.length]
    return sum + cross2(u, v, nu, nv)
  }, 0)

/** Whether `p` is in the counterclockwise triangle `a b c` or on its edges, and none of its corners. */
function within(p: P2, a: P2, b: P2, c: P2) {
  for (const corner of [a, b, c])
    if (length2(p[0] - corner[0], p[1] - corner[1]) <= SAME) return false
  return (
    cross2(b[0] - a[0], b[1] - a[1], p[0] - a[0], p[1] - a[1]) >= 0 &&
    cross2(c[0] - b[0], c[1] - b[1], p[0] - b[0], p[1] - b[1]) >= 0 &&
    cross2(a[0] - c[0], a[1] - c[1], p[0] - c[0], p[1] - c[1]) >= 0
  )
}

/**
 * The triangles of a simple counterclockwise polygon, three indices each, by clipping its ears: a
 * convex corner whose triangle holds no other corner. A corner on a straight line, or doubling
 * back, is dropped with no triangle.
 */
function earClip(points: readonly P2[]) {
  const left = points.map((_, i) => i),
    triangles: number[] = []
  let k = 0,
    stalled = 0
  while (left.length > 3) {
    k %= left.length
    const [before, here, after] = [
      left[(k + left.length - 1) % left.length],
      left[k],
      left[(k + 1) % left.length],
    ]
    const [a, b, c] = [points[before], points[here], points[after]]
    const turn = cross2(b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1])
    const flat = Math.abs(turn) <= NO_AREA
    const ear =
      flat ||
      (turn > 0 &&
        !left.some(
          (other) =>
            other !== before && other !== here && other !== after && within(points[other], a, b, c),
        ))
    // A polygon of no ear left, by rounding, is clipped anyway: never a loop without end.
    if (ear || ++stalled > left.length) {
      if (!flat) triangles.push(before, here, after)
      left.splice(k, 1)
      stalled = 0
    } else k++
  }
  if (left.length === 3) triangles.push(...left)
  return triangles
}

/** A plane outlines are drawn in: where `[0, 0]` is, its two axes, and the unit normal a slab
 *  grows along — any three directions square to each other. */
export interface Frame {
  origin: V3
  u: V3
  v: V3
  n: V3
}

/** The point `[u, v]` of `frame`, `depth` along its normal. */
export const pointIn = ({ origin, u, v, n }: Frame, [pu, pv]: P2, depth: number): V3 => [
  origin[0] + u[0] * pu + v[0] * pv + n[0] * depth,
  origin[1] + u[1] * pu + v[1] * pv + n[1] * depth,
  origin[2] + u[2] * pu + v[2] * pv + n[2] * depth,
]

/** A direction `[u, v]` of the plane plus `along` its normal, in space. */
const directionIn = ({ u, v, n }: Frame, [pu, pv]: P2, along: number): V3 => [
  u[0] * pu + v[0] * pv + n[0] * along,
  u[1] * pu + v[1] * pv + n[1] * along,
  u[2] * pu + v[2] * pv + n[2] * along,
]

/** How each corner of a counterclockwise ring turns: the outward normals of the edges into it and
 *  out of it, whether it is smooth (one normal, their mean) or a crease (each its own), and where
 *  it goes when the ring shrinks by `inset`. */
function turnsOf(ring: readonly P2[]) {
  const count = ring.length
  const edges = ring.map(([u, v], i): P2 => {
    const [nu, nv] = ring[(i + 1) % count],
      length = length2(nu - u, nv - v)
    return [(nv - v) / length, -(nu - u) / length]
  })
  return ring.map((p, i) => {
    const into = edges[(i + count - 1) % count],
      out = edges[i]
    const smooth = into[0] * out[0] + into[1] * out[1] >= CREASE
    const [su, sv] = [into[0] + out[0], into[1] + out[1]],
      length = length2(su, sv)
    const mean: P2 = length > SAME ? [su / length, sv / length] : out
    // A crease's corner moves along its bisector as far as keeps both edges `inset` in; a smooth
    // one along its normal, so that a rounded corner shrinks to its centre and no further.
    const reach = smooth ? 1 : 1 / Math.max(0.25, mean[0] * out[0] + mean[1] * out[1])
    const at = (inset: number): P2 => [
      p[0] - mean[0] * inset * reach,
      p[1] - mean[1] * inset * reach,
    ]
    return { into: smooth ? mean : into, out: smooth ? mean : out, smooth, at }
  })
}

/**
 * `points`, an outline in `frame`, pushed along the frame's normal from `near` to `far`: its two
 * flat faces and the walls between them, each rim rounded over a quarter circle of `round`'s radius
 * (0 sharp) in `steps` steps. The radii are smaller than the outline's own rounded corners, so
 * that a face shrinks without folding. A face is cut into triangles between its outline's corners
 * alone; or, with `bands`, into that many rings shrinking to its middle — vertices all over a
 * convex face, for a `warp` to bend it.
 */
export function slab(
  points: readonly P2[],
  frame: Frame,
  near: number,
  far: number,
  round: readonly [number, number] = [0, 0],
  steps = 3,
  bands = 0,
) {
  const ring = signedArea(points) < 0 ? [...points].reverse() : points
  const turns = turnsOf(ring),
    count = ring.length
  // Along the outline, metres: the walls' first texture coordinate.
  const along = ring.map((_, i) => i)
  for (let i = 1, s = 0; i < count; i++) {
    s += length2(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1])
    along[i] = s
  }
  // The rings of the walls, near to far: depth, how far the outline is shrunk, and the normal's
  // parts along the frame's normal and across, outward in the plane.
  const layers: { depth: number; inset: number; normal: number; outward: number }[] = []
  const [nearRound, farRound] = round
  if (nearRound > 0)
    for (let k = 0; k <= steps; k++) {
      const angle = (k / steps) * HALF_PI
      layers.push({
        depth: near + nearRound * (1 - Math.cos(angle)),
        inset: nearRound * (1 - Math.sin(angle)),
        normal: -Math.cos(angle),
        outward: Math.sin(angle),
      })
    }
  else layers.push({ depth: near, inset: 0, normal: 0, outward: 1 })
  if (farRound > 0)
    for (let k = steps; k >= 0; k--) {
      const angle = (k / steps) * HALF_PI
      layers.push({
        depth: far - farRound * (1 - Math.cos(angle)),
        inset: farRound * (1 - Math.sin(angle)),
        normal: Math.cos(angle),
        outward: Math.sin(angle),
      })
    }
  else layers.push({ depth: far, inset: 0, normal: 0, outward: 1 })

  const sheet = new Sheet()
  const rings = layers.map(({ depth, inset, normal, outward }) =>
    turns.map((turn, i) => {
      const at = pointIn(frame, turn.at(inset), depth),
        uv: P2 = [along[i], depth]
      const facing = (inPlane: P2) =>
        unit(directionIn(frame, [inPlane[0] * outward, inPlane[1] * outward], normal))
      const into = sheet.vertex(at, facing(turn.into), uv)
      return { into, out: turn.smooth ? into : sheet.vertex(at, facing(turn.out), uv) }
    }),
  )
  for (let l = 0; l + 1 < rings.length; l++)
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count
      sheet.quad(rings[l][i].out, rings[l][j].into, rings[l + 1][j].into, rings[l + 1][i].out)
    }
  // The two flat faces, on the first and last rings.
  for (const [layer, facing] of [
    [layers[0], -1],
    [layers[layers.length - 1], 1],
  ] as const) {
    const face = withoutRepeats(turns.map((turn) => turn.at(layer.inset)))
    const normal = unit(directionIn(frame, [0, 0], facing))
    const corner = (p: P2) => sheet.vertex(pointIn(frame, p, layer.depth), normal, p)
    if (bands > 0) fillBands(sheet, face, corner, bands)
    else {
      const corners = face.map(corner),
        triangles = earClip(face)
      for (let t = 0; t < triangles.length; t += 3)
        sheet.triangle(corners[triangles[t]], corners[triangles[t + 1]], corners[triangles[t + 2]])
    }
  }
  return sheet
}

/** A convex `face` filled with `bands` rings, each the outline shrunk toward its middle, the last
 *  a fan about it; `corner` makes each vertex. */
function fillBands(sheet: Sheet, face: readonly P2[], corner: (p: P2) => number, bands: number) {
  const middle: P2 = [
    face.reduce((sum, p) => sum + p[0], 0) / face.length,
    face.reduce((sum, p) => sum + p[1], 0) / face.length,
  ]
  const rings = Array.from({ length: bands }, (_, k) => {
    const keep = 1 - k / bands
    return face.map(([u, v]) =>
      corner([middle[0] + (u - middle[0]) * keep, middle[1] + (v - middle[1]) * keep]),
    )
  })
  const centre = corner(middle)
  for (let k = 0; k < bands; k++)
    for (let i = 0; i < face.length; i++) {
      const j = (i + 1) % face.length
      if (k + 1 < bands) sheet.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i])
      else sheet.triangle(rings[k][i], rings[k][j], centre)
    }
}

/** An axis a profile turns about: where its foot is, its unit direction, and the two unit
 *  directions square to it that its angle runs from and toward. */
export interface Axis {
  origin: V3
  axis: V3
  from: V3
  toward: V3
}

/**
 * `profile`, points `[radius, height]` along `axis`, turned about it from the angle `start` over
 * `sweep` in `segments` steps. A profile run counterclockwise in its plane (radius across, height
 * up) faces outward; a profile whose last point is its first is closed. Its normals are smooth but
 * at a crease of the profile.
 */
export function lathe(
  profile: readonly P2[],
  { origin, axis, from, toward }: Axis,
  segments: number,
  start = 0,
  sweep = TAU,
) {
  const last = profile.length - 1
  const closed = length2(profile[0][0] - profile[last][0], profile[0][1] - profile[last][1]) <= SAME
  const points = closed ? profile.slice(0, last) : profile
  const count = points.length
  const edges = points.map(([r, h], i): P2 | null => {
    if (!closed && i === count - 1) return null
    const [nr, nh] = points[(i + 1) % count],
      length = length2(nr - r, nh - h)
    return [(nh - h) / length, -(nr - r) / length]
  })
  const turns = points.map((_, i) => {
    const into = closed || i > 0 ? edges[(i + count - 1) % count] : null,
      out = edges[i]
    if (!into || !out) return { into: (into ?? out)!, out: (out ?? into)!, smooth: true }
    const smooth = into[0] * out[0] + into[1] * out[1] >= CREASE
    const [sr, sh] = [into[0] + out[0], into[1] + out[1]],
      length = length2(sr, sh)
    const mean: P2 = length > SAME ? [sr / length, sh / length] : out
    return { into: smooth ? mean : into, out: smooth ? mean : out, smooth }
  })
  // Along the profile, metres: the second texture coordinate.
  const along = points.map(() => 0)
  for (let i = 1; i < count; i++)
    along[i] =
      along[i - 1] + length2(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])

  const sheet = new Sheet()
  const rings = Array.from({ length: segments + 1 }, (_, j) => {
    const angle = start + (sweep * j) / segments
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    const out: V3 = [
      from[0] * c + toward[0] * s,
      from[1] * c + toward[1] * s,
      from[2] * c + toward[2] * s,
    ]
    const point = ([r, h]: P2): V3 => [
      origin[0] + axis[0] * h + out[0] * r,
      origin[1] + axis[1] * h + out[1] * r,
      origin[2] + axis[2] * h + out[2] * r,
    ]
    const facing = ([nr, nh]: P2) =>
      unit([axis[0] * nh + out[0] * nr, axis[1] * nh + out[1] * nr, axis[2] * nh + out[2] * nr])
    return points.map((p, i) => {
      const uv: P2 = [j / segments, along[i]]
      const into = sheet.vertex(point(p), facing(turns[i].into), uv)
      return {
        into,
        out: turns[i].smooth ? into : sheet.vertex(point(p), facing(turns[i].out), uv),
      }
    })
  })
  const edgeCount = closed ? count : count - 1
  for (let j = 0; j < segments; j++)
    for (let i = 0; i < edgeCount; i++) {
      const k = (i + 1) % count
      sheet.quad(rings[j][i].out, rings[j][k].into, rings[j + 1][k].into, rings[j + 1][i].out)
    }
  return sheet
}

/** The frame of the body's own axes about `origin`: x across, y up, z the slab's depth. */
const axesAt = (origin: V3): Frame => ({ origin, u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] })

/** A box of `size` about `centre`, every edge rounded at `radius`, in `steps` steps a quarter. */
export function roundedBox(size: V3, centre: V3, radius: number, steps = 2) {
  const [hu, hv, hn] = size.map((side) => side / 2)
  const round = Math.min(radius, hu, hv, hn)
  const corners: Corner[] = [
    [-hu, -hv, round],
    [hu, -hv, round],
    [hu, hv, round],
    [-hu, hv, round],
  ]
  return slab(outline(corners, steps), axesAt(centre), -hn, hn, [round, round], steps)
}
