import { HALF_PI } from '#engine/packages/math/src/constants.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { geometry, type Geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import type { HlodOptions } from '#engine/packages/sdk-core/src/contracts/hlodOptions.ts'
import { SceneGltf, yaw } from './gltf-scene.ts'
import { fromGeometry, merge, moved, solid, type Mesh } from './mesh.ts'
import type { Vec3 } from './random.ts'
import { icosphere } from './solids.ts'

/**
 * `hlod-layers`: one hamlet three times over, side by side on a green — a cottage, a barn, a church
 * tower, a well, a garden fenced with posts and rails, a low wall with a gateway, three trees —,
 * each copy streamed and stood in for by a chain of HLOD layers of its own (`HAMLETS_HLOD`): the
 * west copy's far stand-in merged, the middle one's approximated, the east one's simplified. Every
 * shape is written here in metres, untextured; nothing is downloaded.
 */

/** The hamlets' chains, west to east: each the first layer its objects are marked for
 *  (`extras.hlod`, `HLOD_MARK`), the objects themselves, and the layer that builds their stand-in. */
const CHAINS = ['merge', 'approximate', 'simplify'] as const

/** Where the copies stand: their middles 26 m apart along x, all in one cell of the partition's
 *  main grid (128 m from the origin, the reference's) and of each HLOD grid above it, so each chain
 *  builds one stand-in of its whole hamlet. */
const MIDDLES: readonly Vec3[] = [
  [38, 0, 64],
  [64, 0, 64],
  [90, 0, 64],
]

/**
 * THE HLOD, in the expert form (`resolveHlod`): three chains of two layers, the objects of each
 * hamlet marked for the first layer of one. Each first layer is `instanced`, the objects themselves
 * (HLOD 0); its parent builds the actor that stands for the cell far away (HLOD 1), the same
 * hamlet three ways:
 * - `merged` (`merge`): every object's own mesh at its lowest detail (`lodSelection: 'lowest'`),
 *   merged into one mesh wearing one atlas of their materials (`mergeMaterials`, 512 texels a side,
 *   `textureSize`): every post and every rail is still there;
 * - `approximated` (`approximate`): a closed shell of the hamlet read on voxels of 40 cm
 *   (`accuracy`), simplified within 15 cm (`deviation`), the materials baked onto it from views
 *   (512 texels): thin parts thickened or dropped, gaps closed, hidden faces gone;
 * - `simplified` (`simplify`): the hamlet remeshed through its volume on voxels of 30 cm
 *   (`simplification.voxel`), its materials carried onto the new mesh by rays (512 texels).
 * The ground is marked for none and no rule names it: it has no stand-in.
 */
export const HAMLETS_HLOD: HlodOptions = {
  layers: [
    { name: 'merge0', builder: 'instanced', parent: 'merged' },
    {
      name: 'merged',
      builder: 'merge',
      lodSelection: 'lowest',
      mergeMaterials: true,
      textureSize: 512,
    },
    { name: 'approximate0', builder: 'instanced', parent: 'approximated' },
    {
      name: 'approximated',
      builder: 'approximate',
      accuracy: 0.4,
      deviation: 0.15,
      textureSize: 512,
    },
    { name: 'simplify0', builder: 'instanced', parent: 'simplified' },
    {
      name: 'simplified',
      builder: 'simplify',
      simplification: { voxel: 0.3 },
      textureSize: 512,
    },
  ],
}

/** An sdk-core shape as a scene mesh, untextured. */
const part = (shape: Geometry): Mesh => ({ ...fromGeometry(shape), uvs: [] })

/** A box of `size` whose centre is `at`. */
const block = ([sx, sy, sz]: Vec3, [x, y, z]: Vec3) =>
  part(geometry.box(sx, sy, sz).translate(x, y, z))

/** A convex solid of flat faces, each its own corners, every face wound to face away from
 *  `inside`, a point within it. */
function facets(faces: readonly (readonly Vec3[])[], inside: Vec3): Mesh {
  const positions: number[] = [],
    indices: number[] = []
  for (const face of faces) {
    const [a, b, c] = face,
      u = b.map((value, k) => value - a[k]),
      w = c.map((value, k) => value - a[k]),
      normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      away = normal.reduce((sum, value, k) => sum + value * (a[k] - inside[k]), 0) > 0,
      wound = away ? face : [...face].reverse(),
      base = positions.length / 3
    for (const point of wound) positions.push(...point)
    for (let k = 1; k + 1 < wound.length; k++) indices.push(base, base + k, base + k + 1)
  }
  return solid(positions, indices)
}

