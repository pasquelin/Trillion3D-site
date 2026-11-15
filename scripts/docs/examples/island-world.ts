import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { HALF_PI, QUARTER_PI, TAU } from '#engine/packages/math/src/constants.ts'
import { length2, length3 } from '#engine/packages/math/src/vector/vector.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { geometry, type Geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import type { HlodOptions } from '#engine/packages/sdk-core/src/contracts/hlodOptions.ts'
import type { PartitionJobOptions } from '#engine/packages/sdk-core/src/contracts/partitionOptions.ts'
import { spruce } from './forest.ts'
import { writeHero } from './hero.ts'
import { SceneGltf, turn, yaw } from './gltf-scene.ts'
import { fromGeometry, lathe, merge, moved, pairs, solid, type Mesh } from './mesh.ts'
import { randomStream, sineNoise, snap, type Vec3 } from './random.ts'
import { icosphere } from './solids.ts'

/**
 * `a-world-from-a-world-file`: an island of farms, a village, windmills and a lighthouse, written
 * as a world file — `island.t3dworld`, the engine's `.t3dworld` — that places seventeen models,
 * each its own glTF under `models/` or `hero/`, as some sixteen hundred actors: an id, the model
 * it places, its transform and its object settings each. The compiler reads every model once,
 * pours it under each actor that places it, and cuts the whole into one scene: one manifest, its
 * objects in the cells of a partition, its far cells built into HLOD actors (`ISLAND_HLOD`,
 * `ISLAND_PARTITION`). Nothing of it is downloaded: every shape is written here, in metres, the
 * island 1.4 km across, but Hero's, the library's robot, six villagers playing their clips on the
 * GPU. Its trees go on as voxels far away and its stone walls are assemblies, each set in the
 * mesh's own `extras`.
 */

/** The island's mean radius, metres, and the side of the square its ground covers. */
const RADIUS = 620,
  GROUND = 1536,
  /** Metres between two samples of the ground, and the side of one ground tile — one node, so
   *  each tile streams in the cell under it. */
  STEP = 4,
  TILE = 64

/** The partition: the main grid's cells 64 m a side, each loaded while the view is within
 *  160 m of its content — Unreal's World Partition runtime grid —; a grid for the woods, whose
 *  trees stay themselves out to 700 m, their far levels voxels; and a grid for the landmarks,
 *  seen from across the island. An actor names its grid by `runtimeGrid`, the first by default. */
export const ISLAND_PARTITION: PartitionJobOptions = {
  partitionGrids: [
    { name: 'main', cellSize: 64, loadingRange: 160 },
    { name: 'woods', cellSize: 128, loadingRange: 700 },
    { name: 'landmarks', cellSize: 256, loadingRange: 1200 },
  ],
}

/** The HLOD: three levels, the simple form — HLOD 0 the objects themselves, instanced, then two
 *  levels merged into one mesh and one atlas a cell —, each on a grid twice as coarse as the one
 *  below and loaded twice as far (`resolveHlod`). Every actor enters `hlod0` unless its settings
 *  say otherwise (`hlodInclude: false`). */
export const ISLAND_HLOD: HlodOptions = { levels: 3 }

/** The rounded value, to a millimetre: the same bytes on every machine. */
export const mm = (value: number) => Math.round(snap(value) * 1000) / 1000

/** An sdk-core shape as a scene mesh, untextured. */
const part = (shape: Geometry): Mesh => ({ ...fromGeometry(shape), uvs: [] })

/** A box of `size` whose centre is `at`, turned `angle` radians about +Y. */
const block = ([sx, sy, sz]: Vec3, [x, y, z]: Vec3, angle = 0) =>
  part(geometry.box(sx, sy, sz).rotateY(angle).translate(x, y, z))

/**
 * A roof's attic, `width` along x, `depth` along z, `rise` from the eaves at `y` to the ridge
 * along x: a triangular prism whose two ends are the gables, faceted, each face its own corners.
 */
function attic(width: number, depth: number, rise: number, y: number): Mesh {
  const [w, d] = [width / 2, depth / 2]
  const corner = (x: number, k: number): Vec3 =>
    k === 0 ? [x, y, -d] : k === 1 ? [x, y, d] : [x, y + rise, 0]
  const faces: Vec3[][] = [
    [corner(w, 0), corner(w, 2), corner(w, 1)],
    [corner(-w, 0), corner(-w, 1), corner(-w, 2)],
    [corner(-w, 1), corner(w, 1), corner(w, 2), corner(-w, 2)],
    [corner(w, 0), corner(-w, 0), corner(-w, 2), corner(w, 2)],
  ]
  const positions: number[] = [],
    indices: number[] = []
  for (const face of faces) {
    const base = positions.length / 3
    for (const point of face) positions.push(...point)
    for (let k = 1; k + 1 < face.length; k++) indices.push(base, base + k, base + k + 1)
  }
  return solid(positions, indices)
}

/**
 * A pitched roof over walls `depth` deep along z, `width` long along x, its eaves at `y`: two
 * slabs `thickness` thick rising `rise` to the ridge and reaching `overhang` past the walls and
 * the gables. Its two halves and the attic under them.
 */
