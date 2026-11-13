import { DEG2RAD, HALF_PI } from '#engine/packages/math/src/constants.ts'
import { multiplyQuaternion } from '#engine/packages/math/src/quaternion/quaternion.ts'
import type { LightmapBakeOption } from '#engine/packages/sdk-core/src/contracts/lightmapBakeAbi.ts'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SceneGltf, turn } from './gltf-scene.ts'
import { fromGeometry, merge, moved, type Mesh } from './mesh.ts'
import { blur, png, raster, valueNoise } from './raster.ts'
import { randomStream, snap } from './random.ts'
import { box, icosphere, torusKnot } from './solids.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'

/** The room's inside: 6 m across (x), 9 m long (z), 3.6 m high, its floor at zero. */
const ROOM = { x: 3, back: -5, front: 4, height: 3.6 } as const
/** The walls' thickness: the windows' reveals are as deep. */
const WALL = 0.35

/**
 * The sun's way through the windows: low in the west, a late afternoon's, so its light crosses the
 * room's width and climbs the far wall: `elevation` above the horizon and `heading` from the room's
 * width toward its back, both in degrees, and `lux`, its illuminance in the engine's units.
 */
const ROOM_SUN = { elevation: 17, heading: -14, lux: 14 } as const

/**
 * The bake of the room's volumetric lightmap, the compile job's `lightmapBake`
 * (`lightmapBakeAbi.ts`): the indirect light of the room's sun, traced on the CPU by the compiler
 * once and stored in a sparse grid of bricks of third-order spherical harmonics. A sample every
 * 25 cm (`detailCellSize`) inside the room's box (`volumes`), the volume in one piece
 * (`loadingCellSize` 0: a room is small enough to load whole), 2048 paths a sample
 * (`giSamples` × `qualityMultiplier`), ending in an irradiance cache built in 256 passes
 * (`irradianceCacheQuality`, twice the default: its blotches would show on the plain walls). No
 * sky light: the windows look out on a sky the bake does not shine, and the page draws none.
 */
export const ROOM_BAKE = {
  detailCellSize: 0.25,
  giSamples: 512,
  qualityMultiplier: 4,
  irradianceCacheQuality: 256,
  maxRefinementLevels: 3,
  loadingCellSize: 0,
  volumes: [
    [
      [-ROOM.x - 0.25, -0.25, ROOM.back - 0.25],
      [ROOM.x + 0.25, ROOM.height + 0.25, ROOM.front + 0.25],
    ],
  ],
} as const satisfies LightmapBakeOption

/**
 * The same bake made coarse, cooked from the same source into a cache of its own (`cache-coarse`,
 * `site-caches.ts`), for the page to set beside the fine one: a sample every metre in place of every
 * 25 cm (`detailCellSize`, sixty-four times fewer samples where the bricks are finest), 64 paths a
 * sample in place of 2048 (`giSamples` × `qualityMultiplier`), two levels of bricks in place of three
 * (`maxRefinementLevels`) and an irradiance cache built in 32 passes in place of 256
 * (`irradianceCacheQuality`). The bounce blurs and blotches, and its file shrinks.
 */
export const ROOM_BAKE_COARSE = {
  ...ROOM_BAKE,
  detailCellSize: 1,
  giSamples: 64,
  qualityMultiplier: 1,
  irradianceCacheQuality: 32,
  maxRefinementLevels: 2,
} as const satisfies LightmapBakeOption

/** The windows of the west wall (x = -3): each its centre along the room, all of one size. */
const WINDOWS = [-3.4, -0.5, 2.4]
const WINDOW = { width: 1.3, sill: 0.55, head: 3 } as const

/** An axis box from its lower corner to its upper one, its (u, v) in metres. */
const slab = (
  [x0, y0, z0]: readonly [number, number, number],
  [x1, y1, z1]: readonly [number, number, number],
): Mesh => moved(box(x1 - x0, y1 - y0, z1 - z0, 1), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])

/** Oak boards, 18 cm wide and of random lengths, painted at 1 px a 4 mm: 2 m of floor a tile. */
function oakBoards() {
  const size = 512,
    random = randomStream(31),
    grain = valueNoise(size, 4, 5, random),
    image = raster(size, [0, 0, 0]),
    board = size / 11,
    tones = Array.from({ length: 11 * 4 }, () => random.uniform(0.82, 1.12))
  const ends = Array.from({ length: 11 }, () => random.uniform(0, size))
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const row = Math.floor(x / board),
        along = (y + ends[row]) % size,
        piece = Math.floor(along / (size / 2)),
        tone = tones[row * 4 + piece],
        // Long streaks of grain down each board, and a dark joint at its sides and ends.
        streak = 0.85 + 0.3 * grain[(Math.floor(y / 3) * size + ((x * 7) % size)) % grain.length],
        joint = x % board < 1.2 || along % (size / 2) < 1.2 ? 0.45 : 1,
        shade = snap(tone * streak * joint)
      ;[176, 124, 82].forEach((value, k) => (image.data[(y * size + x) * 3 + k] = value * shade))
    }
  return png(blur(image, 0.6))
}

