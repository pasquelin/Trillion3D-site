import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { RAD2DEG, TAU } from '#engine/packages/math/src/constants.ts'
import { ceilDiv } from '#engine/packages/math/src/scalar/integers.ts'
import { saturate } from '#engine/packages/math/src/scalar/reals.ts'
import { sineHash } from '../../../site/examples/kit/random.ts'
import { randomStream, snap, type Vec3 } from './random.ts'

/**
 * `a-head-of-hair`: a mannequin's bust, a wig maker's smooth head on its shoulders, and its long, wavy
 * hair as real strands, written as one USD text layer — a `Mesh` for the bust, a `BasisCurves` for the
 * groom — that the compiler cuts into clusters and into the strands of `hairStrands.bin`. The bust is a
 * signed distance (ellipsoids and capsules blended) meshed by surface nets; the hair is grown over it:
 * guides combed from a side parting and stepped down under gravity, held off the bust and draped over the
 * shoulders, waved by the height lock by lock; each guide then spreads into a clump of strands that gather
 * at their tips; short fine hairs along the hairline, group 1, edge it. The page `hair-cards.html` grows
 * the same groom in the page and draws its guides as cards.
 */

const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z)
function ellipsoid(x: number, y: number, z: number, c: Vec3, r: Vec3) {
  const px = (x - c[0]) / r[0],
    py = (y - c[1]) / r[1],
    pz = (z - c[2]) / r[2]
  const k0 = len(px, py, pz),
    k1 = len(px / r[0], py / r[1], pz / r[2])
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r)
}
function capsule(x: number, y: number, z: number, a: Vec3, b: Vec3, r: number) {
  const px = x - a[0],
    py = y - a[1],
    pz = z - a[2],
    dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2]
  const h = saturate((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz))
  return len(px - dx * h, py - dy * h, pz - dz * h) - r
}
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
const smooth = (a: number, b: number, x: number) => {
  const t = saturate((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

/** The head is sculpted at a smaller size and scaled up by `HEAD` about the top of the neck, `NECK`
 *  metres up. */
const HEAD = 1.1,
  NECK = 0.42
/** A point of the sculpted head's size `[x, y, z]` where it lies on the scaled head. */
const scaled = ([x, y, z]: Vec3): Vec3 => [x * HEAD, NECK + (y - NECK) * HEAD, z * HEAD]
/** The sculpted skull's centre and radii. */
const SKULL: [Vec3, Vec3] = [
  [0, 0.518, -0.016],
  [0.076, 0.09, 0.098],
]
/** The skull on the scaled head: its centre and its radii, which the roots are spread over. */
const SKULL_CENTRE = scaled(SKULL[0]),
  SKULL_RADII = SKULL[1].map((r) => r * HEAD) as unknown as Vec3

/** The head, a wig maker's: the skull and the jaw, the chin and the ridge of the nose, smooth
 *  elsewhere, sculpted at its smaller size and scaled. */
function head(x: number, y: number, z: number) {
  const hx = x / HEAD,
    hy = NECK + (y - NECK) / HEAD,
    hz = z / HEAD
  const far = len(hx, hy - 0.49, hz + 0.003) - 0.14
  if (far > 0.03) return far * HEAD
  let d = smin(
    ellipsoid(hx, hy, hz, SKULL[0], SKULL[1]),
    ellipsoid(hx, hy, hz, [0, 0.452, 0.016], [0.06, 0.07, 0.072]),
    0.03,
  )
  d = smin(d, ellipsoid(hx, hy, hz, [0, 0.398, 0.042], [0.027, 0.02, 0.025]), 0.02)
  d = smin(d, capsule(hx, hy, hz, [0, 0.497, 0.08], [0, 0.463, 0.097], 0.01), 0.016)
  return d * HEAD
}
/** The neck, the shoulders and the chest, cut flat 7 cm above the plinth. */
function body(x: number, y: number, z: number) {
  const ax = Math.abs(x)
  const far = Math.max(ax - 0.21, y - 0.5, Math.abs(z + 0.012) - 0.11)
  if (far > 0.03) return far
  const neck = smin(
    capsule(x, y, z, [0, 0.28, -0.024], [0, 0.445, -0.006], 0.05),
    capsule(ax, y, z, [0.02, 0.31, -0.03], [0.125, 0.252, -0.025], 0.04),
    0.04,
  )
  const torso = smin(
    capsule(ax, y, z, [0.05, 0.235, -0.02], [0.145, 0.232, -0.02], 0.058),
    ellipsoid(x, y, z, [0, 0.14, -0.012], [0.17, 0.13, 0.092]),
    0.06,
  )
  return smin(neck, torso, 0.05)
}
const bust = (x: number, y: number, z: number) =>
  smax(smin(head(x, y, z), body(x, y, z), 0.025), 0.07 - y, 0.01)
/** A volume in front of the face that the hair is kept out of, as a comb would keep it. */
const FACE_CENTRE = scaled([0, 0.44, 0.075]),
  FACE_RADII: Vec3 = [0.07 * HEAD, 0.11 * HEAD, 0.065 * HEAD]
const keptOff = (x: number, y: number, z: number) =>
  Math.min(bust(x, y, z), ellipsoid(x, y, z, FACE_CENTRE, FACE_RADII))

type Distance = (x: number, y: number, z: number) => number
/** The unit gradient of `sdf` at a point, by forward differences from its value `here` there. */
function gradient(sdf: Distance, x: number, y: number, z: number, here = sdf(x, y, z)): Vec3 {
  const e = 2e-4
  const gx = sdf(x + e, y, z) - here,
    gy = sdf(x, y + e, z) - here,
    gz = sdf(x, y, z + e) - here
  const l = len(gx, gy, gz) || 1
  return [gx / l, gy / l, gz / l]
}

/** Surface nets of `sdf` over the box `low`–`high` on a grid of `h`: a vertex in each cell the surface
 *  crosses, at the mean of where it crosses the cell's edges, and two triangles across each edge it
 *  crosses, wound outward. */
function surfaceNets(sdf: Distance, low: Vec3, high: Vec3, h: number) {
  const [nx, ny, nz] = [0, 1, 2].map((axis) => Math.round((high[axis] - low[axis]) / h) + 1)
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const field = new Float64Array(nx * ny * nz)
  for (let k = 0, o = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) field[o++] = sdf(low[0] + i * h, low[1] + j * h, low[2] + k * h)
  const CORNER = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
  ]
  const EDGE = [
    [0, 1],
    [2, 3],
    [4, 5],
    [6, 7],
    [0, 2],
    [1, 3],
    [4, 6],
    [5, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ]
  const cell = new Int32Array(nx * ny * nz).fill(-1),
    v = new Float64Array(8)
  const points: number[] = [],
    indices: number[] = []
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0
        for (let c = 0; c < 8; c++)
          if ((v[c] = field[at(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2])]) < 0) inside++
        if (inside === 0 || inside === 8) continue
        const sum = [0, 0, 0]
        let count = 0
        for (const [a, b] of EDGE) {
          if (v[a] < 0 === v[b] < 0) continue
          const t = v[a] / (v[a] - v[b])
          for (let axis = 0; axis < 3; axis++)
            sum[axis] += CORNER[a][axis] + (CORNER[b][axis] - CORNER[a][axis]) * t
          count++
        }
        cell[at(i, j, k)] = points.length / 3
        points.push(
          low[0] + (i + sum[0] / count) * h,
          low[1] + (j + sum[1] / count) * h,
          low[2] + (k + sum[2] / count) * h,
        )
      }
  const quad = (inside: boolean, a: number, b: number, c: number, d: number) =>
    inside ? indices.push(a, b, c, a, c, d) : indices.push(a, c, b, a, d, c)
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const here = field[at(i, j, k)] < 0
        if (here !== field[at(i + 1, j, k)] < 0)
          quad(
            here,
            cell[at(i, j - 1, k - 1)],
            cell[at(i, j, k - 1)],
            cell[at(i, j, k)],
            cell[at(i, j - 1, k)],
          )
        if (here !== field[at(i, j + 1, k)] < 0)
          quad(
            here,
            cell[at(i - 1, j, k - 1)],
            cell[at(i - 1, j, k)],
            cell[at(i, j, k)],
            cell[at(i, j, k - 1)],
          )
        if (here !== field[at(i, j, k + 1)] < 0)
          quad(
            here,
            cell[at(i - 1, j - 1, k)],
            cell[at(i, j - 1, k)],
            cell[at(i, j, k)],
            cell[at(i - 1, j, k)],
          )
      }
  return { points, indices }
}