function roof(
  width: number,
  depth: number,
  rise: number,
  y: number,
  overhang = 0.5,
  thickness = 0.22,
) {
  const angle = Math.atan2(rise, depth / 2),
    length = length2(depth / 2, rise) + overhang,
    [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const slabs = [-1, 1].map((side) =>
    part(
      geometry
        .box(width + 2 * overhang, thickness, length)
        .rotateX(side * angle)
        .translate(
          0,
          y + rise - (length / 2) * sin + (thickness / 2) * cos,
          side * ((length / 2) * cos + (thickness / 2) * sin),
        ),
    ),
  )
  return { slabs: merge(slabs), attic: attic(width, depth, rise, y) }
}

/** Panes of dark glass on both long faces of walls `width` by `depth`, one every `spacing` metres
 *  along x, at the heights `rows`, leaving out the places `skip` names: a door's. */
function windows(
  width: number,
  depth: number,
  rows: readonly number[],
  spacing: number,
  skip: (x: number, row: number, side: number) => boolean = () => false,
) {
  const panes: Mesh[] = []
  const count = Math.max(1, Math.floor(width / spacing))
  for (const [row, y] of rows.entries())
    for (const side of [-1, 1])
      for (let k = 0; k < count; k++) {
        const x = -width / 2 + (k + 0.5) * (width / count)
        if (!skip(x, row, side)) panes.push(block([1, 1.25, 0.16], [x, y, side * (depth / 2)]))
      }
  return merge(panes)
}

/** Gives mesh `mesh` of `gltf` its glTF `extras`: the build settings the compiler reads from the
 *  mesh itself, which the scene writer's mesh type does not name. */
const withExtras = (gltf: SceneGltf, mesh: number, extras: Record<string, unknown>) =>
  Object.assign(gltf.document.meshes[mesh], { extras })

/** The parts of a model, one mesh per material, as `SceneGltf.mesh` takes them. */
type Parts = [Mesh, number][]

/** A model written as one glTF of one node, its foot at the origin, facing +z; `extras` are its
 *  mesh's, the build settings the compiler reads from the mesh itself. */
export async function writeModel(
  directory: string,
  name: string,
  build: (gltf: SceneGltf) => Parts,
  extras?: Record<string, unknown>,
) {
  const gltf = new SceneGltf()
  const mesh = gltf.mesh(name, build(gltf))
  if (extras) withExtras(gltf, mesh, extras)
  gltf.node({ name, mesh }, true)
  await gltf.write(resolve(directory, 'models'), name)
}

// Base colours are linear, as glTF stores them.
const PLASTER = [0.74, 0.7, 0.62] as const,
  OCHRE = [0.62, 0.42, 0.18] as const,
  TILE_RED = [0.36, 0.08, 0.04] as const,
  SLATE = [0.07, 0.08, 0.1] as const,
  STONE = [0.36, 0.34, 0.3] as const,
  PALE_STONE = [0.55, 0.52, 0.46] as const,
  TIMBER = [0.15, 0.08, 0.04] as const,
  GLASS = [0.015, 0.02, 0.03] as const,
  BARN_RED = [0.3, 0.045, 0.025] as const

/** A cottage of white plaster under red tiles, 9 by 6 m, a chimney at one gable. */
export const cottage = (gltf: SceneGltf): Parts => {
  const { slabs, attic: gable } = roof(9, 6, 2.8, 3.6)
  return [
    [
      merge([block([9, 5.1, 6], [0, 1.05, 0]), gable]),
      gltf.material('plaster', PLASTER, { roughness: 0.9 }),
    ],
    [slabs, gltf.material('red tiles', TILE_RED, { roughness: 0.75 })],
    [
      merge([block([0.9, 3, 0.9], [3.4, 6.2, -1]), block([1.1, 2.1, 0.2], [1.2, 1.05, 3.02])]),
      gltf.material('dark timber', TIMBER, { roughness: 0.85 }),
    ],
    [
      windows(9, 6.1, [2], 2.6, (x, _, side) => side > 0 && Math.abs(x - 1.2) < 1.4),
      gltf.material('glass', GLASS, { roughness: 0.08 }),
    ],
  ]
}

/** A house of two storeys in ochre plaster under slate, 8 by 7 m. */
export const townhouse = (gltf: SceneGltf): Parts => {
  const { slabs, attic: gable } = roof(8, 7, 3.4, 6.4, 0.4)
  return [
    [
      merge([block([8, 7.9, 7], [0, 2.45, 0]), gable]),
      gltf.material('ochre plaster', OCHRE, { roughness: 0.9 }),
    ],
    [slabs, gltf.material('slate', SLATE, { roughness: 0.55 })],
    [
      merge([block([0.8, 2.4, 0.8], [-2.6, 9.4, 0.8]), block([1.2, 2.2, 0.2], [0, 1.1, 3.52])]),
      gltf.material('dark timber', TIMBER, { roughness: 0.85 }),
    ],
    [
      windows(8, 7.1, [1.8, 4.8], 2.6, (x, row, side) => row === 0 && side > 0 && Math.abs(x) < 1),
      gltf.material('glass', GLASS, { roughness: 0.08 }),
    ],
  ]
}

/** A long farmhouse of grey stone under red tiles, 16 by 7 m. */
export const farmhouse = (gltf: SceneGltf): Parts => {
  const { slabs, attic: gable } = roof(16, 7, 3.4, 4)
  return [
    [
      merge([block([16, 5.5, 7], [0, 1.25, 0]), gable]),
      gltf.material('fieldstone', STONE, { roughness: 0.95 }),
    ],
    [slabs, gltf.material('red tiles', TILE_RED, { roughness: 0.75 })],
    [
      merge([block([1, 2.6, 1], [-6, 7.2, 0.6]), block([1.3, 2.3, 0.2], [-2, 1.15, 3.52])]),
      gltf.material('dark timber', TIMBER, { roughness: 0.85 }),
    ],
    [
      windows(16, 7.1, [2.2], 3.2, (x, _, side) => side > 0 && Math.abs(x + 2) < 1.6),
      gltf.material('glass', GLASS, { roughness: 0.08 }),
    ],
  ]
}

/** A barn of red boards under a grey roof, 18 by 11 m, its wide doors on the gable. */
export const barn = (gltf: SceneGltf): Parts => {
  const { slabs, attic: gable } = roof(18, 11, 5, 6, 0.6)
  return [
    [
      merge([block([18, 7.5, 11], [0, 2.25, 0]), gable]),
      gltf.material('red boards', BARN_RED, { roughness: 0.8 }),
    ],
    [slabs, gltf.material('grey sheet', [0.2, 0.2, 0.2], { roughness: 0.5, metallic: 0.3 })],
    [
      merge([block([0.2, 4.6, 4.4], [9.02, 2.3, 0]), block([0.2, 4.6, 4.4], [-9.02, 2.3, 0])]),
      gltf.material('white trim', [0.7, 0.7, 0.66], { roughness: 0.7 }),
    ],
  ]
}

/** The village church: a nave of pale stone under slate, 22 by 10 m, a round apse to the east,
 *  and a tower 26 m tall with a slate spire, its clock faces gilded. */
export const church = (gltf: SceneGltf): Parts => {
  const { slabs, attic: gable } = roof(22, 10, 6, 9, 0.4)
  const apse = part(geometry.cylinder(5, 5, 9, 16).translate(0, 4.5, 0))
  // Half of the apse's drum shows past the nave's end.
  return [
    [
      merge([
        block([22, 10.5, 10], [0, 3.75, 0]),
        gable,
        moved(apse, [11, -1.5, 0], [1, 1.17, 1]),
        block([7, 27.5, 7], [-14, 12.25, 0]),
        block([7.8, 0.6, 7.8], [-14, 26.2, 0]),
      ]),
      gltf.material('pale stone', PALE_STONE, { roughness: 0.9 }),
    ],
    [
      merge([
        slabs,
        part(
          geometry
            .cone(5.4, 16, 8)
            .rotateY(QUARTER_PI / 2)
            .translate(-14, 34.5, 0),
        ),
        part(geometry.cone(5.2, 2.6, 16).translate(11, 9.8, 0)),
      ]),
      gltf.material('slate', SLATE, { roughness: 0.55 }),
    ],
    [
      merge([
        ...[0, 1, 2, 3].map((k) =>
          part(
            geometry
              .cylinder(1.3, 1.3, 0.15, 24)
              .rotateX(HALF_PI)
              .translate(0, 0, 3.58)
              .rotateY(k * HALF_PI)
              .translate(-14, 21.5, 0),
          ),
        ),
      ]),
      gltf.material('gilt', [0.8, 0.55, 0.2], { roughness: 0.3, metallic: 1 }),
    ],
    [
      merge([
        ...[-7, -2.5, 2, 6.5].flatMap((x) =>
          [-1, 1].map((side) => block([1.3, 4.2, 0.16], [x, 4.6, side * 5.02])),
        ),
        block([2, 3.6, 0.16], [-14, 15, 3.52]),
        block([2.4, 3.6, 0.2], [-14, 1.8, 3.55]),
      ]),
      gltf.material('glass', GLASS, { roughness: 0.08 }),
    ],
  ]
}

/** Lathe profile of the windmill's tower, foot to cap. */
const MILL_TOWER = pairs([4.3, -1.5, 4.2, 0, 3, 13, 0, 13])

/** A windmill: a tapering white tower, a timber cap, and four sails on a shaft facing +z, which
 *  its clip turns once every eight seconds about the shaft: the node `sails`. */
async function writeWindmill(directory: string) {
  const gltf = new SceneGltf()
  const white = gltf.material('limewash', [0.78, 0.76, 0.7], { roughness: 0.9 }),
    timber = gltf.material('dark timber', TIMBER, { roughness: 0.85 }),
    cloth = gltf.material('sailcloth', [0.7, 0.62, 0.48], { roughness: 0.95 }),
    glass = gltf.material('glass', GLASS, { roughness: 0.08 })
  const tower = gltf.mesh('windmill', [
    [lathe(MILL_TOWER, 16), white],
    [
      merge([
        part(
          geometry.sphere(3.6, 16, 8, 0, TAU, 0, HALF_PI).scale(1, 0.75, 1.15).translate(0, 13, 0),
        ),
        part(geometry.cylinder(3.7, 3.7, 0.5, 16).translate(0, 13.1, 0)),
        part(geometry.cylinder(0.35, 0.35, 3, 10).rotateX(HALF_PI).translate(0, 14.4, 3.2)),
        block([1.3, 2.3, 0.2], [0, 1.15, 4.05]),
      ]),
      timber,
    ],
    [merge([block([0.9, 1.2, 0.16], [0, 6, 3.72]), block([0.9, 1.2, 0.16], [0, 9.5, 3.4])]), glass],
  ])
  // Each sail: a stock 12 m long and a lattice of cloth beside it, a quarter turn apart.
  const sails = gltf.mesh('sails', [
    [
      merge([
        block([1.1, 1.1, 0.9], [0, 0, 0]),
        ...[0, 1, 2, 3].map((k) =>
          part(
            geometry
              .box(0.32, 12, 0.32)
              .translate(0, 6.2, 0)
              .rotateZ(k * HALF_PI),
          ),
        ),
      ]),
      timber,
    ],
    [
      merge(
        [0, 1, 2, 3].map((k) =>
          part(
            geometry
              .box(2.1, 9.4, 0.08)
              .translate(1.25, 7.2, 0.1)
              .rotateZ(k * HALF_PI),
          ),
        ),
      ),
      cloth,
    ],
  ])
  const hub = gltf.node({ name: 'sails', mesh: sails, translation: [0, 14.4, 4.9] })
  gltf.node({ name: 'windmill', mesh: tower, children: [hub] }, true)
  // One turn a period, anticlockwise seen from the front; a key every twelfth of a turn, so each
  // goes the short way round.
  const PERIOD = 8,
    keys = 12
  const times = Array.from({ length: keys + 1 }, (_, k) => (k * PERIOD) / keys)
  gltf.animation('sails', [
    {
      node: hub,
      path: 'rotation',
      times,
      values: times.flatMap((t) => turn([0, 0, 1], (TAU * t) / PERIOD)),
    },
  ])
  await gltf.write(resolve(directory, 'models'), 'windmill')
}

/** The lighthouse: a tower 24 m tall in red and white bands, a gallery, a lantern of lit glass
 *  and a red dome. */
export const lighthouse = (gltf: SceneGltf): Parts => {
  const radius = (y: number) => 3.4 - (y / 24) * 1.2
  const bands = [[], []] as Mesh[][]
  for (let k = 0; k < 6; k++) {
    const [y0, y1] = [k * 4, (k + 1) * 4]
    bands[k % 2].push(lathe(pairs([radius(y0), y0, radius(y1), y1]), 20, { caps: false }))
  }
  return [
    [
      merge([...bands[0], part(geometry.cylinder(4, 4.4, 2, 20).translate(0, -1, 0))]),
      gltf.material('white paint', [0.8, 0.8, 0.78], { roughness: 0.6 }),
    ],
    [
      merge([
        ...bands[1],
        part(geometry.sphere(1.9, 20, 8, 0, TAU, 0, HALF_PI).translate(0, 27.6, 0)),
      ]),
      gltf.material('red paint', [0.45, 0.03, 0.02], { roughness: 0.5 }),
    ],
    [
      merge([
        part(geometry.cylinder(3.2, 3.2, 0.4, 20).translate(0, 24.2, 0)),
        part(geometry.torus(3, 0.06, 6, 24).rotateX(HALF_PI).translate(0, 25.4, 0)),
        part(geometry.cylinder(1.8, 1.8, 0.3, 20).translate(0, 27.5, 0)),
        part(geometry.cylinder(0.08, 0.08, 1.8, 6).translate(0, 30.2, 0)),
      ]),
      gltf.material('black iron', [0.02, 0.02, 0.02], { roughness: 0.4, metallic: 1 }),
    ],
    [
      part(geometry.cylinder(1.7, 1.7, 3, 20).translate(0, 25.9, 0)),
      gltf.material('lantern', [0.1, 0.1, 0.08], { roughness: 0.1, emissive: [1, 0.85, 0.55] }),
    ],
  ]
}

/** A crown of lumpy spheres, `[x, y, z, radius]` each, its relief seeded by `seed`. */
function crown(seed: number, blobs: readonly (readonly number[])[]) {
  const lumps = sineNoise(seed, 3)
  return merge(
    blobs.map(([x, y, z, r], i) =>
      moved(
        icosphere(2, (p) => 1 + 0.16 * lumps([p[0] + i, p[1], p[2]])),
        [x, y, z],
        [r, r * 0.88, r],
      ),
    ),
  )
}

/** A broadleaf tree 11 m tall: a trunk and a crown of five lumps. */
const oak = (gltf: SceneGltf): Parts => [
  [
    lathe(pairs([0.45, -0.5, 0.36, 3, 0.15, 6.5]), 10, { caps: false }),
    gltf.material('bark', [0.06, 0.04, 0.025], { roughness: 0.95 }),
  ],
  [
    crown(5, [
      [0, 6.5, 0, 3.2],
      [2.1, 7.4, 1, 2.6],
      [-1.9, 7.6, -0.8, 2.7],
      [0.4, 9.1, -0.3, 2.4],
      [-0.6, 7, 2.1, 2.3],
    ]),
    gltf.material('leaves', [0.06, 0.13, 0.03], { roughness: 0.85 }),
  ],
]

/** The valley's spruce (`forest.ts`), 8.5 m tall. */
const pine = (gltf: SceneGltf): Parts => {
  const { trunk, tiers } = spruce()
  return [
    [trunk, gltf.material('bark', [0.07, 0.045, 0.03], { roughness: 0.95 })],
    [tiers, gltf.material('needles', [0.025, 0.07, 0.035], { roughness: 0.85 })],
  ]
}

/** The island's trees, each with the build settings its mesh carries: its far levels voxels. */
export const ISLAND_TREES = {
  oak: { build: oak, extras: { shapePreservation: 'voxelize', voxelLevel: 2 } },
  pine: { build: pine, extras: { shapePreservation: 'voxelize' } },
}

/** A boulder about 2 m across, half sunk. */
const rock = (gltf: SceneGltf): Parts => {
  const relief = sineNoise(41, 3)
  return [
    [
      moved(
        icosphere(2, (p) => 1 + 0.22 * relief(p)),
        [0, 0.3, 0],
        [1.3, 0.9, 1.1],
      ),
      gltf.material('granite', [0.27, 0.26, 0.24], { roughness: 0.85 }),
    ],
  ]
}

/** A round bale of hay lying on its side, 1.6 m across. */
const haybale = (gltf: SceneGltf): Parts => [
  [
    part(geometry.cylinder(0.8, 0.8, 1.2, 16).rotateZ(HALF_PI).translate(0, 0.78, 0)),
    gltf.material('hay', [0.5, 0.36, 0.12], { roughness: 1 }),
  ],
]

/**
 * Twelve metres of dry-stone wall along x, a metre high: an assembly (`extras.assembly`), a mesh
 * made of other meshes — three fieldstones, each written once, laid some forty times in three
 * uneven courses, each lay a node of the assembly with its own transform —, its own triangles
 * the flat coping on top. The compiler builds each stone's clusters once and shares them between
 * every lay, then merges the lays into coarser clusters for the distance: Unreal's Nanite
 * assemblies. A mesh builds its assembly only where it allows it (`allowAssemblies`, off by
 * default), here in its own `extras`.
 */
async function writeWall(directory: string) {
  const gltf = new SceneGltf()
  const stone = gltf.material('fieldstone', [0.3, 0.29, 0.26], { roughness: 0.95 })
  const relief = sineNoise(9, 2)
  const sizes: readonly Vec3[] = [
    [0.95, 0.34, 0.62],
    [0.62, 0.36, 0.56],
    [1.25, 0.3, 0.6],
  ]
  const stones = sizes.map((size, k) =>
    gltf.mesh(`fieldstone ${k + 1}`, [
      [
        moved(
          icosphere(1, (p) => 1 + 0.12 * relief([p[0] + k, p[1], p[2]])),
          [0, 0, 0],
          [size[0] / 2, size[1] / 2, size[2] / 2],
        ),
        stone,
      ],
    ]),
  )
  const random = randomStream(9),
    lays: { part: number; translation: number[]; rotation: number[] }[] = []
  for (let course = 0; course < 3; course++)
    for (let x = -6 + (course % 2) * 0.4; x < 5.6;) {
      const part = random.integer(sizes.length),
        [length, height] = sizes[part]
      lays.push({
        part,
        translation: [
          mm(x + length / 2),
          mm(-0.05 + course * 0.33 + height / 2),
          mm(random.uniform(-0.05, 0.05)),
        ],
        rotation: turn([0, 1, 0], random.uniform(-0.08, 0.08)),
      })
      x += length * 0.92
    }
  const coping = block([12, 0.14, 0.5], [0, 1.05, 0])
  const wall = gltf.mesh('wall', [[coping, stone]])
  withExtras(gltf, wall, {
    allowAssemblies: true,
    assembly: { parts: stones.map((mesh) => ({ mesh })), nodes: lays },
  })
  gltf.node({ name: 'wall', mesh: wall }, true)
  await gltf.write(resolve(directory, 'models'), 'wall')
}

/** A fishing boat 9 m long: a white hull with a blue sheer, a wheelhouse and a mast. */
export const boat = (gltf: SceneGltf): Parts => {
  const hull = moved(
    part(geometry.sphere(1, 20, 10, 0, TAU, HALF_PI, HALF_PI)),
    [0, 0.6, 0],
    [1.6, 1.4, 4.5],
  )
  return [
    [hull, gltf.material('white hull', [0.75, 0.75, 0.72], { roughness: 0.4 })],
    [
      merge([
        part(geometry.cylinder(1.62, 1.62, 0.25, 20).scale(1, 1, 2.8).translate(0, 0.65, 0)),
        block([1.8, 1.6, 1.8], [0, 1.5, -1.4]),
      ]),
      gltf.material('blue paint', [0.03, 0.09, 0.25], { roughness: 0.45 }),
    ],
    [
      merge([
        part(geometry.cylinder(0.07, 0.09, 6, 6).translate(0, 3.5, 1.2)),
        block([1.9, 0.12, 1.9], [0, 2.35, -1.4]),
      ]),
      gltf.material('dark timber', TIMBER, { roughness: 0.85 }),
    ],
  ]
}

/** A timber pier 60 m long and 4 m wide on posts, running out along +z. */
export const pier = (gltf: SceneGltf): Parts => {
  const posts: Mesh[] = []
  for (let z = 0; z <= 60; z += 6)
    for (const x of [-1.8, 1.8])
      posts.push(part(geometry.cylinder(0.2, 0.2, 6, 8).translate(x, -2, z)))
  return [
    [
      block([4, 0.3, 61], [0, 1, 30]),
      gltf.material('weathered planks', [0.22, 0.17, 0.12], { roughness: 0.9 }),
    ],
    [merge(posts), gltf.material('dark timber', TIMBER, { roughness: 0.85 })],
  ]
}

/** The sea, a disc 8 km across at the level of the shore's waterline. */
const sea = (gltf: SceneGltf): Parts => [
  [
    part(geometry.circle(4000, 96).rotateX(-HALF_PI)),
    gltf.material('sea', [0.008, 0.03, 0.045], { roughness: 0.06 }),
  ],
]

// ---------------------------------------------------------------------------------------------
// The island's ground: a dome of hills, its coast uneven, a headland to the north-west where the
// lighthouse stands; farmland in the plain, a village by the harbour in the south.

const coastNoise = sineNoise(12, 3),
  hillNoise = sineNoise(31, 4)

/** The headland's centre, and the lighthouse on it. */
const HEADLAND: readonly [number, number] = [-470, -330]
/** The village square, the church on its north side; the harbour south of it. */
const VILLAGE: readonly [number, number] = [-40, 400]

/** The height of the ground at `(x, z)`, metres above the sea. */
function ground(x: number, z: number) {
  const distance = length2(x, z),
    edge = RADIUS * (1 + 0.14 * coastNoise([x / 420, 0, z / 420])),
    headland = Math.exp(-((x - HEADLAND[0]) ** 2 + (z - HEADLAND[1]) ** 2) / 150 ** 2),
    inland = (edge * (1 + 0.32 * headland) - distance) / edge
  if (inland < 0) return Math.max(-30, 0.8 + 140 * inland)
  const rise = clamp(inland / 0.12, 0, 1),
    hills = 34 * Math.max(0, 0.35 + hillNoise([x / 300, 0, z / 300])),
    village = Math.exp(-((x - VILLAGE[0]) ** 2 + (z - VILLAGE[1]) ** 2) / 170 ** 2)
  return 0.8 + rise * (2.5 + rise * ((1 - 0.8 * village) * hills + 34 * headland))
}

/** The ground's upward normal's height at `(x, z)`: 1 flat, smaller as it steepens. */
function flatness(x: number, z: number) {
  const e = 1
  const [dx, dz] = [ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)]
  return (2 * e) / length3(dx, 2 * e, dz)
}

