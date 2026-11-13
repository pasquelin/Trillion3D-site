import { TAU } from '#engine/packages/math/src/constants.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { SceneGltf } from './gltf-scene.ts'
import { solid, type Mesh } from './mesh.ts'
import { randomStream } from './random.ts'

/**
 * `two-materials-one-mesh`: a potter's vase dipped in glaze, as ONE glTF mesh of TWO primitives —
 * the glazed upper body and the bare clay below the glaze line, each its own material — the way a
 * mesh carries material sections (Unreal's material slots, three.js's geometry groups). The vase is
 * turned from a profile; one row of its vertices runs along the glaze's edge — a line two thirds up
 * the body, ten drips run down it, each with a round end — so that the two primitives meet exactly
 * there. Each primitive holds the vertices of its own triangles only, the row of the cut written in
 * both, at the same places with the same normals: the surface is smooth across the cut, and the cut
 * is seen only where the materials change. A round table stands under it, a mesh of its own.
 */

/** The vase's profile: radius and height in metres, foot to lip, then down the inside of the neck. */
const PROFILE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.085, 0],
  [0.095, 0.006],
  [0.092, 0.018],
  [0.1, 0.035],
  [0.13, 0.07],
  [0.16, 0.12],
  [0.182, 0.18],
  [0.19, 0.24],
  [0.186, 0.3],
  [0.17, 0.355],
  [0.145, 0.4],
  [0.118, 0.44],
  [0.098, 0.48],
  [0.09, 0.52],
  [0.094, 0.555],
  [0.108, 0.58],
  [0.116, 0.592],
  [0.112, 0.6],
  [0.098, 0.596],
  [0.084, 0.58],
  [0.078, 0.54],
  [0.074, 0.48],
]

/** Columns spaced evenly round the vase, before those each drip adds. */
const AROUND = 320

/** The band of the outside, by height, the glaze line always lies in: its rows follow the line,
 *  `UNDER` of them below it, `OVER` above; the profile's own points are the rows outside it. */
const BAND = { low: 0.085, high: 0.245 }
const UNDER = 14
const OVER = 10

/** The radius at which a distance round the vase is measured for the drips, about the line's. */
const AT_LINE = 0.185

/** The length along the profile at each of its points. */
const LENGTHS = PROFILE.reduce<number[]>((sums, [r, y], k) => {
  if (k === 0) return [0]
  const [r0, y0] = PROFILE[k - 1]
  return [...sums, sums[k - 1] + length2(r - r0, y - y0)]
}, [])

/** The profile's point at the length `s` along it: on the smooth curve through its points (a
 *  Catmull–Rom spline), so that the band's rows, which fall between the points at a place of each
 *  column's own, all lie on one smooth surface; at a point of the profile, that point. */