/** The attic under a pitched roof: walls `width` along x and `depth` along z, the eaves at `y`, the
 *  ridge `rise` above them along x; its two gables and its two slopes, closed underneath. */
function gable(width: number, depth: number, rise: number, y: number): Mesh {
  const [w, d] = [width / 2, depth / 2]
  const eave = (x: number, z: number): Vec3 => [x, y, z],
    ridge = (x: number): Vec3 => [x, y + rise, 0]
  return facets(
    [
      [eave(w, -d), ridge(w), eave(w, d)],
      [eave(-w, -d), ridge(-w), eave(-w, d)],
      [eave(-w, d), eave(w, d), ridge(w), ridge(-w)],
      [eave(-w, -d), eave(w, -d), ridge(w), ridge(-w)],
      [eave(-w, -d), eave(w, -d), eave(w, d), eave(-w, d)],
    ],
    [0, y + rise / 3, 0],
  )
}

/** The roof over that attic: two slabs `thickness` thick from the ridge down past the eaves and the
 *  gables by `overhang`. */
function roof(
  width: number,
  depth: number,
  rise: number,
  y: number,
  overhang = 0.4,
  thickness = 0.18,
) {
  const angle = Math.atan2(rise, depth / 2),
    length = length2(depth / 2, rise) + overhang,
    [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  return merge(
    [-1, 1].map((side) =>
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
    ),
  )
}

/** A square pyramid of `side` at its foot, at `y`, `height` tall: a tower's spire. */
function pyramid(side: number, height: number, y: number): Mesh {
  const h = side / 2,
    apex: Vec3 = [0, y + height, 0],
    foot = [
      [-h, y, -h],
      [h, y, -h],
      [h, y, h],
      [-h, y, h],
    ] as const satisfies readonly Vec3[]
  return facets(
    [...foot.map((corner, k) => [corner, foot[(k + 1) % 4], apex]), foot],
    [0, y + height / 4, 0],
  )
}

/** The parts of an object, one mesh per material, as `SceneGltf.mesh` takes them. */
type Parts = [Mesh, number][]

/** Writes `hamlets.gltf` and `hamlets.bin` into `directory`. */
export async function writeHamlets(directory: string) {
  const gltf = new SceneGltf()
  // Base colours are linear, as glTF stores them.
  const look = (name: string, colour: Vec3, roughness = 0.85) =>
    gltf.material(name, colour, { roughness })
  const plaster = look('plaster', [0.74, 0.7, 0.62], 0.9),
    tiles = look('red tiles', [0.36, 0.08, 0.04], 0.75),
    slate = look('slate', [0.07, 0.08, 0.1], 0.6),
    barnRed = look('barn red', [0.3, 0.045, 0.025]),
    stone = look('pale stone', [0.55, 0.52, 0.46], 0.9),
    timber = look('dark timber', [0.15, 0.08, 0.04]),
    glass = look('glass', [0.015, 0.02, 0.03], 0.1),
    leaves = look('leaves', [0.05, 0.16, 0.04], 0.95),
    bark = look('bark', [0.12, 0.08, 0.05], 0.95),
    grass = look('grass', [0.11, 0.2, 0.06], 1)

  // Each object of a hamlet: its parts about its own foot, where it stands in the hamlet, and its
  // turn about +y. The windows are panes of glass a few centimetres proud of the walls.
  const objects: [name: string, parts: Parts, at: Vec3, turn?: number][] = [
    [
      'cottage',
      [
        [merge([block([7, 3, 5], [0, 1.5, 0]), gable(7, 5, 2.2, 3)]), plaster],
        [roof(7, 5, 2.2, 3), tiles],
        [block([0.6, 2.2, 0.6], [2.2, 4.6, -0.9]), stone],
        [block([1, 2, 0.1], [-1, 1, 2.53]), timber],
        [
          merge(
            [-2, 2].flatMap((x) => [-1, 1].map((s) => block([0.9, 1, 0.08], [x, 1.6, s * 2.52]))),
          ),
          glass,
        ],
      ],
      [-4.5, 0, -3.5],
    ],
    [
      'barn',
      [
        [merge([block([8, 4, 6], [0, 2, 0]), gable(8, 6, 3, 4)]), barnRed],
        [roof(8, 6, 3, 4, 0.5), slate],
        [block([0.1, 3, 2.6], [-4.03, 1.5, 0]), timber],
      ],
      [5, 0, -4],
      HALF_PI,
    ],
    [
      'tower',
      [
        [block([3, 8, 3], [0, 4, 0]), stone],
        [pyramid(3.4, 3.2, 8), slate],
        [
          merge([
            block([0.5, 1.2, 0.08], [0, 6.2, 1.53]),
            block([0.5, 1.2, 0.08], [0, 6.2, -1.53]),
            block([0.08, 1.2, 0.5], [1.53, 6.2, 0]),
            block([0.08, 1.2, 0.5], [-1.53, 6.2, 0]),
          ]),
          glass,
        ],
      ],
      [-6, 0, 4.5],
    ],
    // The garden's fence, open to the west: posts 10 cm square every metre, two rails 4 cm thick.
    [
      'fence',
      [
        [
          merge([
            ...[-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5].flatMap((x) =>
              [-2.5, 2.5].map((z) => block([0.1, 1.1, 0.1], [x, 0.55, z])),
            ),
            ...[-1.5, -0.5, 0.5, 1.5].map((z) => block([0.1, 1.1, 0.1], [3.5, 0.55, z])),
            ...[0.45, 0.9].flatMap((y) => [
              block([7, 0.07, 0.04], [0, y, -2.5]),
              block([7, 0.07, 0.04], [0, y, 2.5]),
              block([0.04, 0.07, 5], [3.5, y, 0]),
            ]),
          ]),
          timber,
        ],
      ],
      [5, 0, 4.5],
    ],
    [
      'well',
      [
        [part(geometry.cylinder(0.75, 0.75, 0.8, 20).translate(0, 0.4, 0)), stone],
        [
          merge([
            block([0.12, 1.9, 0.12], [-0.65, 0.95, 0]),
            block([0.12, 1.9, 0.12], [0.65, 0.95, 0]),
            roof(1.6, 1.1, 0.4, 1.9, 0.15, 0.06),
          ]),
          timber,
        ],
      ],
      [0.5, 0, 1.5],
    ],
    // A low wall of stone along the front, a gateway 1.4 m wide and 2 m high in its middle.
    [
      'gateway',
      [
        [
          merge([
            block([2.8, 0.9, 0.4], [-2.6, 0.45, 0]),
            block([2.8, 0.9, 0.4], [2.6, 0.45, 0]),
            block([0.5, 2, 0.5], [-0.95, 1, 0]),
            block([0.5, 2, 0.5], [0.95, 1, 0]),
            block([2.4, 0.35, 0.5], [0, 2.175, 0]),
          ]),
          stone,
        ],
      ],
      [-3.5, 0, 8.5],
    ],
    ...(
      [
        [4, 0, 4],
        [6.5, 0, 5.6],
        [0.5, 0, -8.5],
      ] as const satisfies readonly Vec3[]
    ).map((at, k): [string, Parts, Vec3] => [
      `tree ${k + 1}`,
      [
        [part(geometry.cylinder(0.13, 0.18, 2.6, 8).translate(0, 1.3, 0)), bark],
        [
          moved(
            icosphere(2, () => 1.6 + 0.2 * k),
            [0, 3.9 + 0.2 * k, 0],
          ),
          leaves,
        ],
      ],
      at,
    ]),
  ]

  // Each object's mesh written once, placed in each hamlet by a node marked for its chain's first
  // layer.
  for (const [name, parts, [x, y, z], turn] of objects) {
    const mesh = gltf.mesh(name, parts)
    CHAINS.forEach((chain, k) => {
      const [mx, my, mz] = MIDDLES[k]
      gltf.node(
        {
          name: `${chain} ${name}`,
          mesh,
          translation: [mx + x, my + y, mz + z],
          ...(turn ? { rotation: yaw(turn) } : {}),
          extras: { hlod: `${chain}0` },
        },
        true,
      )
    })
  }
  // The green under the three hamlets, in the same cell: no layer takes it.
  const green = gltf.mesh('green', [[block([120, 0.2, 60], [0, -0.1, 0]), grass]])
  gltf.node({ name: 'green', mesh: green, translation: [64, 0, 64] }, true)
  await gltf.write(directory, 'hamlets')
}