/** A field: its centre, its half sides, its turn about +Y, and its crop's material rank. */
type Field = {
  at: readonly [number, number]
  half: readonly [number, number]
  angle: number
  crop: number
}

/** Whether `(x, z)` lies in `field`, or within `margin` metres of it. */
function inField({ at, half, angle }: Field, x: number, z: number, margin = 0) {
  const [dx, dz] = [x - at[0], z - at[1]],
    [c, s] = [Math.cos(angle), Math.sin(angle)]
  return (
    Math.abs(dx * c - dz * s) < half[0] + margin && Math.abs(dx * s + dz * c) < half[1] + margin
  )
}

/** A road: its points, `[x, z]` each. */
type Road = readonly (readonly [number, number])[]

/** How far `(x, z)` lies from the road `road`, metres on the ground. */
function fromRoad(road: Road, x: number, z: number) {
  let nearest = Infinity
  for (let k = 0; k + 1 < road.length; k++) {
    const [[ax, az], [bx, bz]] = [road[k], road[k + 1]],
      [ux, uz] = [bx - ax, bz - az],
      t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1)
    nearest = Math.min(nearest, length2(x - ax - t * ux, z - az - t * uz))
  }
  return nearest
}

/** The ground's material ranks. */
const [GRASS, SAND, CLIFF, GRAVEL, WHEAT, PLOUGHED, MEADOW, RAPESEED, LUSH] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8,
]

