import { RAD2DEG } from '#engine/packages/math/src/constants.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { plainLength3 } from '#engine/packages/math/src/vector/vector.ts'
import { ease } from '../kit/opening.ts'

export type Triple = [number, number, number]
export type Six = [number, number, number, number, number, number]
/** A signed distance: metres from a point to a surface, below 0 inside. */
export type Distance = (x: number, y: number, z: number) => number

// THE BUST: a wig maker's head, smooth but for the ridge of its nose, on a mannequin's
// shoulders, sculpted as a signed distance (ellipsoids and capsules blended into one another)
// and meshed here into triangles. The same distance is what the hair grows over and is kept
// off.
export function ellipsoid(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
) {
  const px = (x - cx) / rx,
    py = (y - cy) / ry,
    pz = (z - cz) / rz
  const k0 = plainLength3(px, py, pz),
    k1 = plainLength3(px / rx, py / ry, pz / rz)
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz)
}
function capsule(
  x: number,
  y: number,
  z: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number,
) {
  const px = x - ax,
    py = y - ay,
    pz = z - az,
    dx = bx - ax,
    dy = by - ay,
    dz = bz - az
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1)
  return plainLength3(px - dx * h, py - dy * h, pz - dz * h) - r
}
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
// The head is sculpted at a smaller size and scaled up by `HEAD` about the top of the neck.
export const HEAD = 1.1
const NECK = 0.42
export const scaled = (y: number) => NECK + (y - NECK) * HEAD
function head(x: number, y: number, z: number) {
  const hx = x / HEAD,
    hy = NECK + (y - NECK) / HEAD,
    hz = z / HEAD
  // Away from the head a sphere round it is distance enough: its features are not worked out.
  const far = plainLength3(hx, hy - 0.49, hz + 0.003) - 0.14
  if (far > 0.03) return far * HEAD
  let d = smin(
    ellipsoid(hx, hy, hz, 0, 0.518, -0.016, 0.076, 0.09, 0.098),
    ellipsoid(hx, hy, hz, 0, 0.452, 0.016, 0.06, 0.07, 0.072),
    0.03,
  )
  d = smin(d, ellipsoid(hx, hy, hz, 0, 0.398, 0.042, 0.027, 0.02, 0.025), 0.02) // chin
  d = smin(d, capsule(hx, hy, hz, 0, 0.497, 0.08, 0, 0.463, 0.097, 0.01), 0.016) // nose
  return d * HEAD
}
function body(x: number, y: number, z: number) {
  const ax = Math.abs(x)
  const far = Math.max(ax - 0.21, y - 0.5, Math.abs(z + 0.012) - 0.11)
  if (far > 0.03) return far
  const neck = smin(
    capsule(x, y, z, 0, 0.28, -0.024, 0, 0.445, -0.006, 0.05),
    capsule(ax, y, z, 0.02, 0.31, -0.03, 0.125, 0.252, -0.025, 0.04),
    0.04,
  )
  const torso = smin(
    capsule(ax, y, z, 0.05, 0.235, -0.02, 0.145, 0.232, -0.02, 0.058),
    ellipsoid(x, y, z, 0, 0.14, -0.012, 0.17, 0.13, 0.092),
    0.06,
  )
  return smin(neck, torso, 0.05)
}
export const bust: Distance = (x, y, z) =>
  smax(smin(head(x, y, z), body(x, y, z), 0.025), 0.07 - y, 0.01)
// The skull, centre and radii, the roots are spread over.
export const SKULL: Six = [0, scaled(0.518), -0.016 * HEAD, 0.076 * HEAD, 0.09 * HEAD, 0.098 * HEAD]
/** A point's direction from the skull's centre, in its radii: a length of 1 on the skull. */
export const fromSkull = ([x, y, z]: Triple): Triple => [
  (x - SKULL[0]) / SKULL[3],
  (y - SKULL[1]) / SKULL[4],
  (z - SKULL[2]) / SKULL[5],
]
export const gradient = (
  sdf: Distance,
  x: number,
  y: number,
  z: number,
  out: Triple,
  here = sdf(x, y, z),
) => {
  const e = 2e-4
  const gx = sdf(x + e, y, z) - here,
    gy = sdf(x, y + e, z) - here,
    gz = sdf(x, y, z + e) - here
  const l = plainLength3(gx, gy, gz) || 1
  out[0] = gx / l
  out[1] = gy / l
  out[2] = gz / l
  return out
}