/**
 * `a-room-lit-in-advance`: a long gallery, closed on every side, lit by a low sun through three
 * tall windows in its west wall. The sun crosses the oak floor and climbs the far wall, painted
 * Pompeian red; the back wall is a deep teal, the rest white plaster under dark ceiling beams; white
 * plaster forms on plinths catch the colours the walls send back. Outside, a sunlit terrace and a
 * hedge. The sun is the scene's light
 * (`KHR_lights_punctual`): the engine draws its direct light, and the compiler bakes what it gives
 * after a bounce into the room's volumetric lightmap (`ROOM_BAKE`, cooked by `site-caches.ts`).
 */
export async function writeRoomLitInAdvance(directory: string) {
  const gltf = new SceneGltf()
  await writeFile(resolve(directory, 'oak.png'), oakBoards())
  const oak = gltf.material('oak boards', [1, 1, 1], { roughness: 0.55, texture: 'oak.png' }),
    plaster = gltf.material('white plaster', [0.8, 0.78, 0.74], { roughness: 0.9 }),
    red = gltf.material('pompeian red', [0.6, 0.1, 0.06], { roughness: 0.85 }),
    teal = gltf.material('deep teal', [0.06, 0.26, 0.3], { roughness: 0.85 }),
    beam = gltf.material('dark beams', [0.16, 0.1, 0.07], { roughness: 0.7 }),
    frame = gltf.material('window frames', [0.85, 0.84, 0.8], { roughness: 0.5 }),
    stone = gltf.material('plinth stone', [0.42, 0.4, 0.38], { roughness: 0.75 }),
    cast = gltf.material('plaster forms', [0.9, 0.89, 0.86], { roughness: 0.8 }),
    paving = gltf.material('terrace paving', [0.6, 0.55, 0.47], { roughness: 0.9 }),
    hedge = gltf.material('yew hedge', [0.07, 0.15, 0.06], { roughness: 1 })
  const { x, back, front, height } = ROOM
  const shell = (piece: Mesh, material: number) => [piece, material] as const

  // The west wall around its windows: under the sills, over the heads, and the piers between.
  const edges = [
    back - WALL,
    ...WINDOWS.flatMap((z) => [z - WINDOW.width / 2, z + WINDOW.width / 2]),
    front + WALL,
  ]
  const west: Mesh[] = [
    slab([-x - WALL, 0, back - WALL], [-x, WINDOW.sill, front + WALL]),
    slab([-x - WALL, WINDOW.head, back - WALL], [-x, height, front + WALL]),
  ]
  for (let i = 0; i < edges.length; i += 2)
    west.push(slab([-x - WALL, WINDOW.sill, edges[i]], [-x, WINDOW.head, edges[i + 1]]))
  // Each window's frame: a mullion and a transom, so its patch of sun is a window's picture.
  const frames: Mesh[] = WINDOWS.flatMap((z) => [
    slab([-x - 0.2, WINDOW.sill, z - 0.035], [-x - 0.12, WINDOW.head, z + 0.035]),
    slab(
      [-x - 0.2, 2.2 - 0.035, z - WINDOW.width / 2],
      [-x - 0.12, 2.2 + 0.035, z + WINDOW.width / 2],
    ),
    // A deep sill on the room side.
    slab(
      [-x - WALL, WINDOW.sill - 0.05, z - WINDOW.width / 2 - 0.08],
      [-x + 0.06, WINDOW.sill, z + WINDOW.width / 2 + 0.08],
    ),
  ])
  const walls = gltf.mesh('walls', [
    shell(merge(west), plaster),
    shell(slab([-x - WALL, height, back - WALL], [x + WALL, height + 0.2, front + WALL]), plaster),
    shell(slab([-x - WALL, 0, front], [x + WALL, height, front + WALL]), plaster),
    shell(slab([x, 0, back - WALL], [x + WALL, height, front + WALL]), red),
    shell(slab([-x - WALL, 0, back - WALL], [x + WALL, height, back]), teal),
    shell(merge(frames), frame),
  ])
  const floor = gltf.mesh('floor', [
    shell(
      moved(box(2 * x + 2 * WALL, 0.2, front - back + 2 * WALL, 0.5), [
        0,
        -0.1,
        (back + front) / 2,
      ]),
      oak,
    ),
  ])
  // Skirting along the three plain walls, and beams across the ceiling every two metres.
  const skirting = merge([
    slab([-x, 0, front - 0.03], [x, 0.14, front]),
    slab([x - 0.03, 0, back], [x, 0.14, front]),
    slab([-x, 0, back], [x, 0.14, back + 0.03]),
    slab([-x, 0, back], [-x + 0.03, 0.14, front]),
  ])
  const beams = merge(
    [-4, -2, 0, 2].map((z) => slab([-x, height - 0.3, z - 0.12], [x, height, z + 0.12])),
  )
  const trim = gltf.mesh('trim', [shell(skirting, frame), shell(beams, beam)])

  // The plaster forms on their plinths, each in a patch of sun or by the red wall, round an open
  // floor in the middle that the page's walker crosses: a sphere and a cube at the back, where the
  // last window's patch reaches the teal wall, a column in the far corner of the red one, and a
  // knot in the middle window's patch.
  const plinth = (cx: number, cz: number, side: number, top: number) =>
    slab([cx - side / 2, 0, cz - side / 2], [cx + side / 2, top, cz + side / 2])
  // The knot lies flat (`torusKnot` winds about y): at a radius of 0.24 m it spans 0.79 m across
  // (x from -0.355 to 0.432 of its centre) and 0.82 m deep, and its tube rises 0.192 m either side
  // of its centre. It rests on its three lowest crossings on a plinth 0.9 m square and 0.8 m high,
  // its centre shifted by half its lean in x and sunk 2 mm into the stone so no light shows under it.
  const KNOT = { x: 1.95, z: -1.7, plinth: 0.9, top: 0.8, radius: 0.24, low: 0.192 } as const
  const forms = [
    moved(
      icosphere(4, () => 0.42),
      [-1.8, 1.02, -3.9],
    ),
    moved(box(0.6, 0.6, 0.6), [0.5, 0.3, -4.2]),
    moved(fromGeometry(geometry.cylinder(0.16, 0.24, 2.1, 48)), [2.1, 1.15, -4.3]),
    moved(torusKnot([2, 3], KNOT.radius, 0.3 * KNOT.radius, [192, 24]), [
      KNOT.x - (0.432 - 0.355) / 2,
      KNOT.top + KNOT.low - 0.002,
      KNOT.z,
    ]),
  ]
  const sculpture = gltf.mesh('forms', [
    shell(
      merge([
        plinth(-1.8, -3.9, 0.7, 0.6),
        plinth(2.1, -4.3, 0.6, 0.1),
        plinth(KNOT.x, KNOT.z, KNOT.plinth, KNOT.top),
      ]),
      stone,
    ),
    shell(merge(forms), cast),
  ])
  // A long bench of dark wood under the windows.
  const bench = gltf.mesh('bench', [
    shell(
      merge([
        slab([-2.65, 0.42, -2.3], [-2.2, 0.48, 0.3]),
        slab([-2.6, 0, -2.2], [-2.25, 0.42, -2.1]),
        slab([-2.6, 0, 0.1], [-2.25, 0.42, 0.2]),
      ]),
      beam,
    ),
  ])

  // Outside the windows, in the sun: a paved terrace and, far enough that its shadow stops short of
  // the house, a low yew hedge — what the windows look out on. The terrace's light comes in too,
  // once bounced.
  const garden = gltf.mesh('garden', [
    shell(slab([-x - 30, -0.2, back - 16], [-x - WALL, 0, front + 16]), paving),
    shell(slab([-x - 26, 0, back - 16], [-x - 24.8, 1.2, front + 16]), hedge),
  ])

  const children = [
    gltf.node({ name: 'garden', mesh: garden }),
    gltf.node({ name: 'walls', mesh: walls }),
    gltf.node({ name: 'floor', mesh: floor }),
    gltf.node({ name: 'trim', mesh: trim }),
    gltf.node({ name: 'forms', mesh: sculpture }),
    gltf.node({ name: 'bench', mesh: bench }),
  ]
  // THE SUN: a glTF directional light, which shines along its node's -Z. The node is turned about
  // +Y to the sun's heading, then pitched down by its elevation.
  const radians = (degrees: number) => degrees * DEG2RAD
  const heading = radians(ROOM_SUN.heading),
    elevation = radians(ROOM_SUN.elevation)
  // Its -Z turned to (cos h, 0, sin h) about +Y: a turn of -(π/2 + h).
  const yawTurn = turn([0, 1, 0], -(HALF_PI + heading)),
    pitchTurn = turn([1, 0, 0], -elevation),
    rotation = Array.from(
      multiplyQuaternion(new Float64Array(4), yawTurn, pitchTurn),
      (v) => Math.round(snap(v) * 1e6) / 1e6,
    )
  gltf.document.extensionsUsed = [...(gltf.document.extensionsUsed ?? []), 'KHR_lights_punctual']
  gltf.document.extensions = {
    KHR_lights_punctual: {
      lights: [
        { name: 'sun', type: 'directional', color: [1, 0.86, 0.68], intensity: ROOM_SUN.lux },
      ],
    },
  }
  children.push(
    gltf.node({ name: 'sun', rotation, extensions: { KHR_lights_punctual: { light: 0 } } }),
  )
  gltf.node({ name: 'room', children }, true)
  await gltf.write(directory, 'room')
}