/** The island's layout: its fields, its roads, and its actors, each `[id, model, [x, z], yaw,
 *  scale, settings]`; worked out once from one random stream, so the island is the same on every
 *  machine. */
function layout() {
  const random = randomStream(2026)
  const actors: {
    id: string
    model: string
    at: readonly [number, number]
    y?: number
    angle: number
    scale: number
    settings?: Record<string, unknown>
  }[] = []
  const taken: [number, number, number][] = []
  const free = (x: number, z: number, radius: number) =>
    taken.every(([tx, tz, tr]) => length2(x - tx, z - tz) > radius + tr)
  const put = (
    id: string,
    model: string,
    x: number,
    z: number,
    angle: number,
    radius: number,
    scale = 1,
    settings?: Record<string, unknown>,
    y?: number,
  ) => {
    actors.push({
      id,
      model,
      at: [x, z],
      angle,
      scale,
      settings,
      ...(y === undefined ? {} : { y }),
    })
    taken.push([x, z, radius])
  }

  // The landmarks, seen from across the island: they stream on the grid of their own, loaded
  // 1.2 km away (`runtimeGrid`). The windmills' sails turn in a clip: what moves enters no HLOD
  // (no stand-in can play it), so the mills are loaded with the scene, never streamed
  // (`spatiallyLoaded: false`).
  const landmark = { runtimeGrid: 'landmarks' }
  const [vx, vz] = VILLAGE
  put('church', 'church', vx + 4, vz - 36, 0, 22, 1, landmark)
  put('lighthouse', 'lighthouse', HEADLAND[0] - 40, HEADLAND[1] - 70, 0.6, 8, 1, landmark)
  put('lighthouse-keeper', 'cottage', HEADLAND[0] - 18, HEADLAND[1] - 52, 0.6 + Math.PI, 8)
  const mills: readonly [number, number, number][] = [
    [150, -180, 2.3],
    [320, 60, 1.6],
    [-210, -60, 2.8],
  ]
  for (const [k, [x, z, angle]] of mills.entries())
    put(`windmill-${k + 1}`, 'windmill', x, z, angle, 10, 1, { spatiallyLoaded: false })

  // The village: houses round the square and along the four streets out of it, each facing the
  // street; the harbour pier and its boats to the south.
  const streets: Road[] = [
    [
      [vx, vz],
      [vx + 10, vz + 130],
    ],
    [
      [vx, vz],
      [vx - 180, vz - 40],
      [vx - 330, vz - 130],
    ],
    [
      [vx, vz],
      [vx + 160, vz - 60],
      [vx + 260, vz - 170],
    ],
    [
      [vx, vz],
      [vx - 20, vz - 200],
      [vx + 40, vz - 420],
      [HEADLAND[0] + 200, HEADLAND[1] - 120],
      [HEADLAND[0] - 20, HEADLAND[1] - 50],
    ],
  ]
  let houses = 0
  for (const street of streets)
    for (let k = 0; k + 1 < street.length; k++) {
      const [[ax, az], [bx, bz]] = [street[k], street[k + 1]],
        length = length2(bx - ax, bz - az),
        [ux, uz] = [(bx - ax) / length, (bz - az) / length]
      const reach = k === 0 ? Math.min(length, 140) : 0
      for (let along = 26; along < reach; along += random.uniform(15, 20))
        for (const side of [-1, 1]) {
          const [x, z] = [ax + ux * along - uz * side * 14, az + uz * along + ux * side * 14]
          if (!free(x, z, 5) || flatness(x, z) < 0.9) continue
          const model = random.next() < 0.45 ? 'townhouse' : 'cottage'
          // The front, +z, turned to face the street.
          put(
            `house-${String(++houses).padStart(2, '0')}`,
            model,
            x,
            z,
            Math.atan2(uz * side, -ux * side),
            6,
          )
        }
    }
  // The pier starts on the beach south of the square, its foot where the sand falls to a metre,
  // the deck's top at 1.15 m resting on it, and runs out over the sea.
  let shore = vz
  while (ground(vx + 10, shore) > 0.5) shore += 2
  let foot = vz
  while (ground(vx + 10, foot) > 1) foot += 0.5
  put('pier', 'pier', vx + 10, foot - 0.5, 0, 4, 1, undefined, 0)
  // The villagers: Hero, the robot of every example, six times in the square before the church,
  // each playing one of its clips on the GPU (`skinnedInstance`): the clip baked into the scene's
  // animation banks, every copy of one clip in one pose, no page code to move them.
  const square: readonly [number, number, number, string][] = [
    [-8, -14, 0.4, 'wave'],
    [6, -12, -0.5, 'greet'],
    [-3, -6, 3, 'idle'],
    [12, -4, -1.2, 'wave'],
    [-14, -2, 1.1, 'idle'],
    [2, 2, 2.6, 'greet'],
  ]
  for (const [k, [dx, dz, angle, clip]] of square.entries())
    put(`villager-${k + 1}`, 'hero', vx + dx, vz + dz, angle, 1, 1, {
      skinnedInstance: { clip, position: (k % 3) * 0.6 },
    })
  for (let k = 0; k < 5; k++)
    put(
      `boat-${k + 1}`,
      'boat',
      vx + 10 + (k % 2 ? 8 : -8),
      shore + 6 + k * 9,
      random.uniform(-0.3, 0.3) + (k % 2 ? 0 : Math.PI),
      3,
      1,
      undefined,
      0,
    )

  // The farms: a farmhouse and a barn in a yard, the fields round them cut along the farm's own
  // axes, walls of dry stone on the fields' edges, bales of hay in the cut meadows.
  const farms: readonly [number, number, number][] = [
    [260, -320, 0.3],
    [380, 220, -0.5],
    [-300, 140, 0.9],
    [60, -40, 0.1],
    [-120, -330, -0.2],
    [-380, -120, 0.6],
  ]
  const fields: Field[] = []
  let walls = 0,
    bales = 0
  for (const [k, [fx, fz, angle]] of farms.entries()) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)],
      at = (u: number, v: number) => [fx + u * c + v * s, fz - u * s + v * c] as const
    put(`farmhouse-${k + 1}`, 'farmhouse', ...at(0, 0), angle, 9)
    put(`barn-${k + 1}`, 'barn', ...at(-4, -22), angle + HALF_PI, 11)
    for (const [u, v, w, d] of [
      [-45, 30, 26, 40],
      [-45, -42, 26, 30],
      [-100, 0, 26, 50],
      [50, 20, 35, 26],
      [50, -36, 35, 28],
      [5, 80, 48, 22],
      [-60, 100, 30, 26],
      [110, 70, 24, 40],
      [0, -100, 50, 26],
    ] as const) {
      const [x, z] = at(u, v)
      if (ground(x, z) < 3 || flatness(x, z) < 0.94) continue
      const crop = [WHEAT, PLOUGHED, MEADOW, RAPESEED, WHEAT, MEADOW, PLOUGHED][
        (k + fields.length) % 7
      ]
      const field: Field = { at: [x, z], half: [w - 3, d - 3], angle, crop }
      fields.push(field)
      // A wall along the field's far edge, a segment every 12 m.
      for (const side of [1])
        for (let t = -w + 6; t <= w - 6; t += 12) {
          const [wx, wz] = at(u + t, v + side * (d + 2))
          if (ground(wx, wz) > 2 && free(wx, wz, 1))
            put(`wall-${String(++walls).padStart(3, '0')}`, 'wall', wx, wz, angle, 0, 1, {
              hlodInclude: false,
            })
        }
      if (crop === MEADOW)
        for (let b = 0; b < 6; b++) {
          const [bx, bz] = at(u + random.uniform(-w + 8, w - 8), v + random.uniform(-d + 8, d - 8))
          put(
            `bale-${String(++bales).padStart(2, '0')}`,
            'haybale',
            bx,
            bz,
            random.uniform(0, TAU),
            1,
            1,
            { drawDistance: { max: 120 }, hlodInclude: false },
          )
        }
    }
  }

  // The roads: the village streets, and lanes out to each farm and mill.
  const roads: Road[] = [
    ...streets,
    ...farms.map(
      ([x, z]) =>
        [
          [vx, vz],
          [(vx + x) / 2 + 30, (vz + z) / 2 - 20],
          [x, z],
        ] as Road,
    ),
    ...mills.map(
      ([x, z]) =>
        [
          [x, z + 20],
          [x * 0.6, z * 0.6 + 40],
        ] as Road,
    ),
  ]

  // The woods: spruces on the high ground, oaks on the lower, thicker where the noise says, none
  // on a road, a field or a yard; rocks along the shore. The trees stream on the woods' grid,
  // loaded 700 m away: far off they are still themselves, drawn as voxels.
  const thickets = sineNoise(77, 2),
    woods = { runtimeGrid: 'woods' }
  let trees = 0,
    rocks = 0
  for (let tries = 0; tries < 200000 && trees < 1100; tries++) {
    const [x, z] = [
        random.uniform(-RADIUS * 1.15, RADIUS * 1.15),
        random.uniform(-RADIUS * 1.15, RADIUS * 1.15),
      ],
      y = ground(x, z)
    if (y < 3 || thickets([x / 220, 0, z / 220]) < 0.3 + 0.1 * random.next()) continue
    if (
      fields.some((field) => inField(field, x, z, 6)) ||
      roads.some((road) => fromRoad(road, x, z) < 7) ||
      !free(x, z, 2.5)
    )
      continue
    const spruces = clamp((y - 12) / 14, 0, 1)
    put(
      `tree-${String(++trees).padStart(3, '0')}`,
      random.next() < spruces ? 'pine' : 'oak',
      x,
      z,
      random.uniform(0, TAU),
      2,
      random.uniform(0.75, 1.25),
      woods,
    )
  }
  for (let tries = 0; tries < 20000 && rocks < 90; tries++) {
    const angle = random.uniform(0, TAU),
      distance = random.uniform(0.6, 1.3) * RADIUS,
      [x, z] = [Math.cos(angle) * distance, Math.sin(angle) * distance],
      y = ground(x, z)
    if (y < 0.4 || y > 8 || !free(x, z, 2) || roads.some((road) => fromRoad(road, x, z) < 5))
      continue
    put(
      `rock-${String(++rocks).padStart(2, '0')}`,
      'rock',
      x,
      z,
      random.uniform(0, TAU),
      1.5,
      random.uniform(0.6, 1.8),
    )
  }
  return { actors, fields, roads }
}