function pointAt(s: number): [number, number] {
  let k = 1
  while (k < PROFILE.length - 1 && LENGTHS[k] < s) k++
  const t = clamp((s - LENGTHS[k - 1]) / (LENGTHS[k] - LENGTHS[k - 1] || 1), 0, 1)
  const p0 = PROFILE[Math.max(0, k - 2)],
    p1 = PROFILE[k - 1],
    p2 = PROFILE[k],
    p3 = PROFILE[Math.min(PROFILE.length - 1, k + 1)]
  const along = (axis: 0 | 1) =>
    0.5 *
    (2 * p1[axis] +
      (p2[axis] - p0[axis]) * t +
      (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t * t +
      (3 * p1[axis] - p0[axis] - 3 * p2[axis] + p3[axis]) * t * t * t)
  return [along(0), along(1)]
}

/** The length along the outside at the height `y`: the outside climbs from the foot to the lip. */
function lengthAtHeight(y: number) {
  for (let k = 2; k < PROFILE.length; k++) {
    const [, y0] = PROFILE[k - 1],
      [, y1] = PROFILE[k]
    if (y1 > y0 && y >= y0 && y <= y1)
      return LENGTHS[k - 1] + ((y - y0) / (y1 - y0)) * (LENGTHS[k] - LENGTHS[k - 1])
  }
  throw new Error(`no point of the outside at ${y} m`)
}

/** A drip: where it runs round the vase (radians), the half width of its round end and how far it
 *  runs down from the line, in metres. */
interface Drip {
  at: number
  half: number
  length: number
}

/** Ten drips of their own width and length, seeded. */
function drips(): Drip[] {
  const random = randomStream(5)
  return Array.from({ length: 10 }, () => ({
    at: random.uniform(0, TAU),
    half: random.uniform(0.006, 0.011),
    length: random.uniform(0.025, 0.085),
  }))
}

/**
 * The glaze's edge at the angle `phi`, as a length along the profile: a slow wave two thirds up the
 * body, lower where a drip runs down. A drip is a band of its width hanging from the line, its end a
 * half circle — where the band covers the angle, the edge lies at the bottom of that circle — and a
 * shoulder where it leaves the line, a little wider: the glaze thickens there before it runs.
 */
function glazeLine(all: readonly Drip[]) {
  return (phi: number) => {
    const line = lengthAtHeight(0.215 + 0.006 * Math.sin(phi * 3 + 0.7))
    let drop = 0
    for (const { at, half, length } of all) {
      const x = Math.abs(Math.atan2(Math.sin(phi - at), Math.cos(phi - at))) * AT_LINE
      const end = x < half ? length - half + Math.sqrt(half * half - x * x) : 0
      const shoulder = 0.3 * half * Math.exp(-((x / (2.2 * half)) ** 2))
      drop = Math.max(drop, end, shoulder)
    }
    return line - drop
  }
}

/** The angles of the columns: evenly round the vase, and across each drip's round end — denser at
 *  its sides, where the edge falls fastest — with one just past each side, so the sides fall
 *  straight. Sorted, those closer than a fifth of a millimetre made one. */
function columns(all: readonly Drip[]) {
  const angles = Array.from({ length: AROUND }, (_, i) => (i / AROUND) * TAU)
  for (const { at, half } of all) {
    for (let k = 0; k <= 8; k++)
      angles.push(at + (Math.cos((k / 8) * Math.PI) * half * 0.999) / AT_LINE)
    for (const side of [-1, 1]) angles.push(at + (side * half * 1.08) / AT_LINE)
  }
  const sorted = angles.map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => a - b)
  const kept = sorted.filter((a, k) => k === 0 || (a - sorted[k - 1]) * AT_LINE > 0.0002)
  return [...kept, kept[0] + TAU]
}

/** The lengths along the profile of a column's rows: the profile's points below the band, the band
 *  split at the glaze line `line`, the profile's points above it. Every column has as many, the
 *  row of rank `UNDER` + (points below) on the line. */
function rowsOf(line: number, low: number, high: number) {
  const below = LENGTHS.filter((s) => s < low),
    above = LENGTHS.filter((s) => s > high)
  const band = [
    ...Array.from({ length: UNDER }, (_, k) => low + ((line - low) * k) / UNDER),
    ...Array.from({ length: OVER + 1 }, (_, k) => line + ((high - line) * k) / OVER),
  ]
  return { lengths: [...below, ...band], cut: below.length + UNDER, above }
}

/** The mesh of the triangles `indices` of the whole, with only the vertices they use, renumbered. */
function compact(whole: Mesh, indices: readonly number[]): Mesh {
  const renumbered = new Map<number, number>(),
    out: Mesh = { positions: [], normals: [], uvs: [], indices: [] }
  for (const vertex of indices) {
    let kept = renumbered.get(vertex)
    if (kept === undefined) {
      kept = renumbered.size
      renumbered.set(vertex, kept)
      out.positions.push(...whole.positions.slice(vertex * 3, vertex * 3 + 3))
      out.normals.push(...whole.normals.slice(vertex * 3, vertex * 3 + 3))
      out.uvs.push(...whole.uvs.slice(vertex * 2, vertex * 2 + 2))
    }
    out.indices.push(kept)
  }
  return out
}

/** The vase: its rows turned round its columns, the triangles under the cut's row bare and the
 *  others glazed — the inside of the neck, all of it above the line, among them. */
