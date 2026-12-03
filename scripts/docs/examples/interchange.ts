import { TAU } from '#engine/packages/math/src/constants.ts'
import { length3 } from '#engine/packages/math/src/vector/vector.ts'
import { writeBlend, writeAlembic } from './interchange-binary.ts'
import { writeFbx, writeMaya, writeUnity } from './interchange-text.ts'

/**
 * One toy rocket, modelled once here and written five times by script, each in the file a tool of
 * its own keeps (`a-rocket-from-five-tools`): an FBX, a Maya ASCII scene, a `.blend`, an Alembic
 * archive and a Unity project. Each writer says the rocket in its format's terms — its unit, its up
 * axis, its polygons, its normals, its materials or only their names — and the compiler reads each
 * through the driver of its format. No file is converted from another. None was opened in the tool
 * it stands for: the `.blend` and the `.abc` have only ever been read by this compiler.
 */

export type Vec2 = readonly [number, number]
export type Vec3 = readonly [number, number, number]

/** A polygon surface as a modelling tool keeps it: points, faces of any number of corners
 *  (counter-clockwise seen from outside), a UV per face corner by index, a normal per face corner,
 *  and whether its edges are soft (the normals blend across them) or hard (each face flat). */
export interface Surface {
  name: string
  points: Vec3[]
  faces: number[][]
  uvs: Vec2[]
  faceUvs: number[][]
  normals: Vec3[][]
  smooth: boolean
}

/** A node of the rocket: its parent, the surface it shows and the paint it wears (none for a
 *  group), its place in its parent, metres, and its turn about the parent's up axis, degrees. */
export interface Part {
  name: string
  parent: string | null
  surface: string | null
  paint: string | null
  translation: Vec3
  turn: number
}

/** A paint, as every format but Alembic carries one: a linear base colour, metal, roughness. */
export interface Paint {
  name: string
  color: Vec3
  metallic: number
  roughness: number
}

/** Rows of a profile turned about the up axis: `[radius, height]`, metres. */
type Profile = readonly (readonly [number, number])[]

const unit = (v: Vec3): Vec3 => {
  const length = length3(v[0], v[1], v[2]) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/** A face's normal, unnormalised (Newell's sum): its length is twice its area. */
function faceNormal(points: readonly Vec3[], face: readonly number[]): Vec3 {
  const n = [0, 0, 0]
  face.forEach((index, k) => {
    const a = points[index],
      b = points[face[(k + 1) % face.length]]
    n[0] += (a[1] - b[1]) * (a[2] + b[2])
    n[1] += (a[2] - b[2]) * (a[0] + b[0])
    n[2] += (a[0] - b[0]) * (a[1] + b[1])
  })
  return [n[0], n[1], n[2]]
}

/** Each face corner's normal: the face's own on a hard surface, else the area-weighted mean of
 *  the faces round the point, as a modeller's soft edges give it. */
function cornerNormals(points: readonly Vec3[], faces: readonly number[][], smooth: boolean) {
  const flat = faces.map((face) => faceNormal(points, face))
  if (!smooth) return faces.map((face, f) => face.map(() => unit(flat[f])))
  const sums = points.map((): [number, number, number] => [0, 0, 0])
  faces.forEach((face, f) => {
    for (const index of face)
      for (let axis = 0; axis < 3; axis++) sums[index][axis] += flat[f][axis]
  })
  const shared = sums.map((sum) => unit(sum))
  return faces.map((face) => face.map((index) => shared[index]))
}

/**
 * A surface turned about the up axis from `profile`: a ring of `segments` points per row, one
 * point for a row on the axis. Walking the profile, the surface's outside lies to the walk's right
 * in the (radius, height) plane — up an outer wall, down an inner one —, so the faces' winding
 * follows the walk. `closed` joins the last row to the first: a tube's profile. `seam` is the turn,
 * from +z toward +x, where the rings start and the UVs wrap: the column where a texture would
 * break, which a modeller hides — at the back by default, behind the second fin.
 */
function lathe(
  name: string,
  profile: Profile,
  segments: number,
  closed = false,
  seam = Math.PI,
): Surface {
  const points: Vec3[] = [],
    rows: number[][] = []
  const rings = closed ? profile.length - 1 : profile.length
  for (let i = 0; i < rings; i++) {
    const [r, y] = profile[i]
    if (r === 0) {
      rows.push([points.push([0, y, 0]) - 1])
      continue
    }
    const row: number[] = []
    for (let j = 0; j < segments; j++) {
      const angle = seam + (j / segments) * TAU
      row.push(points.push([r * Math.sin(angle), y, r * Math.cos(angle)]) - 1)
    }
    rows.push(row)
  }
  if (closed) rows.push(rows[0])
  // The UVs: u round the axis, a seam column more than the points; v along the profile's length.
  const lengths = [0]
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1],
      [r1, y1] = profile[i]
    lengths.push(lengths[i - 1] + length3(r1 - r0, y1 - y0, 0))
  }
  const total = lengths[lengths.length - 1]
  const uvs: Vec2[] = [],
    uvRows: number[][] = []
  for (let i = 0; i < profile.length; i++) {
    const row: number[] = []
    for (let j = 0; j <= segments; j++) row.push(uvs.push([j / segments, lengths[i] / total]) - 1)
    uvRows.push(row)
  }
  const at = (row: number[], j: number) => (row.length === 1 ? row[0] : row[j % segments])
  const faces: number[][] = [],
    faceUvs: number[][] = []
  for (let i = 0; i + 1 < rows.length; i++) {
    const below = rows[i],
      above = rows[i + 1]
    for (let j = 0; j < segments; j++) {
      const corners = [
        [at(below, j), uvRows[i][j]],
        [at(below, j + 1), uvRows[i][j + 1]],
        [at(above, j + 1), uvRows[i + 1][j + 1]],
        [at(above, j), uvRows[i + 1][j]],
      ]
      // A row on the axis folds two corners into one point: the face is a triangle.
      const kept = corners.filter(([point], k) => k === 0 || point !== corners[k - 1][0])
      if (kept.length > 1 && kept[kept.length - 1][0] === kept[0][0]) kept.pop()
      faces.push(kept.map(([point]) => point))
      faceUvs.push(kept.map(([, uv]) => uv))
    }
  }
  return {
    name,
    points,
    faces,
    uvs,
    faceUvs,
    normals: cornerNormals(points, faces, true),
    smooth: true,
  }
}

