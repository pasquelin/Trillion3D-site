import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import type { MeshBuildSettings } from '#engine/packages/sdk-core/src/contracts/meshBuildOptions.ts'
import { smoothstep } from '../../../site/maths.ts'
import { SceneGltf, turn } from './gltf-scene.ts'
import type { Mesh } from './mesh.ts'
import { fromGeometry, merge, moved } from './mesh.ts'
import { blur, normalMap, png, raster, valueNoise, type Raster } from './raster.ts'
import { randomStream, snap, type RandomStream, type Vec3 } from './random.ts'
import { box } from './solids.ts'

/** Texels a side of every map: one tile is 2 m, so a texel is about 2 mm. */
const SIZE = 1024
/** Metres a tile of every map covers. */
const TILE = 2
/** How far the heights move the surface, in metres: the height 1 lies this far out from the
 *  height `CENTER`, which stays where the surface is (`displacementMaps`' `magnitude`, `center`). */
export const RELIEF = {
  wall: { magnitude: 0.07, center: 0.5 },
  ground: { magnitude: 0.045, center: 0.5 },
} as const
/** The error the compiler holds the baked relief to, in percent of the mesh's size
 *  (`meshBuild`'s `trimmedError`): a few millimetres on these meshes. */
const TRIMMED_ERROR = 0.035

/** The wall: 8 m long along x, 3.2 m high, 0.6 m thick, its face toward +z at z = 0; at its west
 *  end it turns a corner and runs 5 m toward +z, so the yard is closed on two sides. */
const WALL = { length: 8, height: 3.2, thickness: 0.6, return: 5 } as const

/** The bench in the yard: a block of polished granite, 1.6 m long, 0.45 m high and 0.5 m deep, its
 *  foot at `at`, its arrises bevelled 3.5 cm, and on its top a ball of the same stone, 0.2 m in
 *  radius, cut in 24 meridians and 16 parallels. */
const BENCH = { at: [1.2, 0, 1.8], size: [1.6, 0.45, 0.5], bevel: 0.035, ball: 0.2 } as const

/**
 * How the compiler builds the normals of each copy of the bench, named in its mesh's own `extras`
 * (`meshBuild`'s settings, read from the mesh itself, `MeshBuildSettings`): `rebuilt`, every normal
 * rebuilt from the triangles, each triangle counted alike (`recomputeNormals`, the default);
 * `weighted`, each triangle weighed by its area times its angle at the vertex
 * (`computeWeightedNormals`); `kept`, the normals the model was written with
 * (`recomputeNormals: false`). A normal is the compiler's: nothing of it changes at run time.
 */
const BENCH_NORMALS = {
  rebuilt: { recomputeNormals: true, computeWeightedNormals: false },
  weighted: { recomputeNormals: true, computeWeightedNormals: true },
  kept: { recomputeNormals: false },
} as const satisfies Record<string, MeshBuildSettings>

/**
 * A block `sx` by `sy` by `sz` on the origin, each arris bevelled `bevel` wide, all of it one smooth
 * surface: each corner has three vertices, one on each face it meets, shared by that face, its two
 * bevels and the corner's triangle, so a rebuild of the normals averages across all of them. The
 * normals written are each vertex's face's — a broad face flat to its edge, a bevel turning from one
 * face to the next —, the ones a modeller of hard surfaces writes. No texture coordinates.
 */