/** How high the hairline stands, as the height of a direction from the skull's centre, by the
 *  direction's angle from the front in degrees: the forehead, the temples, over the ears, the nape. */
const HAIRLINE = [
  [0, 0.5],
  [30, 0.44],
  [55, 0.3],
  [80, 0.15],
  [95, 0.1],
  [115, -0.06],
  [140, -0.36],
  [180, -0.56],
]
function hairline(angle: number) {
  for (let k = 1; k < HAIRLINE.length; k++)
    if (angle <= HAIRLINE[k][0]) {
      const [[a0, h0], [a1, h1]] = [HAIRLINE[k - 1], HAIRLINE[k]]
      return h0 + ((h1 - h0) * (angle - a0)) / (a1 - a0)
    }
  return HAIRLINE[HAIRLINE.length - 1][1]
}

/** Roots spread evenly over a sphere (a Fibonacci spiral) of `count` points turned by `offset`,
 *  placed on the skull, pulled onto the bust and kept between `below` and `above` the hairline. */
function roots(count: number, offset: number, below = 0, above = Infinity) {
  const found: { root: Vec3; normal: Vec3 }[] = [],
    golden = Math.PI * (3 - Math.sqrt(5))
  for (let k = 0; k < count; k++) {
    const y = 1 - (2 * (k + 0.5)) / count,
      r = Math.sqrt(1 - y * y),
      a = golden * k + offset
    const d: Vec3 = [Math.cos(a) * r, y, Math.sin(a) * r]
    const line = hairline(Math.abs(Math.atan2(d[0], d[2])) * RAD2DEG)
    if (d[1] < line + below || d[1] > line + above) continue
    let p: Vec3 = [0, 1, 2].map(
      (axis) => SKULL_CENTRE[axis] + d[axis] * SKULL_RADII[axis],
    ) as unknown as Vec3
    for (let it = 0; it < 6; it++) {
      const s = bust(...p),
        n = gradient(bust, ...p, s)
      p = [p[0] - n[0] * s, p[1] - n[1] * s, p[2] - n[2] * s]
    }
    found.push({ root: p, normal: gradient(bust, ...p) })
  }
  return found
}