/** The ground's tiles and the roads' ribbons, one glTF: a node per 64 m tile, its triangles in
 *  one primitive per material — grass, sand under 2 m, cliff where it is steep, gravel on a road,
 *  a field's crop —, and the roads as ribbons laid 12 cm over the ground, a node per tile too. */
async function writeGround(directory: string, fields: readonly Field[], roads: readonly Road[]) {
  const gltf = new SceneGltf()
  const materials = [
    gltf.material('grass', [0.07, 0.13, 0.035], { roughness: 0.95 }),
    gltf.material('sand', [0.5, 0.42, 0.28], { roughness: 0.9 }),
    gltf.material('cliff', [0.22, 0.21, 0.19], { roughness: 0.9 }),
    gltf.material('gravel', [0.15, 0.125, 0.1], { roughness: 0.95 }),
    gltf.material('wheat', [0.42, 0.3, 0.09], { roughness: 0.95 }),
    gltf.material('ploughed earth', [0.12, 0.075, 0.045], { roughness: 1 }),
    gltf.material('cut meadow', [0.17, 0.24, 0.06], { roughness: 0.95 }),
    gltf.material('rapeseed', [0.6, 0.48, 0.03], { roughness: 0.9 }),
    gltf.material('lush grass', [0.045, 0.1, 0.026], { roughness: 0.95 }),
  ]
  const heightAt = (x: number, z: number) => Math.round(ground(x, z) * 256) / 256
  const normalAt = (x: number, z: number): Vec3 => {
    const e = STEP / 2
    const [dx, dz] = [ground(x + e, z) - ground(x - e, z), ground(x, z + e) - ground(x, z - e)],
      length = length3(dx, 2 * e, dz)
    return [-dx / length, (2 * e) / length, -dz / length]
  }
  // Where each material lies, as a field over the ground: a material holds a point where its
  // field is above zero — sand under 1.8 m, cliff where the ground is steep, lush grass where the
  // pasture's noise rises —, the first of them that holds it winning, grass where none does.
  const pasture = sineNoise(54, 3)
  const FIELDED = [SAND, CLIFF, LUSH] as const
  const fieldsAt = (x: number, z: number) => [
    1.8 - ground(x, z),
    0.8 - flatness(x, z),
    pasture([x / 90, 0, z / 90]) - 0.1,
  ]
  /** A corner of a ground triangle: its place, height and normal, and each material's field. */
  type Corner = { x: number; z: number; y: number; normal: Vec3; fields: number[] }
  /** The point where field `m` crosses zero on the edge from `u` to `v`, read from the same end
   *  whichever way the edge is walked: the two triangles sharing the edge share the point, so
   *  the ground has no crack. Everything is interpolated along the edge, its height too: the
   *  point lies on both triangles' plane. A crossing within 1 % of an end is taken at that end:
   *  no sliver thinner than 4 cm, which the file's millimetres could turn over. */
  const crossing = (u: Corner, v: Corner, m: number): Corner => {
    const [a, b] = u.x < v.x || (u.x === v.x && u.z < v.z) ? [u, v] : [v, u]
    const exact = a.fields[m] / (a.fields[m] - b.fields[m]),
      t = exact < 0.01 ? 0 : exact > 0.99 ? 1 : exact,
      lerp = (p: number, q: number) => p + (q - p) * t
    return {
      x: lerp(a.x, b.x),
      z: lerp(a.z, b.z),
      y: lerp(a.y, b.y),
      normal: [
        lerp(a.normal[0], b.normal[0]),
        lerp(a.normal[1], b.normal[1]),
        lerp(a.normal[2], b.normal[2]),
      ],
      fields: a.fields.map((field, k) => lerp(field, b.fields[k])),
    }
  }
  /** The convex polygon `polygon` cut along field `m`'s zero line: the part where it is above
   *  zero, and the rest, each in the polygon's own turn. */
  const split = (polygon: readonly Corner[], m: number) => {
    const inside: Corner[] = [],
      outside: Corner[] = []
    polygon.forEach((u, k) => {
      const v = polygon[(k + 1) % polygon.length]
      ;(u.fields[m] > 0 ? inside : outside).push(u)
      if (u.fields[m] > 0 !== v.fields[m] > 0) {
        const point = crossing(u, v, m)
        inside.push(point)
        outside.push(point)
      }
    })
    return [inside, outside]
  }
  const samples = TILE / STEP
  const roots: number[] = []
  for (let tz = 0; tz < GROUND / TILE; tz++)
    for (let tx = 0; tx < GROUND / TILE; tx++) {
      const [x0, z0] = [-GROUND / 2 + tx * TILE, -GROUND / 2 + tz * TILE]
      // A tile wholly under the sea is left out.
      let dry = false
      for (let j = 0; j <= samples && !dry; j += 2)
        for (let i = 0; i <= samples && !dry; i += 2)
          dry = ground(x0 + i * STEP, z0 + j * STEP) > -2
      if (!dry) continue
      const corners: Corner[] = []
      for (let j = 0; j <= samples; j++)
        for (let i = 0; i <= samples; i++) {
          const [x, z] = [x0 + i * STEP, z0 + j * STEP]
          corners.push({ x, z, y: heightAt(x, z), normal: normalAt(x, z), fields: fieldsAt(x, z) })
        }
      // One mesh per material, each point a vertex once in each mesh that uses it.
      const byMaterial = new Map<number, { mesh: Mesh; vertices: Map<string, number> }>()
      const lay = (polygon: readonly Corner[], material: number) => {
        if (polygon.length < 3) return
        let held = byMaterial.get(material)
        if (!held)
          byMaterial.set(
            material,
            (held = {
              mesh: { positions: [], normals: [], uvs: [], indices: [] },
              vertices: new Map(),
            }),
          )
        const { mesh, vertices } = held
        const indexOf = ({ x, y, z, normal }: Corner) => {
          const key = `${x.toFixed(3)},${z.toFixed(3)}`
          let index = vertices.get(key)
          if (index === undefined) {
            index = mesh.positions.length / 3
            mesh.positions.push(x, y, z)
            mesh.normals.push(...normal)
            vertices.set(key, index)
          }
          return index
        }
        // A fan from the first corner; a sliver of no area, a cut through a corner, is dropped.
        for (let k = 1; k + 1 < polygon.length; k++) {
          const [a, b, c] = [polygon[0], polygon[k], polygon[k + 1]]
          const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
          if (Math.abs(area) > 1e-6) mesh.indices.push(indexOf(a), indexOf(b), indexOf(c))
        }
      }
      // Each triangle is cut along the zero line of each material's field in turn, the part
      // above it taking that material: a border runs as the field does, a straight line across
      // each triangle, where taking one material a triangle would draw it as steps of the grid.
      const triangle = (polygon: Corner[]) => {
        for (const [m, material] of FIELDED.entries()) {
          const [inside, outside] = split(polygon, m)
          lay(inside, material)
          polygon = outside
          if (polygon.length < 3) return
        }
        lay(polygon, GRASS)
      }
      const at = (i: number, j: number) => corners[j * (samples + 1) + i]
      for (let j = 0; j < samples; j++)
        for (let i = 0; i < samples; i++) {
          triangle([at(i, j), at(i, j + 1), at(i + 1, j)])
          triangle([at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)])
        }
      const name = `ground ${tx},${tz}`
      roots.push(
        gltf.node({
          name,
          mesh: gltf.mesh(
            name,
            // A material whose every piece in the tile was a sliver draws nothing there.
            [...byMaterial]
              .filter(([, { mesh }]) => mesh.indices.length)
              .map(([material, { mesh }]) => [mesh, materials[material]] as [Mesh, number]),
          ),
        }),
      )
      // The pieces of road over this tile: a ribbon 5 m wide, a quad every 4 m along each
      // stretch and one to its end, laid 12 cm over the ground.
      const inTile = (x: number, z: number) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE
      const ribbons: Mesh[] = []
      for (const road of roads)
        for (let k = 0; k + 1 < road.length; k++) {
          const [[ax, az], [bx, bz]] = [road[k], road[k + 1]],
            length = length2(bx - ax, bz - az),
            [ux, uz] = [(bx - ax) / length, (bz - az) / length]
          const along: number[] = []
          for (let t = 0; t < length - 0.01; t += STEP) along.push(t)
          along.push(length)
          // The samples whose centre lies in this tile — a straight stretch crosses a tile once —
          // and the first past it, so this piece meets the next tile's where its first sample is.
          const inside = along.flatMap((t, at) => (inTile(ax + ux * t, az + uz * t) ? [at] : []))
          if (!inside.length) continue
          const positions: number[] = [],
            normals: number[] = [],
            indices: number[] = []
          for (let at = inside[0]; at <= Math.min(inside.at(-1)! + 1, along.length - 1); at++) {
            const [cx, cz] = [ax + ux * along[at], az + uz * along[at]]
            for (const side of [-2.5, 2.5]) {
              const [px, pz] = [cx - uz * side, cz + ux * side]
              positions.push(px, heightAt(px, pz) + 0.12, pz)
              normals.push(...normalAt(px, pz))
            }
            const n = positions.length / 3
            if (n >= 4) indices.push(n - 4, n - 3, n - 2, n - 3, n - 1, n - 2)
          }
          if (indices.length) ribbons.push({ positions, normals, uvs: [], indices })
        }
      // A disc 5 m across at each point of a road in this tile, 11 cm over the ground, just under
      // the ribbons: it fills the wedge two stretches leave where the road turns, and rounds its
      // ends.
      const points = new Set<string>()
      for (const [x, z] of roads.flat()) {
        const key = `${x},${z}`
        if (points.has(key) || !inTile(x, z)) continue
        points.add(key)
        const positions = [x, heightAt(x, z) + 0.11, z],
          normals = [...normalAt(x, z)],
          indices: number[] = []
        for (let k = 0; k < 16; k++) {
          const [px, pz] = [x + 2.5 * Math.cos((k * TAU) / 16), z - 2.5 * Math.sin((k * TAU) / 16)]
          positions.push(px, heightAt(px, pz) + 0.11, pz)
          normals.push(...normalAt(px, pz))
          indices.push(0, 1 + k, 1 + ((k + 1) % 16))
        }
        ribbons.push({ positions, normals, uvs: [], indices })
      }
      if (ribbons.length) {
        const road = `road ${tx},${tz}`
        roots.push(
          gltf.node({ name: road, mesh: gltf.mesh(road, [[merge(ribbons), materials[GRAVEL]]]) }),
        )
      }
    }
  // The fields: each a sheet laid 10 cm over the ground, cut along its own edges, a quad every
  // 4 m along its own axes, in its crop's colour.
  for (const [k, { at, half, angle, crop }] of fields.entries()) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)],
      [nu, nv] = half.map((side) => Math.max(1, Math.round((2 * side) / STEP)))
    const positions: number[] = [],
      normals: number[] = [],
      indices: number[] = []
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [-half[0] + (2 * half[0] * i) / nu, -half[1] + (2 * half[1] * j) / nv],
          [x, z] = [at[0] + u * c + v * s, at[1] - u * s + v * c]
        positions.push(x, heightAt(x, z) + 0.1, z)
        normals.push(...normalAt(x, z))
        if (i && j) {
          const d = j * (nu + 1) + i
          indices.push(d - nu - 2, d - 1, d - nu - 1, d - nu - 1, d - 1, d)
        }
      }
    const name = `field ${k + 1}`
    roots.push(
      gltf.node({
        name,
        mesh: gltf.mesh(name, [[{ positions, normals, uvs: [], indices }, materials[crop]]]),
      }),
    )
  }
  gltf.node({ name: 'island', children: roots }, true)
  await gltf.write(resolve(directory, 'models'), 'island')
}