function bevelledBlock([sx, sy, sz]: Vec3, bevel: number): Mesh {
  const half = [sx / 2, sy / 2, sz / 2]
  const mesh: Mesh = { positions: [], normals: [], uvs: [], indices: [] },
    made = new Map<string, number>()
  // The vertex of the corner of `signs` on the face across `axis`.
  const at = (signs: readonly number[], axis: number) => {
    const key = `${signs.join()}|${axis}`
    if (!made.has(key)) {
      made.set(key, mesh.positions.length / 3)
      signs.forEach((s, a) => {
        mesh.positions.push(s * (a === axis ? half[a] : half[a] - bevel))
        mesh.normals.push(a === axis ? s : 0)
      })
    }
    return made.get(key)!
  }
  const point = (v: number) => mesh.positions.slice(v * 3, v * 3 + 3)
  // A polygon as a fan, wound to face away from the middle (the block is convex about it).
  const polygon = (corners: number[]) => {
    const [a, b, c] = corners.slice(0, 3).map(point),
      u = b.map((x, k) => x - a[k]),
      w = c.map((x, k) => x - a[k]),
      n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const outward = n[0] * a[0] + n[1] * a[1] + n[2] * a[2] > 0
    const wound = outward ? corners : [...corners].reverse()
    for (let k = 1; k + 1 < wound.length; k++) mesh.indices.push(wound[0], wound[k], wound[k + 1])
  }
  const SIGNS = [-1, 1]
  const AROUND = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
  for (let axis = 0; axis < 3; axis++) {
    const [b, c] = [(axis + 1) % 3, (axis + 2) % 3]
    // The broad face across `axis`, on either side.
    for (const s of SIGNS)
      polygon(
        AROUND.map(([u, v]) => at(Object.assign([0, 0, 0], { [axis]: s, [b]: u, [c]: v }), axis)),
      )
    // The bevels along `c`, between the faces across `axis` and across `b`.
    for (const s of SIGNS)
      for (const t of SIGNS) {
        const corner = (v: number) => Object.assign([0, 0, 0], { [axis]: s, [b]: t, [c]: v })
        polygon([at(corner(-1), axis), at(corner(1), axis), at(corner(1), b), at(corner(-1), b)])
      }
  }
  // The corners' triangles, each joining its three faces' vertices.
  for (const x of SIGNS)
    for (const y of SIGNS)
      for (const z of SIGNS) polygon([0, 1, 2].map((axis) => at([x, y, z], axis)))
  return mesh
}

/**
 * The bench's two parts, its foot at the origin: the bevelled block, and the ball on its top,
 * sdk-core's latitude–longitude sphere. The sphere's texture coordinates cut its vertices in two
 * along one meridian, its seam, and in 24 at each pole; its own normals run smooth across both. The
 * ball is tipped 40° and turned so its seam and its north pole face the page's opening view, from
 * (3.4, 1.2, 5.6): the sphere's seam lies on its +x meridian, tipped toward +x, then turned about
 * +y until +x points at that view's ground direction from the ball, (1.75, 3.8).
 */
function bench() {
  const [, height] = BENCH.size
  const block = moved(bevelledBlock(BENCH.size, BENCH.bevel), [0, height / 2, 0])
  const ball = fromGeometry(
    geometry
      .sphere(BENCH.ball, 24, 16)
      .rotateZ(-0.7)
      .rotateY(Math.atan2(-3.8, 1.75))
      .translate(0.45, height + BENCH.ball, 0),
  )
  return { block, ball }
}

/** A height field in [0, 1], one value a texel, with the lattice noise `valueNoise` draws. */
type Field = Float64Array

const at = (field: Field, x: number, y: number) =>
  field[(((y % SIZE) + SIZE) % SIZE) * SIZE + (((x % SIZE) + SIZE) % SIZE)]

/**
 * Courses of blocks that tile: each course `rows` of the tile high, cut into blocks of random
 * lengths between `shortest` and `longest` texels that fill the tile's width exactly, the course
 * shifted at random so no joint lines up with the next. Calls `paint(x, y, block, edge, u, v)` for
 * every texel: the block's number (one per block of the tile), its distance in texels to the
 * nearest joint's centre line (0 on the joint), and where it lies in its block, in texels from the
 * block's start along the course and from the course's foot.
 */
function courses(
  random: RandomStream,
  rows: number,
  [shortest, longest]: readonly [number, number],
  paint: (x: number, y: number, block: number, edge: number, u: number, v: number) => void,
) {
  const height = SIZE / rows
  let block = 0
  for (let row = 0; row < rows; row++) {
    const cuts: number[] = []
    for (let x = 0; x < SIZE - shortest;) {
      cuts.push(x)
      x += Math.round(random.uniform(shortest, longest))
    }
    const shift = Math.round(random.uniform(0, SIZE)),
      first = block
    block += cuts.length
    for (let y = Math.round(row * height); y < Math.round((row + 1) * height); y++)
      for (let x = 0; x < SIZE; x++) {
        const along = (x + shift) % SIZE
        let k = cuts.length - 1
        while (cuts[k] > along) k--
        const end = k + 1 < cuts.length ? cuts[k + 1] : SIZE
        const edge = Math.min(
          along - cuts[k],
          end - along,
          y - row * height,
          (row + 1) * height - y,
        )
        paint(x, y, first + k, edge, along - cuts[k], y - row * height)
      }
  }
  return block
}

/** The height, the colour and the normal maps of one surface, as PNGs. */
interface Maps {
  height: Uint8Array
  colour: Uint8Array
  normal: Uint8Array
}