function vase(): { glazed: Mesh; bare: Mesh } {
  const all = drips(),
    line = glazeLine(all),
    angles = columns(all),
    low = lengthAtHeight(BAND.low),
    high = lengthAtHeight(BAND.high)
  const positions: number[] = [],
    uvs: number[] = []
  let cut = 0,
    count = 0
  // Column by column, so a column's rows are its own; `at(i, j)` finds the vertex.
  for (const phi of angles) {
    const rows = rowsOf(line(phi), low, high)
    const lengths = [...rows.lengths, ...rows.above]
    cut = rows.cut
    count = lengths.length
    lengths.forEach((s, j) => {
      const [r, y] = pointAt(s)
      positions.push(r * Math.sin(phi), y, r * Math.cos(phi))
      uvs.push(phi / TAU, j / (lengths.length - 1))
    })
  }
  const at = (i: number, j: number) => i * count + j
  const glazed: number[] = [],
    bare: number[] = []
  for (let i = 0; i + 1 < angles.length; i++)
    for (let j = 0; j + 1 < count; j++) {
      const a = at(i, j),
        b = at(i + 1, j),
        c = at(i + 1, j + 1),
        d = at(i, j + 1)
      const into = j < cut ? bare : glazed
      // The foot's middle is one point: its row's triangles there fold to nothing, left out.
      if (j > 0) into.push(a, b, c)
      into.push(a, c, d)
    }
  // One set of vertices, two lists of triangles: the normals worked out over both, so the surface
  // is smooth across the cut; the first column's and the last's, one place, take their mean.
  const whole = solid(positions, [...glazed, ...bare], uvs)
  const last = angles.length - 1
  for (let j = 0; j < count; j++)
    for (let axis = 0; axis < 3; axis++) {
      const mean = (whole.normals[at(0, j) * 3 + axis] + whole.normals[at(last, j) * 3 + axis]) / 2
      whole.normals[at(0, j) * 3 + axis] = whole.normals[at(last, j) * 3 + axis] = mean
    }
  return { glazed: compact(whole, glazed), bare: compact(whole, bare) }
}

/** A pedestal turned like the vase, 42 cm tall: a round top, a slender column, a foot. Each
 *  corner of its profile is written twice, so its edges stay sharp. */
function table(): Mesh {
  const profile: [number, number][] = [
    [0, 0],
    [0.34, 0],
    [0.34, 0],
    [0.34, -0.035],
    [0.34, -0.035],
    [0.3, -0.045],
    [0.07, -0.06],
    [0.055, -0.1],
    [0.05, -0.3],
    [0.06, -0.36],
    [0.2, -0.4],
    [0.24, -0.41],
    [0.24, -0.41],
    [0.24, -0.42],
  ]
  const positions: number[] = [],
    indices: number[] = []
  for (const [r, y] of profile)
    for (let i = 0; i <= 128; i++) {
      const phi = (i / 128) * TAU
      positions.push(r * Math.sin(phi), y, r * Math.cos(phi))
    }
  for (let j = 0; j + 1 < profile.length; j++)
    for (let i = 0; i < 128; i++) {
      const a = j * 129 + i,
        b = a + 1,
        c = a + 130,
        d = a + 129
      // The profile runs down, so its quads face out turned this way.
      indices.push(a, c, b, a, d, c)
    }
  return solid(positions, indices)
}

/** Writes `vase.gltf` and `vase.bin` into `directory`. */
export async function writeGlazedVase(directory: string) {
  const gltf = new SceneGltf()
  const glaze = gltf.material('Glaze', [0.03, 0.16, 0.19], { roughness: 0.06 })
  const clay = gltf.material('Clay', [0.55, 0.3, 0.18], { roughness: 0.85 })
  const wood = gltf.material('Table', [0.035, 0.022, 0.015], { roughness: 0.45 })
  const { glazed, bare } = vase()
  gltf.node(
    {
      name: 'still life',
      children: [
        gltf.node({
          name: 'vase',
          mesh: gltf.mesh('vase', [
            [glazed, glaze],
            [bare, clay],
          ]),
          translation: [0, 0.42, 0],
        }),
        gltf.node({
          name: 'table',
          mesh: gltf.mesh('table', [[table(), wood]]),
          translation: [0, 0.42, 0],
        }),
      ],
    },
    true,
  )
  await gltf.write(directory, 'vase')
}
