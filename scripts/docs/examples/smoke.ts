/**
 * `smoke-from-a-volume-file`: a bronze censer on a terrace, and the smoke that rises from it: 24
 * `.vdb` files, one a frame, that the compiler takes as one volume that plays. Each holds two grids,
 * the smoke's `density` and, low over the coals, its `temperature`. Self-made, CC0.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { TAU } from '#engine/packages/math/src/constants.ts'
import { clamp, lerp, smoothstep } from '#engine/packages/math/src/scalar/reals.ts'
import { length3 } from '#engine/packages/math/src/vector/vector.ts'
import { SceneGltf } from './gltf-scene.ts'
import { lathe } from './mesh.ts'
import { randomStream, sineNoise, type Vec3 } from './random.ts'
import { box } from './solids.ts'
import { vdbFile } from './vdb.ts'

/** 0 below `from`, 1 past `to`, and a soft rise between. */
const ramp = (from: number, to: number, at: number) =>
  smoothstep(clamp((at - from) / (to - from), 0, 1))

/** The frames of the loop, the voxels of a frame and the side of a voxel, in metres. */
const FRAMES = 24
const SIZE = [48, 80, 48] as const
const VOXEL = 0.03

/** The puffs in the air, and those the censer lets out in a loop: a puff ends the loop where the
 *  one let out `EACH_LOOP` before it began, so the last frame runs into the first. */
const PUFFS = 20
const EACH_LOOP = 5

/** The shape of each of the puffs of a loop: how it drifts, and the noise that breaks it up. */
const shapes = Array.from({ length: EACH_LOOP }, (_, k) => {
  const random = randomStream(40 + k)
  return {
    phase: random.uniform(0, TAU),
    sway: random.uniform(0.09, 0.2),
    noise: sineNoise(70 + k, 3),
  }
})

/** The puffs at `time`, 0 to 1 over the loop: where each is, how wide and how thick, in metres. */
function puffsAt(time: number) {
  return Array.from({ length: PUFFS }, (_, k) => {
    const age = ((k + time * EACH_LOOP) / PUFFS) % 1,
      { phase, sway, noise } = shapes[k % EACH_LOOP]
    const turn = phase + age * 5,
      wide = sway * age * 1.6
    return {
      age,
      noise,
      centre: [
        wide * Math.cos(turn) + 0.1 * age * age,
        0.03 + 1.95 * age ** 0.85,
        wide * Math.sin(turn),
      ] as Vec3,
      radius: lerp(0.065, 0.34, age),
      thick: ramp(0, 0.06, age) * (1 - ramp(0.55, 1, age)) * lerp(1, 0.45, age),
    }
  })
}

/** A value from 0 to 1 in steps of a sixty-fourth, which pack well; the thinnest smoke is none. */
const stepped = (value: number) => Math.round(clamp(value, 0, 1) * 64) / 64

/** The bytes of frame `frame`. */
function smokeFrame(frame: number) {
  const puffs = puffsAt(frame / FRAMES)
  const place = (x: number, y: number, z: number): Vec3 => [
    (x + 0.5 - SIZE[0] / 2) * VOXEL,
    (y + 0.5) * VOXEL,
    (z + 0.5 - SIZE[2] / 2) * VOXEL,
  ]
  /** The smoke at a voxel, the warmth of each puff weighed in by `weight`. */
  const gathered = (point: Vec3, weight: (age: number) => number) => {
    let sum = 0
    for (const { centre, radius, thick, noise, age } of puffs) {
      const by = point.map((each, axis) => (each - centre[axis]) / radius) as unknown as Vec3,
        far = length3(...by)
      if (far > 1.35) continue
      // The noise is the puff's own and goes with it: it eats the ball's edge into curls.
      const edge = 1 - far + 0.62 * noise([by[0] * 0.9, by[1] * 0.9 - age * 2, by[2] * 0.9])
      sum += ramp(0, 0.75, edge) * (1 - ramp(1, 1.35, far)) * thick * weight(age)
    }
    return sum
  }
  return vdbFile(
    [
      {
        name: 'density',
        size: SIZE,
        value: (x, y, z) => stepped(gathered(place(x, y, z), () => 0.6)),
      },
      {
        name: 'temperature',
        size: [SIZE[0], 24, SIZE[2]],
        value: (x, y, z) => stepped(gathered(place(x, y, z), (age) => 1 - ramp(0, 0.16, age))),
      },
    ],
    VOXEL,
  )
}