/** The maps' PNGs from a height field and a colour image; the normal map leans as far as the
 *  baked relief does, `magnitude` metres for the height 1, so both copies shade alike. */
function maps(height: Field, colour: Raster, magnitude: number): Maps {
  const image = raster(SIZE, [0])
  image.data.set(height.map((value) => snap(value) * 255))
  const field = raster(SIZE, [0])
  field.data.set(height)
  // The normal map's slope is (Δheight × magnitude) over the two texels the difference spans.
  return {
    height: png(image),
    colour: png(colour),
    // Read from the heights softened by a texel: the finest grain is the colour map's.
    normal: png(normalMap(blur(field, 0.8), magnitude / (2 * (TILE / SIZE)))),
  }
}

/**
 * Dressed sandstone in courses of a third of a metre: blocks 40 to 80 cm long, each a little
 * proud or set back, tilted, its arrises rounded and its face tooled, between mortar joints 2 cm
 * wide and set 3 cm back.
 */
function ashlar(): Maps {
  const random = randomStream(23),
    chisel = valueNoise(SIZE, 16, 4, random),
    grain = valueNoise(SIZE, 64, 3, random),
    stain = valueNoise(SIZE, 3, 3, random),
    height: Field = new Float64Array(SIZE * SIZE),
    colour = raster(SIZE, [0, 0, 0]),
    joint = 0.009 * (SIZE / TILE),
    bevel = 0.025 * (SIZE / TILE)
  const blocks = Array.from({ length: 64 }, () => ({
    rise: random.uniform(0.72, 1),
    tilt: [random.uniform(-1, 1), random.uniform(-1, 1)],
    tone: random.uniform(0.78, 1.12),
    warm: random.uniform(-0.06, 0.06),
  }))
  courses(random, 6, [0.4 * (SIZE / TILE), 0.8 * (SIZE / TILE)], (x, y, b, edge, u, v) => {
    const block = blocks[b % blocks.length],
      // Inside the joint the mortar; past it a rounded arris up to the block's face.
      face = smoothstep(clampLowWins((edge - joint) / bevel, 0, 1)),
      tooled = (chisel[y * SIZE + x] - 0.5) * 0.22 + (grain[y * SIZE + x] - 0.5) * 0.06,
      slope = (block.tilt[0] * (u - 150) + block.tilt[1] * (v - 85)) * 0.0004,
      mortar = 0.12 + (grain[y * SIZE + x] - 0.5) * 0.05,
      stone = block.rise * 0.82 + tooled + slope
    height[y * SIZE + x] = clampLowWins(mortar + (stone - mortar) * face, 0, 1)
    const weather = 0.82 + 0.3 * stain[y * SIZE + x],
      shade =
        block.tone *
        weather *
        (0.9 + 0.2 * chisel[y * SIZE + x]) *
        (0.96 + 0.08 * grain[y * SIZE + x]) *
        (0.84 + 0.16 * smoothstep(clampLowWins((edge - joint) / (3 * bevel), 0, 1))),
      sand = [196 + 40 * block.warm * 4, 168, 132 - 30 * block.warm * 4].map((v) => v * shade),
      lime = [132, 124, 112].map((v) => v * (0.9 + 0.2 * grain[y * SIZE + x]))
    ;[0, 1, 2].forEach(
      (k) => (colour.data[(y * SIZE + x) * 3 + k] = lime[k] + (sand[k] - lime[k]) * face),
    )
  })
  return maps(height, colour, RELIEF.wall.magnitude)
}

/**
 * Granite setts, 10 by 20 cm, laid in courses: every sett dressed flat with rounded arrises, a
 * little high or low and tilted, its face rough, in joints of sand 1.5 cm wide and 2 cm deep.
 */