/** The step a guide is grown by, in metres, and how fast gravity turns it. */
const STEP = 0.0125,
  GRAVITY = 16
/** Where the parting runs, on the model's left. */
const PART = 0.022

/** A guide grown from `root` for `length` metres, kept `offset` off the bust: its points and the
 *  direction away from the bust at each. Combed away from the parting on the crown and off the
 *  forehead, back from the crown's whorl, down everywhere else; held to the head while its surface
 *  faces up or out and let fall where it turns under; below the jaw behind the shoulders, but a
 *  lock from the front of the heavy side, which sweeps forward over its shoulder, the sweep turning a
 *  strand so far and no further. On the body below the head a guide loses its run sideways and drapes
 *  over the shoulder rather than sliding along it, and once it hangs free there gravity is doubled, so
 *  that it falls rather than standing out in the air. */
function grow(root: Vec3, normal: Vec3, length: number, offset: number) {
  const [x, , z] = root
  const up = normal[1],
    front = Math.max(0, normal[2]),
    away = x > PART ? 1 : -1
  const top = smooth(0.3, 0.85, up),
    brow = smooth(0.15, 0.5, front),
    crown = smooth(-0.05, -0.4, normal[2]) * top
  let fx = away * (0.15 + 0.85 * top + brow) * (1 - 0.7 * crown),
    fy = top - 1 - 0.2 * brow,
    fz = -0.2 - 0.7 * brow - crown
  const along = fx * normal[0] + fy * normal[1] + fz * normal[2]
  fx -= normal[0] * along
  fy -= normal[1] * along
  fz -= normal[2] * along
  let l = len(fx, fy, fz)
  let dx = fx / l + normal[0] * 0.04,
    dy = fy / l + normal[1] * 0.04,
    dz = fz / l + normal[2] * 0.04
  const sweep = away < 0 && z > 0 ? 5 : -7
  const spine: Vec3[] = [root],
    out: Vec3[] = [normal]
  let [px, py, pz] = root,
    free = false
  const steps = ceilDiv(length, STEP)
  for (let s = 1; s <= steps; s++) {
    dy -= GRAVITY * STEP * (free && py < 0.4 ? 2 : 1)
    if (sweep < 0 ? pz > -0.1 && dz > -0.5 : pz < 0.08 && dz < 0.5)
      dz += sweep * STEP * smooth(0.5, 0.42, py)
    l = len(dx, dy, dz)
    let qx = px + (dx / l) * STEP,
      qy = py + (dy / l) * STEP,
      qz = pz + (dz / l) * STEP
    const d = keptOff(qx, qy, qz),
      n = gradient(keptOff, qx, qy, qz, d)
    const hold =
      d < offset
        ? offset - d
        : d < offset + 0.03 && s * STEP < 0.25
          ? 0.6 * (offset - d) * smooth(-0.45, 0.05, n[1])
          : 0
    qx += n[0] * hold
    qy += n[1] * hold
    qz += n[2] * hold
    dx = qx - px
    dy = qy - py
    dz = qz - pz
    if (d < offset && py < 0.4) dx *= 0.4
    l = len(dx, dy, dz)
    dx /= l
    dy /= l
    dz /= l
    px += dx * STEP
    py += dy * STEP
    pz += dz * STEP
    free = d > offset + 0.015
    spine.push([px, py, pz])
    out.push(n)
  }
  return { spine, out }
}