/** The surface turned a quarter about x, so its axis, up the profile, points along +z. */
function facingForward(surface: Surface): Surface {
  const turn = ([x, y, z]: Vec3): Vec3 => [x, -z, y]
  return {
    ...surface,
    points: surface.points.map(turn),
    normals: surface.normals.map((corners) => corners.map(turn)),
  }
}

/**
 * A fin: its outline in the plane that holds the rocket's axis — `[out from the axis, height]`,
 * counter-clockwise —, `thickness` thick across it. Its two sides are one polygon each, concave
 * at its trailing notch, and a strip of quads runs round its edge; every edge is hard.
 */
function fin(name: string, outline: Profile, thickness: number): Surface {
  const half = thickness / 2
  const points: Vec3[] = [
    ...outline.map(([d, y]): Vec3 => [half, y, d]),
    ...outline.map(([d, y]): Vec3 => [-half, y, d]),
  ]
  const n = outline.length
  const ring = Array.from({ length: n }, (_, k) => k)
  // Seen from +x, the outline's counter-clockwise turn in (out, height) runs clockwise.
  const faces = [[...ring].reverse(), ring.map((k) => k + n)]
  for (let k = 0; k < n; k++) {
    const next = (k + 1) % n
    faces.push([k, next, next + n, k + n])
  }
  // The UVs: the sides take the outline as it lies, the edge strip its running length.
  const uvs: Vec2[] = outline.map(([d, y]) => [d, y])
  const edge = uvs.length
  for (let k = 0; k <= n; k++) uvs.push([k / n, 0], [k / n, 1])
  const faceUvs = [
    [...ring].reverse(),
    ring,
    ...ring.map((k) => [edge + 2 * k, edge + 2 * k + 2, edge + 2 * k + 3, edge + 2 * k + 1]),
  ]
  return {
    name,
    points,
    faces,
    uvs,
    faceUvs,
    normals: cornerNormals(points, faces, false),
    smooth: false,
  }
}

/** The body's profile, from the middle of its round bottom up to its shoulder under the nose. */
const HULL: Profile = [
  [0, 0.165],
  [0.06, 0.165],
  [0.088, 0.17],
  [0.103, 0.185],
  [0.113, 0.207],
  [0.128, 0.26],
  [0.141, 0.33],
  [0.15, 0.41],
  [0.1555, 0.5],
  [0.157, 0.58],
  [0.1555, 0.66],
  [0.151, 0.74],
  [0.1425, 0.82],
  [0.134, 0.86],
]

/** The nose: an ogive from the shoulder's radius to its point, 46 cm above. */
const NOSE: Profile = Array.from({ length: 15 }, (_, k): [number, number] => {
  const t = k / 14
  return [k === 14 ? 0 : 0.134 * (1 - t ** 1.8) ** 0.55, 0.86 + 0.46 * t]
})

/** The chrome band over the seam of body and nose. */
const BAND: Profile = [
  [0.131, 0.848],
  [0.137, 0.851],
  [0.1405, 0.86],
  [0.137, 0.869],
  [0.131, 0.872],
]