function setts(): Maps {
  const random = randomStream(41),
    rough = valueNoise(SIZE, 32, 4, random),
    speckle = valueNoise(SIZE, 256, 2, random),
    height: Field = new Float64Array(SIZE * SIZE),
    colour = raster(SIZE, [0, 0, 0]),
    joint = 0.0075 * (SIZE / TILE),
    dome = 0.016 * (SIZE / TILE)
  const stones = Array.from({ length: 97 }, () => ({
    rise: random.uniform(0.78, 1),
    tone: random.uniform(0.7, 1.15),
    hue: random.integer(4),
    tilt: random.uniform(-0.08, 0.08),
  }))
  // Grey, blue-grey, pink and a warm buff granite.
  const granites = [
    [150, 148, 146],
    [128, 134, 142],
    [160, 138, 130],
    [158, 146, 122],
  ]
  courses(random, 20, [0.2 * (SIZE / TILE), 0.2 * (SIZE / TILE) + 0.5], (x, y, s, edge, u) => {
    const stone = stones[s % stones.length],
      face = clampLowWins((edge - joint) / dome, 0, 1),
      domed = Math.sqrt(face * (2 - face)),
      top = stone.rise * 0.78 + (rough[y * SIZE + x] - 0.5) * 0.14 + stone.tilt * (u / 51 - 1),
      sand = 0.18 + (speckle[y * SIZE + x] - 0.5) * 0.08
    height[y * SIZE + x] = clampLowWins(edge < joint ? sand : sand + (top - sand) * domed, 0, 1)
    const grey = granites[stone.hue].map(
        (v) => v * stone.tone * (0.75 + 0.5 * speckle[y * SIZE + x]),
      ),
      grit = [92, 80, 62].map((v) => v * (0.85 + 0.3 * rough[y * SIZE + x]))
    ;[0, 1, 2].forEach(
      (k) =>
        (colour.data[(y * SIZE + x) * 3 + k] =
          edge < joint ? grit[k] : grit[k] + (grey[k] - grit[k]) * Math.min(1, domed * 3)),
    )
  })
  return maps(height, colour, RELIEF.ground.magnitude)
}

/**
 * A wall-washer's photometry as an IES file (IESNA LM-63-2002, type C, symmetric about its axis):
 * a tight beam of 9000 candela to 8 degrees, a shoulder to 20, the faint ring its reflector
 * throws at 27 and a little spill that dies by 60. Aimed up a wall from its foot, it draws the tall
 * scallop such lamps are chosen for.
 */
function wallWasher() {
  const angles = Array.from({ length: 91 }, (_, k) => k)
  const candela = angles.map((angle) => {
    const beam = 1 - smoothstep(clampLowWins((angle - 8) / 12, 0, 1)),
      ring = 0.12 * Math.exp(-(((angle - 27) / 3) ** 2)),
      spill = 0.012 * (1 - smoothstep(clampLowWins((angle - 20) / 40, 0, 1)))
    return Math.round(9000 * (beam * 0.988 + ring + spill))
  })
  const rows = (values: number[]) =>
    Array.from({ length: Math.ceil(values.length / 10) }, (_, r) =>
      values.slice(r * 10, r * 10 + 10).join(' '),
    )
  return [
    'IESNA:LM-63-2002',
    '[TEST] written in code for the Trillion3D examples, no measurement',
    '[MANUFAC] Trillion3D examples',
    '[LUMCAT] wall-washer',
    '[LUMINAIRE] Wall-washer, a tight beam with a reflector ring, for grazing a wall from its foot',
    '[OTHER] CC0 1.0',
    'TILT=NONE',
    // One lamp, absolute photometry, a multiplier of 1, 91 vertical angles, 1 horizontal angle,
    // type C, metres, a luminous opening of 8 cm by 8 cm.
    `1 -1 1 ${angles.length} 1 1 2 0.08 0.08 0`,
    '1 1 12',
    ...rows(angles),
    '0',
    ...rows(candela),
    '',
  ].join('\r\n')
}

/**
 * `a-model-with-its-details-baked`: a sandstone wall on a floor of granite setts, at dusk, twice
 * over in one file. Each copy draws the same textures, colour and normal map; the `baked` copy's
 * meshes also name their height maps (`extras.displacementMaps`, with `trimmedError`): the
 * compiler tessellates them where the height asks and moves the new vertices along their normals
 * (`displace`), so the relief is in their triangles — silhouettes, cast shadows, parallax. The
 * `flat` copy names none and keeps its twelve triangles. Three wall-washers at the wall's foot wear
 * a photometric profile the compiler reads from an IES file beside the scene and cooks into the
 * cache (`extras.iesProfile`, `light_profile`). A bench of polished granite stands in the yard three
 * times over, each copy's normals built another way (`BENCH_NORMALS`).
 */