/** The points of `line` that Ramer–Douglas–Peucker keeps within `tolerance` metres of it. */
function simplified(line: readonly Vec3[], tolerance: number): Vec3[] {
  const keep = new Uint8Array(line.length)
  keep[0] = keep[line.length - 1] = 1
  const stack: [number, number][] = [[0, line.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const [ax, ay, az] = line[first],
      [bx, by, bz] = line[last]
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      span = dx * dx + dy * dy + dz * dz || 1
    let worst = -1,
      far = tolerance
    for (let k = first + 1; k < last; k++) {
      const [px, py, pz] = line[k]
      const t = saturate(((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / span)
      const off = len(px - ax - dx * t, py - ay - dy * t, pz - az - dz * t)
      if (off > far) {
        far = off
        worst = k
      }
    }
    if (worst < 0) continue
    keep[worst] = 1
    stack.push([first, worst], [worst, last])
  }
  return line.filter((_, k) => keep[k])
}

/** The layers of guides: how many points of the root spiral each spreads, the offset off the scalp, the
 *  width of the clump it gathers, and its length. */
const LAYERS = [
  { count: 1700, offset: 0.003, width: 0.024, length: 0.4 },
  { count: 1450, offset: 0.007, width: 0.02, length: 0.42 },
  { count: 1150, offset: 0.011, width: 0.017, length: 0.44 },
]
/** The strands each guide spreads into, and the width of a strand, in metres. */
const STRANDS_PER_GUIDE = 24,
  STRAND_WIDTH = 0.00009

/** A number in [0, 1) drawn for the lock `root` grows in — the patch of scalp about two centimetres
 *  across that holds it, by the root's direction from the skull's centre in steps of 0.2 round the
 *  head and 0.2 up it —, the same for every guide of that lock; `k` draws another. */
function lockOf(root: Vec3, k: number) {
  const [dx, dy, dz] = [0, 1, 2].map(
    (axis) => (root[axis] - SKULL_CENTRE[axis]) / SKULL_RADII[axis],
  )
  const round = Math.round(Math.atan2(dx, dz) / 0.2),
    up = Math.round(dy / len(dx, dy, dz) / 0.2)
  return sineHash(round * 16 + up, k)
}

/** The strands of the groom, each its points, its width in metres and its group. */
function groom() {
  const random = randomStream(7)
  const strands: { points: Vec3[]; width: number; group: number }[] = []
  LAYERS.forEach((layer, rank) => {
    for (const { root, normal } of roots(layer.count, rank * 0.7)) {
      const { spine: grown, out } = grow(
        root,
        normal,
        layer.length * random.uniform(0.88, 1.12),
        layer.offset + random.uniform(0, 0.003),
      )
      // Waves set in the hair by the height, not at all on the crown and fully from the jaw down,
      // kept off the bust. Each lock waves at a phase and a period of its own, each guide of it a
      // little out of step, so that the hair waves in locks rather than as one corrugated sheet.
      const phase = (lockOf(root, 1) - 0.5) * 3 + random.uniform(-0.2, 0.2),
        lift = random.uniform(0.006, 0.009),
        period = 0.07 * (0.8 + 0.4 * lockOf(root, 2))
      const spine = grown.map(([x, y, z], s): Vec3 => {
        const n = out[s]
        const a =
          lift *
          smooth(0.06, 0.2, s * STEP) *
          smooth(0.52, 0.4, y) *
          Math.sin((y * TAU) / period + phase)
        const p: Vec3 = [x + n[0] * a, y + n[1] * a, z + n[2] * a]
        const d = keptOff(...p)
        return d < 0.002
          ? [p[0] + n[0] * (0.002 - d), p[1] + n[1] * (0.002 - d), p[2] + n[2] * (0.002 - d)]
          : p
      })
      // The frame along the guide: across the clump (on the hair's surface) and away from the head.
      const frames = spine.map(([x, y, z], s) => {
        const [ax, ay, az] = spine[Math.min(s + 1, spine.length - 1)],
          [bx, by, bz] = spine[Math.max(s - 1, 0)],
          n = out[s]
        let tx = ax - bx,
          ty = ay - by,
          tz = az - bz
        let l = len(tx, ty, tz)
        tx /= l
        ty /= l
        tz /= l
        let cx = ty * n[2] - tz * n[1],
          cy = tz * n[0] - tx * n[2],
          cz = tx * n[1] - ty * n[0]
        l = len(cx, cy, cz) || 1
        cx /= l
        cy /= l
        cz /= l
        const across: Vec3 = [cx, cy, cz],
          off: Vec3 = [cy * tz - cz * ty, cz * tx - cx * tz, cx * ty - cy * tx]
        return {
          at: [x, y, z] as Vec3,
          across,
          off:
            off[0] * n[0] + off[1] * n[1] + off[2] * n[2] < 0
              ? (off.map((v) => -v) as unknown as Vec3)
              : off,
        }
      })
      for (let k = 0; k < STRANDS_PER_GUIDE; k++) {
        // A strand of the clump: its place across the clump (the middle 80% of the guide's card) and its
        // depth in the layer, which shrink toward the tip as the clump gathers, a slow wander of its own,
        // and an uneven end.
        const u = random.uniform(-0.4, 0.4) * layer.width,
          v = random.uniform(-0.002, 0.003),
          gather = random.uniform(0.3, 0.75),
          end = 0.7 + 0.3 * Math.sqrt(random.next())
        const flyaway = random.next() < 0.02 ? 0.004 : 0.0009
        const wander = [
          random.uniform(0.6, 1.6),
          random.uniform(0, TAU),
          random.uniform(0.6, 1.6),
          random.uniform(0, TAU),
        ]
        const last = Math.max(2, Math.round((frames.length - 1) * end))
        const points: Vec3[] = []
        for (let s = 0; s <= last; s++) {
          const t = s / (frames.length - 1),
            { at, across, off } = frames[s]
          const shrink = 1 - gather * smooth(0.2, 1, t)
          const a = u * shrink + flyaway * t * Math.sin(t * wander[0] * TAU + wander[1]),
            b = v * shrink + flyaway * t * Math.sin(t * wander[2] * TAU + wander[3])
          points.push([
            at[0] + across[0] * a + off[0] * b,
            at[1] + across[1] * a + off[1] * b,
            at[2] + across[2] * a + off[2] * b,
          ])
        }
        strands.push({
          points: simplified(points, 0.0002),
          width: STRAND_WIDTH * random.uniform(0.8, 1.2),
          group: 0,
        })
      }
    }
  })
  // Short fine hairs in a band along the hairline, lifted and wandering: the second group.
  for (const { root, normal } of roots(9000, 0.3, -0.03, 0.04)) {
    const { spine } = grow(root, normal, random.uniform(0.015, 0.045), 0.002)
    const wobble = random.direction(),
      points = spine.map(([x, y, z], s): Vec3 => {
        const t = s / (spine.length - 1)
        return [
          x + (normal[0] * 0.6 + wobble[0]) * 0.004 * t,
          y + (normal[1] * 0.6 + wobble[1]) * 0.004 * t,
          z + (normal[2] * 0.6 + wobble[2]) * 0.004 * t,
        ]
      })
    strands.push({ points, width: STRAND_WIDTH * 0.6, group: 1 })
  }
  return strands
}

/** The layer is written in tenths of a millimetre: every coordinate a whole number. */
const UNIT = 0.0001
const whole = (metres: number) => Math.round(snap(metres / UNIT)) + 0
const triple = ([x, y, z]: Vec3) => `(${whole(x)},${whole(y)},${whole(z)})`

/** Writes `head-of-hair.usda` into `directory`. */
export async function writeHeadOfHair(directory: string) {
  const net = surfaceNets(bust, [-0.25, 0.06, -0.15], [0.25, 0.66, 0.16], 0.005)
  const bustPoints: string[] = []
  for (let k = 0; k < net.points.length; k += 3)
    bustPoints.push(triple([net.points[k], net.points[k + 1], net.points[k + 2]]))
  const strands = groom()
  const curvePoints = strands.flatMap(({ points }) => points.map(triple))
  const widths = strands.map(({ width }) => String(Math.round(snap(width / UNIT) * 100) / 100))
  const layer = `#usda 1.0
(
    defaultPrim = "HeadOfHair"
    metersPerUnit = ${UNIT}
    upAxis = "Y"
    doc = "A mannequin's bust and its long hair, grown in code for the Trillion3D examples (scripts/docs/examples/head-of-hair.ts). Self-made, CC0."
)

def Xform "HeadOfHair"
{
    def Scope "Materials"
    {
        def Material "Mannequin"
        {
            token outputs:surface.connect = </HeadOfHair/Materials/Mannequin/Surface.outputs:surface>
            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = (0.69, 0.66, 0.6)
                float inputs:roughness = 0.55
                float inputs:metallic = 0
                token outputs:surface
            }
        }
    }
    def Mesh "Bust"
    {
        uniform bool doubleSided = 0
        rel material:binding = </HeadOfHair/Materials/Mannequin>
        int[] faceVertexCounts = [${Array(net.indices.length / 3)
          .fill(3)
          .join(',')}]
        int[] faceVertexIndices = [${net.indices.join(',')}]
        point3f[] points = [${bustPoints.join(',')}]
        uniform token subdivisionScheme = "none"
    }
    def BasisCurves "Hair"
    {
        uniform token type = "linear"
        int[] curveVertexCounts = [${strands.map(({ points }) => points.length).join(',')}]
        point3f[] points = [${curvePoints.join(',')}]
        float[] widths = [${widths.join(',')}] (
            interpolation = "uniform"
        )
        int[] primvars:groom_group_id = [${strands.map(({ group }) => group).join(',')}] (
            interpolation = "uniform"
        )
    }
}
`
  await writeFile(resolve(directory, 'head-of-hair.usda'), layer)
}