// Surface nets: the distance sampled on a 5 mm grid, a vertex in each cell the surface
// crosses (the mean of where it crosses the cell's edges), a quad across each edge it crosses.
// The distance is read first on a grid twice as coarse: a point of the fine grid that the
// coarse reading puts more than three cells from the surface takes that reading, for only its
// sign counts there. A quarter of the readings, and the page's first image comes sooner.
function meshOf(sdf: Distance, [x0, y0, z0]: Triple, [x1, y1, z1]: Triple, h: number) {
  const nx = Math.round((x1 - x0) / h) + 1,
    ny = Math.round((y1 - y0) / h) + 1,
    nz = Math.round((z1 - z0) / h) + 1
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const mx = (nx >> 1) + 1,
    my = (ny >> 1) + 1,
    mz = (nz >> 1) + 1
  const coarse = new Float32Array(mx * my * mz)
  for (let k = 0, o = 0; k < mz; k++)
    for (let j = 0; j < my; j++)
      for (let i = 0; i < mx; i++) coarse[o++] = sdf(x0 + 2 * i * h, y0 + 2 * j * h, z0 + 2 * k * h)
  const field = new Float32Array(nx * ny * nz),
    band = 3 * h
  for (let k = 0, o = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, o++) {
        const guess = coarse[(i >> 1) + mx * ((j >> 1) + my * (k >> 1))]
        field[o] = Math.abs(guess) > band ? guess : sdf(x0 + i * h, y0 + j * h, z0 + k * h)
      }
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
    v = new Float32Array(8),
    n: Triple = [0, 0, 0]
  const positions: number[] = [],
    normals: number[] = [],
    index: number[] = []
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0
        for (let c = 0; c < 8; c++)
          if ((v[c] = field[at(i + CORNER[c][0], j + CORNER[c][1], k + CORNER[c][2])]) < 0) inside++
        if (inside === 0 || inside === 8) continue
        let sx = 0,
          sy = 0,
          sz = 0,
          count = 0
        for (const [a, b] of EDGE) {
          if (v[a] < 0 === v[b] < 0) continue
          const t = v[a] / (v[a] - v[b])
          sx += CORNER[a][0] + (CORNER[b][0] - CORNER[a][0]) * t
          sy += CORNER[a][1] + (CORNER[b][1] - CORNER[a][1]) * t
          sz += CORNER[a][2] + (CORNER[b][2] - CORNER[a][2]) * t
          count++
        }
        const px = x0 + (i + sx / count) * h,
          py = y0 + (j + sy / count) * h,
          pz = z0 + (k + sz / count) * h
        cell[at(i, j, k)] = positions.length / 3
        positions.push(px, py, pz)
        normals.push(...gradient(sdf, px, py, pz, n))
      }
  const quad = (inside: boolean, a: number, b: number, c: number, d: number) =>
    inside ? index.push(a, b, c, a, c, d) : index.push(a, c, b, a, d, c)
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
  return { positions, normals, index }
}

// How high the hairline stands, as the height of a direction from the skull's centre, by the
// direction's angle from the front: the forehead, the temples, over the ears, the nape.
const HAIRLINE: [number, number][] = [
  [0, 0.5],
  [30, 0.44],
  [55, 0.3],
  [80, 0.15],
  [95, 0.1],
  [115, -0.06],
  [140, -0.36],
  [180, -0.56],
]
export function hairline(angle: number) {
  for (let k = 1; k < HAIRLINE.length; k++)
    if (angle <= HAIRLINE[k][0]) {
      const [[a0, h0], [a1, h1]] = [HAIRLINE[k - 1], HAIRLINE[k]]
      return h0 + ((h1 - h0) * (angle - a0)) / (a1 - a0)
    }
  return HAIRLINE[HAIRLINE.length - 1][1]
}

/** 0 at `a`, 1 at `b`, slow at both ends. */
export const smooth = (a: number, b: number, x: number) => ease.smooth((x - a) / (b - a))

/** The bust as triangles, and how much of the hair's colour its scalp takes at each vertex, 0 to 1:
 *  the scalp is painted under the hair (as a game's hair sits on a painted scalp), so that no gap
 *  shows the mannequin's white. */
export function sculptBust() {
  const { positions, normals, index } = meshOf(
    bust,
    [-0.25, 0.06, -0.15],
    [0.25, 0.66, 0.16],
    0.005,
  )
  const scalp = new Float32Array(positions.length / 3)
  for (let v = 0; v < scalp.length; v++) {
    const [dx, dy, dz] = fromSkull([positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]])
    const l = plainLength3(dx, dy, dz)
    const angle = Math.abs(Math.atan2(dx, dz)) * RAD2DEG
    scalp[v] = smooth(hairline(angle) - 0.02, hairline(angle) + 0.06, dy / l) * smooth(1.25, 1.1, l)
  }
  return { positions, normals, index, scalp }
}