export async function writeDetailsBaked(directory: string) {
  const gltf = new SceneGltf()
  const files = { wall: ashlar(), ground: setts() }
  for (const [name, { height, colour, normal }] of Object.entries(files)) {
    await writeFile(resolve(directory, `${name}-height.png`), height)
    await writeFile(resolve(directory, `${name}.png`), colour)
    await writeFile(resolve(directory, `${name}-normal.png`), normal)
  }
  await writeFile(resolve(directory, 'wall-washer.ies'), wallWasher())
  const sandstone = gltf.material('sandstone', [1, 1, 1], {
      roughness: 0.85,
      texture: 'wall.png',
      normalTexture: 'wall-normal.png',
    }),
    granite = gltf.material('granite setts', [1, 1, 1], {
      roughness: 0.7,
      texture: 'ground.png',
      normalTexture: 'ground-normal.png',
    })
  // The height maps are textures of the file that no material reads: the compiler alone does.
  const heightTexture = (uri: string) => {
    const images = (gltf.document.images ??= []),
      textures = (gltf.document.textures ??= [])
    images.push({ uri })
    return textures.push({ sampler: 0, source: images.length - 1 }) - 1
  }
  const relief = {
    wall: { texture: { index: heightTexture('wall-height.png') }, ...RELIEF.wall },
    ground: { texture: { index: heightTexture('ground-height.png') }, ...RELIEF.ground },
  }
  // Every face of the wall in metres over a 2 m tile; the ground a slab whose top is at zero.
  const wall: Mesh = merge([
    moved(box(WALL.length, WALL.height, WALL.thickness, 1 / TILE), [
      0,
      WALL.height / 2,
      -WALL.thickness / 2,
    ]),
    moved(box(WALL.thickness, WALL.height, WALL.return, 1 / TILE), [
      -WALL.length / 2 + WALL.thickness / 2,
      WALL.height / 2,
      WALL.return / 2,
    ]),
  ])
  const ground: Mesh = moved(box(10, 0.3, 7.5, 1 / TILE), [0.6, -0.15, 2.9])
  const primitives = {
    wall: gltf.primitive(wall, sandstone),
    ground: gltf.primitive(ground, granite),
  }
  const mesh = (name: string, part: 'wall' | 'ground', baked: boolean) => {
    const index = gltf.mesh(`${name} ${baked ? 'baked' : 'flat'}`, [primitives[part]])
    if (baked)
      (gltf.document.meshes[index] as { extras?: object }).extras = {
        displacementMaps: [relief[part]],
        trimmedError: TRIMMED_ERROR,
      }
    return index
  }
  const copy = (baked: boolean) =>
    gltf.node(
      {
        name: baked ? 'baked' : 'flat',
        children: [
          gltf.node({
            name: `wall ${baked ? 'baked' : 'flat'}`,
            mesh: mesh('wall', 'wall', baked),
          }),
          gltf.node({
            name: `ground ${baked ? 'baked' : 'flat'}`,
            mesh: mesh('ground', 'ground', baked),
          }),
        ],
      },
      true,
    )
  copy(true)
  copy(false)

  // THE BENCH, three copies at one place, the same triangles and the same normals written, each
  // mesh naming how the compiler builds its normals (`BENCH_NORMALS`): the page shows one.
  const polished = gltf.material('polished granite', [0.3, 0.28, 0.26], { roughness: 0.22 })
  const { block, ball } = bench()
  for (const [name, extras] of Object.entries(BENCH_NORMALS)) {
    const index = gltf.mesh(`bench ${name}`, [
      [block, polished],
      [ball, polished],
    ])
    ;(gltf.document.meshes[index] as { extras?: object }).extras = extras
    // A parent of its own, as `baked` and `flat` have: the compile keeps a node with children by
    // its name, so the page finds each bench and hides the two it does not show.
    gltf.node(
      {
        name: `bench ${name}`,
        translation: BENCH.at,
        children: [gltf.node({ name: `bench ${name} granite`, mesh: index })],
      },
      true,
    )
  }

  // THE WALL-WASHERS: point lights 30 cm out from the wall's foot, each node's -Z aimed up the wall
  // and 8 degrees into it; the profile is read about that axis (`extras.iesProfile`).
  gltf.document.extensionsUsed = [...(gltf.document.extensionsUsed ?? []), 'KHR_lights_punctual']
  gltf.document.extensions = {
    KHR_lights_punctual: {
      lights: [
        {
          name: 'wall-washer',
          type: 'point',
          color: [1, 0.78, 0.52],
          intensity: 90,
          range: 12,
          extras: { iesProfile: 'wall-washer.ies' },
        },
      ],
    },
  }
  const aim = turn([1, 0, 0], ((90 - 8) * Math.PI) / 180)
  for (const x of [-2.7, 0, 2.7])
    gltf.node(
      {
        name: `wall-washer ${x}`,
        translation: [x, 0.12, 0.3],
        rotation: aim,
        extensions: { KHR_lights_punctual: { light: 0 } },
      },
      true,
    )
  await gltf.write(directory, 'courtyard')
}