/** The censer's outline, foot to lip and down into the bowl: `(radius, height)`, in metres. */
const CENSER = [
  [0, 0],
  [0.16, 0],
  [0.17, 0.02],
  [0.1, 0.05],
  [0.055, 0.1],
  [0.05, 0.16],
  [0.075, 0.2],
  [0.16, 0.25],
  [0.22, 0.32],
  [0.235, 0.39],
  [0.225, 0.43],
  [0.245, 0.45],
  [0.24, 0.46],
  [0.215, 0.455],
  [0.205, 0.41],
  [0.17, 0.37],
  [0, 0.36],
] as const

/** Writes the stage, `censer.gltf`, and the smoke's frames beside it. */
export async function writeSmoke(directory: string) {
  const gltf = new SceneGltf(),
    random = randomStream(9)
  // The node that cites the volume, the first of the file: the page names it, 0, as the source of
  // the smoke it places.
  const uri = (frame: number) => `smoke_${String(frame).padStart(2, '0')}.vdb`
  ;(gltf.document.extensionsUsed ??= []).push('TRILLION3D_sparse_volume')
  gltf.node({ name: 'smoke', extensions: { TRILLION3D_sparse_volume: { uri: uri(0) } } }, true)
  const stone = gltf.material('stone', [0.2, 0.195, 0.185], { roughness: 0.85 }),
    wood = gltf.material('wood', [0.07, 0.042, 0.028], { roughness: 0.7 }),
    bronze = gltf.material('bronze', [0.42, 0.27, 0.13], { roughness: 0.34, metallic: 1 }),
    coal = gltf.material('coal', [0.02, 0.018, 0.016], { roughness: 1, emissive: [0.9, 0.2, 0.03] })
  const slab = gltf.mesh('slab', [[box(0.98, 0.12, 0.98), stone]])
  for (let x = -5; x <= 5; x++)
    for (let z = -4; z <= 5; z++)
      gltf.node(
        { name: `slab ${x} ${z}`, mesh: slab, translation: [x, random.uniform(-0.066, -0.06), z] },
        true,
      )
  const slat = gltf.mesh('slat', [[box(0.09, 2.6, 0.05), wood]])
  for (let k = 0; k < 64; k++)
    gltf.node({ name: `slat ${k}`, mesh: slat, translation: [(k - 31.5) * 0.15, 1.3, -2.4] }, true)
  const rail = gltf.mesh('rail', [[box(9.8, 0.12, 0.1), wood]])
  for (const y of [0.35, 2.3])
    gltf.node({ name: `rail ${y}`, mesh: rail, translation: [0, y, -2.48] }, true)
  const plinth = gltf.mesh('plinth', [[box(0.62, 0.5, 0.62), stone]])
  gltf.node({ name: 'plinth', mesh: plinth, translation: [0, 0.25, 0] }, true)
  const censer = gltf.mesh('censer', [
    [lathe(CENSER, 96, { caps: false }), bronze],
    [
      lathe(
        [
          [0.175, 0.372],
          [0.1, 0.392],
          [0, 0.4],
        ],
        24,
        { caps: false },
      ),
      coal,
    ],
  ])
  gltf.node({ name: 'censer', mesh: censer, translation: [0, 0.5, 0] }, true)
  await mkdir(directory, { recursive: true })
  await gltf.write(directory, 'censer')
  for (let frame = 0; frame < FRAMES; frame++)
    await writeFile(resolve(directory, uri(frame)), smokeFrame(frame))
}