/** Writes the island's models under `models/`, Hero under `hero/` (from the model library
 *  `models`, its `hero.bin` placed beside by `LIBRARY_FILES`), and its world file,
 *  `island.t3dworld`, into `directory`. */
export async function writeIslandWorld(models: string, directory: string) {
  await mkdir(resolve(directory, 'models'), { recursive: true })
  await mkdir(resolve(directory, 'hero'), { recursive: true })
  await writeHero(models, resolve(directory, 'hero'))
  const { actors, fields, roads } = layout()
  await writeGround(directory, fields, roads)
  const simple: Record<string, (gltf: SceneGltf) => Parts> = {
    cottage,
    townhouse,
    farmhouse,
    barn,
    church,
    lighthouse,
    rock,
    haybale,
    boat,
    pier,
    sea,
  }
  for (const [name, build] of Object.entries(simple)) await writeModel(directory, name, build)
  // The trees' meshes go on as voxels far away (`shapePreservation: 'voxelize'`): their coarse
  // levels are bricks of 4³ voxels that keep a crown's volume and its shade where simplified
  // triangles would thin it out — Unreal's Nanite foliage. A level is voxels where its voxels are
  // finer than its triangles, as the spruce's tiers are from its first; the oak's round crown
  // simplifies so well that its triangles always win, so it names the level of its DAG from which
  // every level is voxels (`voxelLevel`, a mesh build setting its `extras` carry): its second,
  // its first left as triangles, which are cheap (`ISLAND_TREES`).
  for (const [name, { build, extras }] of Object.entries(ISLAND_TREES))
    await writeModel(directory, name, build, extras)
  await writeWall(directory)
  await writeWindmill(directory)

  // The world file: the ground and the sea first — the ground in the far field (`farField`): the
  // one object the view's primed depth draws, the coarse, small draw that gives the cut an
  // occluder when the view has no depth of the image before, which the page turns on
  // (`world.hiz`, `hizPrime`); the sea loaded with the scene and in no HLOD: it lies everywhere,
  // there is nothing to stand in for —, then every placed model.
  const placed = actors.map(({ id, model, at: [x, z], y, angle, scale, settings }) => ({
    id,
    source: model === 'hero' ? 'hero/hero.gltf' : `models/${model}.gltf`,
    translation: [mm(x), mm(y ?? ground(x, z)), mm(z)],
    ...(angle ? { rotation: yaw(angle) } : {}),
    ...(scale !== 1 ? { scale: [mm(scale), mm(scale), mm(scale)] } : {}),
    ...(settings ? { settings } : {}),
  }))
  const world = {
    format: 'trillion3d-world-1',
    actors: [
      { id: 'island', source: 'models/island.gltf', settings: { farField: true } },
      {
        id: 'sea',
        source: 'models/sea.gltf',
        settings: { spatiallyLoaded: false, hlodInclude: false },
      },
      ...placed,
    ],
  }
  await writeFile(resolve(directory, 'island.t3dworld'), `${JSON.stringify(world, null, 1)}\n`)
}