/** The nozzle's bell: down its inside from the axis, round its lip, up its outside into the body. */
const NOZZLE: Profile = [
  [0, 0.15],
  [0.046, 0.146],
  [0.06, 0.115],
  [0.077, 0.08],
  [0.088, 0.058],
  [0.094, 0.052],
  [0.099, 0.058],
  [0.088, 0.085],
  [0.07, 0.12],
  [0.06, 0.15],
  [0.056, 0.172],
]

/** The porthole's frame: a tube 11 mm thick round a 56 mm circle, and its domed glass inside. */
const FRAME_TUBE = 0.011,
  FRAME_RADIUS = 0.056
const FRAME: Profile = Array.from({ length: 13 }, (_, k): [number, number] => {
  const t = (k / 12) * TAU
  return [FRAME_RADIUS + FRAME_TUBE * Math.cos(t), FRAME_TUBE * Math.sin(t)]
})
const GLASS: Profile = [
  [0.05, 0],
  [0.043, 0.006],
  [0.03, 0.0105],
  [0.015, 0.013],
  [0, 0.0138],
]

/** A fin's outline: root along the body, swept leading edge, its tip standing on the ground. */
const FIN: Profile = [
  [0.11, 0.2],
  [0.165, 0.12],
  [0.24, 0],
  [0.292, 0],
  [0.287, 0.08],
  [0.205, 0.31],
  [0.122, 0.52],
]

/** The body's radius at height `y`, read off its profile: where the porthole sits. */
function hullRadius(y: number) {
  for (let i = 1; i < HULL.length; i++) {
    const [r0, y0] = HULL[i - 1],
      [r1, y1] = HULL[i]
    if (y >= y0 && y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0)
  }
  return 0
}

const PORTHOLE_HEIGHT = 0.6

/** The rocket: its surfaces, its paints and its parts, the fins three placements of one fin. */
export function rocket() {
  const surfaces: Surface[] = [
    lathe('Hull', HULL, 48),
    lathe('Nose', NOSE, 48),
    lathe('Band', BAND, 48),
    // The porthole's own seam under it, once it faces forward.
    facingForward(lathe('Frame', FRAME, 32, true, 0)),
    facingForward(lathe('Glass', GLASS, 32, false, 0)),
    fin('Fin', FIN, 0.014),
    lathe('Nozzle', NOZZLE, 40),
  ]
  const paints: Paint[] = [
    { name: 'WhiteEnamel', color: [0.8, 0.78, 0.74], metallic: 0, roughness: 0.38 },
    { name: 'RedTrim', color: [0.6, 0.035, 0.03], metallic: 0, roughness: 0.32 },
    { name: 'Chrome', color: [0.95, 0.93, 0.88], metallic: 1, roughness: 0.12 },
    { name: 'TintedGlass', color: [0.015, 0.05, 0.1], metallic: 0, roughness: 0.04 },
    { name: 'BurntSteel', color: [0.09, 0.085, 0.08], metallic: 0.85, roughness: 0.42 },
  ]
  const part = (
    name: string,
    parent: string | null,
    surface: string | null,
    paint: string | null,
    translation: Vec3 = [0, 0, 0],
    turn = 0,
  ): Part => ({ name, parent, surface, paint, translation, turn })
  const parts: Part[] = [
    part('Rocket', null, null, null),
    part('Hull', 'Rocket', 'Hull', 'WhiteEnamel'),
    part('Nose', 'Rocket', 'Nose', 'RedTrim'),
    part('Band', 'Rocket', 'Band', 'Chrome'),
    part('Porthole', 'Rocket', null, null, [
      0,
      PORTHOLE_HEIGHT,
      hullRadius(PORTHOLE_HEIGHT) - 0.004,
    ]),
    part('PortholeFrame', 'Porthole', 'Frame', 'Chrome'),
    part('PortholeGlass', 'Porthole', 'Glass', 'TintedGlass'),
    // Three fins, a third of a turn apart, the porthole between the first and the last.
    ...[60, 180, 300].map((turn, k) =>
      part(`Fin${k + 1}`, 'Rocket', 'Fin', 'RedTrim', [0, 0, 0], turn),
    ),
    part('Nozzle', 'Rocket', 'Nozzle', 'BurntSteel'),
  ]
  return { surfaces, paints, parts }
}

export type Rocket = ReturnType<typeof rocket>

/** Writes the rocket into the scene's source folder in the format `format` names. */
const writers = {
  fbx: writeFbx,
  maya: writeMaya,
  blend: writeBlend,
  alembic: writeAlembic,
  unity: writeUnity,
}

/** The five scenes of `a-rocket-from-five-tools`, one folder each, as `modelScenes` names them. */
export const interchangeScenes = Object.fromEntries(
  Object.entries(writers).map(([format, write]) => [
    `interchange-${format}`,
    (_models: string, directory: string) => write(rocket(), directory),
  ]),
) as Record<
  `interchange-${keyof typeof writers}`,
  (models: string, directory: string) => Promise<void>
>
