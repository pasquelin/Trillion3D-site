import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { bufferPacker } from './gltf.ts'
import type {
  GltfAnimation,
  GltfDocument,
  GltfMaterial,
  GltfNode,
  Primitive,
} from './gltf-types.ts'
import { turn } from './gltf-scene.ts'
import { merge, snapped, solid, type Mesh } from './mesh.ts'
import { randomStream, snap, type Vec3 } from './random.ts'
import { DEG2RAD, TAU } from '#engine/packages/math/src/constants.ts'
import {
  addScaledVector3,
  crossVector3,
  dotVector3,
  lengthVector3,
  normalizeVector3,
  subVector3,
} from '#engine/packages/math/src/vector/vector.ts'

/**
 * `animals`: a horse and a crane, each a smooth mesh skinned to a skeleton that is no person's,
 * for the asset compiler to fit a creature's ragdoll to (`roles/topology/animal.rs`): its tree read
 * alone, its hind legs the two chains of its pelvis standing on the ground, its tail the longest
 * left, its fore legs or its wings found along its trunk, each leg's or wing's three hinges read
 * from its bends at rest (`hinges.rs`). No skeleton names a person whole — a pelvis, a head, an
 * upper arm and a thigh each side, which the compiler would read by their names —: it reads the
 * tree, its head, neck and foot named as they are. Each faces +Z, its left +X, standing on the
 * ground at the origin, every bone unturned at rest, and breathes in its clip `idle` with its feet
 * where they stand. One glTF each, so each is cooked alone: a compile fits one skeleton's ragdoll.
 */

/** A bone: its name, its parent's, and where its joint stands at rest, metres. */
type Bone = readonly [name: string, parent: string | null, at: Vec3]

/** A station along a tube: where its axis passes, its half-width along the tube's `side` and its
 *  half-depth the other way round, and the bones its ring bends with, by weight. */
type Station = readonly [at: Vec3, across: number, deep: number, bones: Record<string, number>]

/** A tube through its stations: the way its `side` lies (any way across it), its points round and
 *  its rings between two stations, and how far each end's pole stands past its last ring, a share
 *  of that ring's mean half-width (0: flat, a hoof's sole). */
interface Tube {
  stations: readonly Station[]
  side?: Vec3
  around?: number
  steps?: number
  ends?: readonly [number, number]
}

/** The colours, linear, and roughness of each animal's materials. */
type Paint = readonly [name: string, colour: Vec3, roughness: number]

/** A copy of `v` to work on in place. */
const vector = (v: Vec3 | Float64Array) => Float64Array.from(v)

/** The point of a Catmull-Rom spline through `a`, `b`, `c` and `d` at `t` between `b` and `c`. */
function spline(a: Vec3, b: Vec3, c: Vec3, d: Vec3, t: number): Vec3 {
  const t2 = t * t,
    t3 = t2 * t
  const at = (k: number) =>
    0.5 *
    (2 * b[k] +
      (c[k] - a[k]) * t +
      (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 +
      (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)
  return [at(0), at(1), at(2)]
}

/** What a tube makes: its mesh, and each vertex's bones by weight. */
interface Skinned {
  mesh: Mesh
  bones: Record<string, number>[]
}

/**
 * The tube `tube`: its axis a Catmull-Rom spline through its stations, each ring an ellipse across
 * it — `across` along its side, `deep` along the way round from it —, its half-widths and its
 * bones' weights eased linearly from a station to the next, a pole closing each end. Its rings
 * share their points round, so it shades smooth; it winds outward.
 */
function tubeOf({ stations, side = [1, 0, 0], around = 16, steps = 3, ends = [0.6, 0.6] }: Tube) {
  const last = stations.length - 1
  // Past each end, a neighbour reflected through it: twice the end less the station before it.
  const point = (k: number): Vec3 => {
    const [end, before] =
      k < 0
        ? [stations[0][0], stations[1][0]]
        : k > last
          ? [stations[last][0], stations[last - 1][0]]
          : []
    if (!end) return stations[k][0]
    return [2 * end[0] - before![0], 2 * end[1] - before![1], 2 * end[2] - before![2]]
  }
  const centres: Vec3[] = [],
    sizes: [number, number][] = [],
    weights: Record<string, number>[] = []
  for (let k = 0; k < last; k++)
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      centres.push(spline(point(k - 1), point(k), point(k + 1), point(k + 2), t))
      const [, a0, d0, w0] = stations[k],
        [, a1, d1, w1] = stations[k + 1]
      sizes.push([a0 + (a1 - a0) * t, d0 + (d1 - d0) * t])
      const blend: Record<string, number> = {}
      for (const [bone, w] of Object.entries(w0)) blend[bone] = (blend[bone] ?? 0) + w * (1 - t)
      for (const [bone, w] of Object.entries(w1)) blend[bone] = (blend[bone] ?? 0) + w * t
      weights.push(blend)
    }
  centres.push(stations[last][0])
  sizes.push([stations[last][1], stations[last][2]])
  weights.push({ ...stations[last][3] })
  // The ring's unit points round, snapped: every number after them is exactly rounded.
  const ring = Array.from({ length: around }, (_, k) => [
    snap(Math.cos((TAU * k) / around)),
    snap(Math.sin((TAU * k) / around)),
  ])
  const positions: number[] = [],
    indices: number[] = [],
    bones: Record<string, number>[] = []
  const tangents = centres.map((_, k) => {
    const into = vector(centres[Math.min(k + 1, centres.length - 1)])
    subVector3(into, into, centres[Math.max(k - 1, 0)])
    normalizeVector3(into)
    return into
  })
  centres.forEach((centre, k) => {
    const along = tangents[k]
    // Its side, square to the axis; the way round from it, `along × side`.
    const across = vector(side)
    addScaledVector3(across, along, -dotVector3(side, along))
    normalizeVector3(across)
    const round = crossVector3(new Float64Array(3), along, across)
    const [a, d] = sizes[k]
    for (const [c, s] of ring) {
      const p = vector(centre)
      addScaledVector3(p, across, a * c)
      addScaledVector3(p, round, d * s)
      positions.push(...p)
      bones.push(weights[k])
    }
  })
  const rings = centres.length
  for (let k = 0; k + 1 < rings; k++)
    for (let i = 0; i < around; i++) {
      const a = k * around + i,
        b = k * around + ((i + 1) % around),
        c = b + around,
        d = a + around
      indices.push(a, b, c, a, c, d)
    }
  // The poles: before the first ring and past the last, each fanned to its ring.
  for (const [k, sign, share] of [
    [0, -1, ends[0]],
    [rings - 1, 1, ends[1]],
  ] as const) {
    const [a, d] = sizes[k],
      pole = vector(centres[k])
    addScaledVector3(pole, tangents[k], sign * share * 0.5 * (a + d))
    const at = positions.length / 3
    positions.push(...pole)
    bones.push(weights[k])
    for (let i = 0; i < around; i++) {
      const p = k * around + i,
        q = k * around + ((i + 1) % around)
      if (sign < 0) indices.push(p, at, q)
      else indices.push(p, q, at)
    }
  }
  return { mesh: solid(positions.map(snap), indices), bones } satisfies Skinned
}

/** `tube` mirrored across the body's middle: every point's x and the left side's bones named the
 *  right's (`.L` to `.R`), its winding kept outward. */
function mirrored(tube: Tube): Tube {
  const side = (bones: Record<string, number>) =>
    Object.fromEntries(Object.entries(bones).map(([bone, w]) => [bone.replace(/\.L$/, '.R'), w]))
  return {
    ...tube,
    side: tube.side && [-tube.side[0], tube.side[1], tube.side[2]],
    stations: tube.stations.map(([[x, y, z], a, d, bones]) => [[-x, y, z], a, d, side(bones)]),
  }
}

/** A tube on the left and its twin on the right. */
const pair = (tube: Tube) => [tube, mirrored(tube)]

/**
 * One animal's glTF, `<name>.gltf` and `<name>.bin` in `directory`: its bones as nodes under a root
 * named `name`, each placed from its parent and unturned; its skin, each joint bound where it
 * stands (an inverse bind of its place alone); one mesh of a primitive per paint, each vertex of
 * its tubes bent by up to four bones; and its clip `idle`, each bone of `breath` turned about its
 * axis by its degrees times a sine of the clip's `period`, nine keys a loop.
 */
async function writeAnimal(
  directory: string,
  name: string,
  skeleton: readonly Bone[],
  paints: readonly Paint[],
  tubes: readonly (readonly [paint: number, tube: Tube])[],
  period: number,
  breath: readonly (readonly [bone: string, axis: Vec3, degrees: number, phase: number])[],
) {
  const rank = new Map(skeleton.map(([bone], k) => [bone, k]))
  const pack = bufferPacker(0)
  const primitives: Primitive[] = paints.map((_, paint) => {
    const made = tubes.filter(([p]) => p === paint).map(([, tube]) => tubeOf(tube))
    const primitive = pack.primitive(snapped(merge(made.map(({ mesh }) => mesh))), paint, false)
    const joints: number[] = [],
      weights: number[] = []
    for (const blend of made.flatMap(({ bones }) => bones)) {
      // Its four heaviest bones, their weights summing to one.
      const kept = Object.entries(blend)
        .filter(([, w]) => w > 0)
        .sort((a, b) => b[1] - a[1] || rank.get(a[0])! - rank.get(b[0])!)
        .slice(0, 4)
      const sum = kept.reduce((total, [, w]) => total + w, 0)
      for (let k = 0; k < 4; k++) {
        const [bone, w] = kept[k] ?? [skeleton[0][0], 0]
        const joint = rank.get(bone)
        if (joint === undefined) throw new Error(`${name} has no bone ${bone}`)
        joints.push(joint)
        weights.push(snap(w / sum))
      }
    }
    primitive.attributes.JOINTS_0 = pack.accessor(joints, 4, 'joints')
    primitive.attributes.WEIGHTS_0 = pack.accessor(weights, 4)
    return primitive
  })
  // Node 0 the animal, 1 to n its bones in order, n + 1 its skinned mesh.
  const nodes: GltfNode[] = [{ name, children: [1, skeleton.length + 1] }]
  for (const [bone, parent, at] of skeleton) {
    const from = parent ? skeleton[rank.get(parent)!][2] : [0, 0, 0]
    const children = skeleton.flatMap(([, up], k) => (up === bone ? [k + 1] : []))
    nodes.push({
      name: bone,
      translation: at.map((v, k) => snap(v) - snap(from[k])),
      ...(children.length ? { children } : {}),
    })
  }
  nodes.push({ name: `${name} skin`, mesh: 0, skin: 0 })
  // Each joint's inverse bind, column-major: its place undone (a −0 written as 0).
  const binds = skeleton.flatMap(([, , [x, y, z]]) =>
    [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -snap(x), -snap(y), -snap(z), 1].map((v) => v + 0),
  )
  const joints = skeleton.map((_, k) => k + 1)
  const inverseBindMatrices = pack.accessor(binds, 16, 'matrix')
  // The breath: nine keys a loop, each a sine of the period, eased by the linear keys between.
  const times = Array.from({ length: 9 }, (_, k) => snap((k * period) / 8))
  const input = pack.accessor(times, 1, 'key')
  const channels: GltfAnimation['channels'] = [],
    samplers: GltfAnimation['samplers'] = []
  for (const [bone, axis, degrees, phase] of breath) {
    const unit = vector(axis)
    normalizeVector3(unit)
    const keys = times.map((_, k) =>
      turn(
        [unit[0], unit[1], unit[2]],
        degrees * DEG2RAD * snap(Math.sin((TAU * (k + phase)) / 8)),
      ),
    )
    samplers.push({ input, output: pack.accessor(keys.flat(), 4, 'key'), interpolation: 'LINEAR' })
    channels.push({
      sampler: samplers.length - 1,
      target: { node: rank.get(bone)! + 1, path: 'rotation' },
    })
  }
  const materials: GltfMaterial[] = paints.map(([paint, [r, g, b], roughness]) => ({
    name: paint,
    pbrMetallicRoughness: {
      baseColorFactor: [r, g, b, 1],
      metallicFactor: 0,
      roughnessFactor: roughness,
    },
  }))
  const document: GltfDocument = {
    asset: { version: '2.0', generator: 'Trillion3D example writer', copyright: 'CC0 1.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes: [{ name, primitives }],
    materials,
    skins: [{ name, joints, inverseBindMatrices, skeleton: 1 }],
    animations: [{ name: 'idle', channels, samplers }],
    buffers: [{ uri: `${name}.bin`, byteLength: pack.byteLength() }],
    bufferViews: pack.views,
    accessors: pack.accessors,
  }
  await writeFile(resolve(directory, `${name}.bin`), Buffer.concat(pack.chunks))
  await writeFile(resolve(directory, `${name}.gltf`), JSON.stringify(document))
}

/** One bone's weight whole. */
const on = (bone: string) => ({ [bone]: 1 })
/** Two bones' weights, `share` of the second's: where a joint bends the skin between them. */
const between = (a: string, b: string, share = 0.5) => ({ [a]: 1 - share, [b]: share })

/**
 * The horse, some 15 hands: its withers 1.55 m over the ground, 2.6 m from its muzzle to its tail.
 * Its spine in three bones from its croup, the root, where its pelvis meets its back, its tail and
 * its hind legs; its neck in two and its head; each leg in five, as a horse's goes down to its
 * hoof: from the hip, the thigh (`HindUpper`), the gaskin, the cannon, the pastern and the hoof,
 * its stifle bent forward and its hock back; from the shoulder, the arm (`ForeUpper`), the
 * forearm (`ForeLower`), the cannon, the pastern and the hoof, its elbow behind it and its knee
 * straight. The compiler reads its hind legs, its fore legs and its tail from that tree, its
 * hinges at the stifle and the hock, the elbow and the knee; its pasterns and hooves are none.
 * Its hooves are as tall as they are wide: the compiler rests no creature's hoof on its sole, and
 * a capsule wider than its hoof is tall would reach under the ground.
 */
const HORSE: readonly Bone[] = [
  ['Croup', null, [0, 1.44, -0.62]],
  ['Back', 'Croup', [0, 1.46, -0.2]],
  ['Withers', 'Back', [0, 1.5, 0.22]],
  ['Neck', 'Withers', [0, 1.42, 0.62]],
  ['Crest', 'Neck', [0, 1.72, 0.86]],
  ['Head', 'Crest', [0, 1.95, 1.0]],
  ['Tail1', 'Croup', [0, 1.4, -0.88]],
  ['Tail2', 'Tail1', [0, 1.24, -1.0]],
  ['Tail3', 'Tail2', [0, 1.04, -1.04]],
  ['Tail4', 'Tail3', [0, 0.84, -1.04]],
  ...(['L', 'R'] as const).flatMap((side): Bone[] => {
    const x = side === 'L' ? 1 : -1
    return [
      [`HindUpper.${side}`, 'Croup', [0.17 * x, 1.3, -0.58]],
      [`Gaskin.${side}`, `HindUpper.${side}`, [0.18 * x, 0.98, -0.36]],
      [`HindCannon.${side}`, `Gaskin.${side}`, [0.17 * x, 0.58, -0.62]],
      [`HindPastern.${side}`, `HindCannon.${side}`, [0.16 * x, 0.22, -0.6]],
      [`HindHoof.${side}`, `HindPastern.${side}`, [0.16 * x, 0.1, -0.54]],
      [`ForeUpper.${side}`, 'Withers', [0.18 * x, 1.18, 0.6]],
      [`ForeLower.${side}`, `ForeUpper.${side}`, [0.17 * x, 0.92, 0.42]],
      [`ForeCannon.${side}`, `ForeLower.${side}`, [0.17 * x, 0.5, 0.44]],
      [`ForePastern.${side}`, `ForeCannon.${side}`, [0.17 * x, 0.22, 0.44]],
      [`ForeHoof.${side}`, `ForePastern.${side}`, [0.17 * x, 0.1, 0.505]],
    ]
  }),
]

/** A bay's coat, its mane and tail, its hooves and its eyes. */
const HORSE_PAINTS: readonly Paint[] = [
  ['Bay coat', [0.147, 0.054, 0.019], 0.7],
  ['Black mane', [0.013, 0.009, 0.007], 0.85],
  ['Hoof horn', [0.027, 0.023, 0.019], 0.6],
  ['Eye', [0.004, 0.003, 0.003], 0.15],
]

/** The horse's tubes, by paint: its barrel, its neck and its head, its ears; each leg to its
 *  coronet and its hoof; its mane along its crest and its tail, their hair a little uneven
 *  (seeded); its eyes. */
function horseTubes(): (readonly [number, Tube])[] {
  const random = randomStream(1286)
  const hair = () => random.uniform(0.85, 1.15)
  const barrel: Tube = {
    stations: [
      [[0, 1.28, -0.9], 0.13, 0.15, on('Croup')],
      [[0, 1.27, -0.8], 0.22, 0.24, on('Croup')],
      [[0, 1.25, -0.6], 0.27, 0.26, on('Croup')],
      [[0, 1.2, -0.38], 0.29, 0.31, between('Croup', 'Back')],
      [[0, 1.18, -0.12], 0.3, 0.33, on('Back')],
      [[0, 1.19, 0.08], 0.29, 0.33, between('Back', 'Withers')],
      [[0, 1.22, 0.32], 0.27, 0.31, on('Withers')],
      [[0, 1.24, 0.56], 0.23, 0.27, on('Withers')],
      [[0, 1.24, 0.76], 0.16, 0.2, on('Withers')],
    ],
    around: 24,
    steps: 4,
  }
  const neck: Tube = {
    stations: [
      [[0, 1.3, 0.5], 0.16, 0.29, on('Withers')],
      [[0, 1.44, 0.65], 0.14, 0.24, between('Withers', 'Neck', 0.7)],
      [[0, 1.61, 0.77], 0.115, 0.18, on('Neck')],
      [[0, 1.77, 0.88], 0.09, 0.14, between('Neck', 'Crest')],
      [[0, 1.9, 0.96], 0.085, 0.13, on('Crest')],
      [[0, 1.98, 1.02], 0.08, 0.12, between('Crest', 'Head', 0.7)],
    ],
    around: 18,
  }
  const head: Tube = {
    stations: [
      [[0, 1.99, 0.98], 0.09, 0.1, on('Head')],
      [[0, 1.92, 1.08], 0.11, 0.15, on('Head')],
      [[0, 1.78, 1.2], 0.09, 0.12, on('Head')],
      [[0, 1.62, 1.31], 0.075, 0.095, on('Head')],
      [[0, 1.5, 1.39], 0.07, 0.085, on('Head')],
    ],
    around: 18,
    ends: [0.6, 0.8],
  }
  const ear: Tube = {
    stations: [
      [[0.05, 1.99, 0.99], 0.025, 0.035, on('Head')],
      [[0.065, 2.08, 0.98], 0.022, 0.03, on('Head')],
      [[0.075, 2.15, 0.965], 0.006, 0.008, on('Head')],
    ],
    around: 10,
    steps: 2,
  }
  const eye: Tube = {
    stations: [
      [[0.085, 1.87, 1.1], 0.018, 0.018, on('Head')],
      [[0.098, 1.87, 1.1], 0.02, 0.02, on('Head')],
    ],
    side: [0, 0, 1],
    around: 10,
    steps: 2,
    ends: [0.8, 0.8],
  }
  // A leg to its coronet, then its hoof flaring to its sole, flat on the ground.
  const leg = (
    bones: readonly string[],
    rows: readonly (readonly [Vec3, number, number, number])[],
  ) =>
    rows.map(([at, across, deep, k]): Station => {
      const lower = Math.floor(k),
        share = k - lower
      return [
        at,
        across,
        deep,
        share ? between(bones[lower], bones[lower + 1], share) : on(bones[lower]),
      ]
    })
  const hind = ['HindUpper.L', 'Gaskin.L', 'HindCannon.L', 'HindPastern.L', 'HindHoof.L']
  const fore = ['ForeUpper.L', 'ForeLower.L', 'ForeCannon.L', 'ForePastern.L', 'ForeHoof.L']
  const hindLeg: Tube = {
    stations: leg(hind, [
      [[0.14, 1.34, -0.56], 0.13, 0.17, 0],
      [[0.19, 1.12, -0.47], 0.11, 0.16, 0],
      [[0.185, 0.98, -0.38], 0.09, 0.12, 0.5],
      [[0.19, 0.8, -0.5], 0.075, 0.11, 1],
      [[0.175, 0.64, -0.6], 0.055, 0.085, 1.2],
      [[0.17, 0.56, -0.62], 0.05, 0.08, 1.7],
      [[0.165, 0.42, -0.615], 0.04, 0.05, 2],
      [[0.16, 0.28, -0.61], 0.042, 0.05, 2.2],
      [[0.16, 0.21, -0.595], 0.05, 0.06, 2.6],
      [[0.16, 0.15, -0.57], 0.04, 0.045, 3],
      [[0.16, 0.1, -0.54], 0.048, 0.05, 3.7],
    ]),
  }
  const foreLeg: Tube = {
    stations: leg(fore, [
      [[0.14, 1.26, 0.58], 0.12, 0.16, 0],
      [[0.18, 1.16, 0.58], 0.1, 0.15, 0],
      [[0.18, 1.04, 0.5], 0.09, 0.13, 0],
      [[0.17, 0.92, 0.43], 0.08, 0.12, 0.5],
      [[0.17, 0.78, 0.44], 0.07, 0.1, 1],
      [[0.17, 0.62, 0.44], 0.055, 0.07, 1],
      [[0.17, 0.5, 0.44], 0.055, 0.065, 1.5],
      [[0.17, 0.38, 0.44], 0.04, 0.045, 2],
      [[0.17, 0.27, 0.44], 0.042, 0.048, 2.2],
      [[0.17, 0.21, 0.45], 0.05, 0.058, 2.6],
      [[0.17, 0.15, 0.475], 0.04, 0.045, 3],
      [[0.17, 0.1, 0.505], 0.048, 0.05, 3.7],
    ]),
  }
  const hoof = (bone: string, [x, z]: readonly [number, number]): Tube => ({
    stations: [
      [[x, 0.125, z], 0.05, 0.054, on(bone)],
      [[x, 0.065, z + 0.012], 0.055, 0.06, on(bone)],
      [[x, 0.025, z + 0.02], 0.057, 0.063, on(bone)],
      [[x, 0.004, z + 0.02], 0.058, 0.064, on(bone)],
    ],
    steps: 2,
    ends: [0.4, 0],
  })
  // The mane, a ridge along the neck's top from the withers to the poll; the tail's hair from the
  // dock down to near the hocks.
  const mane: Tube = {
    stations: [
      [[0, 1.56, 0.44], 0.02, 0.05, on('Withers')],
      [[0, 1.64, 0.58], 0.025, 0.07 * hair(), between('Withers', 'Neck', 0.7)],
      [[0, 1.76, 0.69], 0.025, 0.075 * hair(), on('Neck')],
      [[0, 1.88, 0.8], 0.025, 0.07 * hair(), between('Neck', 'Crest')],
      [[0, 1.98, 0.88], 0.022, 0.06 * hair(), on('Crest')],
      [[0, 2.05, 0.95], 0.02, 0.045, between('Crest', 'Head', 0.7)],
    ],
    around: 12,
  }
  const tail: Tube = {
    stations: [
      [[0, 1.42, -0.84], 0.055, 0.06, between('Croup', 'Tail1', 0.7)],
      [[0, 1.34, -0.94], 0.06, 0.07, on('Tail1')],
      [[0, 1.22, -1.0], 0.07 * hair(), 0.08, between('Tail1', 'Tail2')],
      [[0, 1.04, -1.04], 0.085 * hair(), 0.09, between('Tail2', 'Tail3')],
      [[0, 0.84, -1.04], 0.09 * hair(), 0.095, between('Tail3', 'Tail4')],
      [[0, 0.68, -1.03], 0.08 * hair(), 0.085, on('Tail4')],
      [[0, 0.56, -1.02], 0.05, 0.055, on('Tail4')],
    ],
    around: 14,
  }
  return [
    [0, barrel],
    [0, neck],
    [0, head],
    ...pair(ear).map((t) => [0, t] as const),
    ...pair(hindLeg).map((t) => [0, t] as const),
    ...pair(foreLeg).map((t) => [0, t] as const),
    [1, mane],
    [1, tail],
    ...[...pair(hoof('HindHoof.L', [0.16, -0.54])), ...pair(hoof('ForeHoof.L', [0.17, 0.505]))].map(
      (t) => [2, t] as const,
    ),
    ...pair(eye).map((t) => [3, t] as const),
  ]
}

/**
 * The crane, 1.6 m to the top of its head: its rump, the root, where its pelvis meets its keel, its
 * tail and its legs; its keel, which bears its neck and its wings; its neck in two and its head.
 * Each leg from the hip down its thigh (`Haunch`), its drumstick (`Drum`, the tibiotarsus) and its
 * shank (`Shank`, the tarsometatarsus) to its foot, its knee forward under its body and its ankle
 * behind; its foot, its toes on the ground, a part of its own, of no hinge — toes skinned to the
 * shank would widen its capsule to their reach —, its toes kept close: the compiler rests no
 * creature's foot on its sole as it does a person's, so a wide one would sink its capsule into the
 * ground. Each wing held half open as it rests,
 * its upper wing swept back, its forearm bent forward at the elbow and its hand back at the
 * wrist: the compiler reads its wings as the two chains of its keel reaching farthest across, and
 * their three hinges at the shoulder, the elbow and the wrist.
 */
const CRANE: readonly Bone[] = [
  ['Rump', null, [0, 0.95, -0.06]],
  ['Keel', 'Rump', [0, 0.99, 0.1]],
  ['Neck', 'Keel', [0, 1.07, 0.27]],
  ['Nape', 'Neck', [0, 1.3, 0.355]],
  ['Head', 'Nape', [0, 1.51, 0.33]],
  ['Tail', 'Rump', [0, 0.99, -0.22]],
  ...(['L', 'R'] as const).flatMap((side): Bone[] => {
    const x = side === 'L' ? 1 : -1
    return [
      [`Haunch.${side}`, 'Rump', [0.07 * x, 0.93, -0.02]],
      [`Drum.${side}`, `Haunch.${side}`, [0.1 * x, 0.82, 0.1]],
      [`Shank.${side}`, `Drum.${side}`, [0.092 * x, 0.5, -0.02]],
      [`Foot.${side}`, `Shank.${side}`, [0.09 * x, 0.025, -0.01]],
      [`WingUpper.${side}`, 'Keel', [0.1 * x, 1.1, 0.18]],
      [`WingFore.${side}`, `WingUpper.${side}`, [0.315 * x, 1.067, 0.08]],
      [`WingHand.${side}`, `WingFore.${side}`, [0.595 * x, 1.067, 0.08]],
    ]
  }),
]

/** A crane's grey, its black neck and head, its red crown, its beak, its legs and its dark
 *  flight feathers. */
const CRANE_PAINTS: readonly Paint[] = [
  ['Grey plumage', [0.4, 0.42, 0.44], 0.85],
  ['Black plumage', [0.02, 0.022, 0.025], 0.8],
  ['Red crown', [0.43, 0.023, 0.023], 0.6],
  ['Horn beak', [0.15, 0.144, 0.107], 0.45],
  ['Bare leg', [0.011, 0.011, 0.011], 0.6],
  ['Eye', [0.004, 0.003, 0.003], 0.15],
]

/** The crane's tubes, by paint: its body, its thighs and its wings grey; its neck, its head, its
 *  bustle and its wings' tips black; its crown, its beak, its legs and toes, its eyes. Each wing a
 *  thin panel trailing behind its bones, its feathers' ends a little uneven (seeded). */
function craneTubes(): (readonly [number, Tube])[] {
  const random = randomStream(1286 * 2)
  const body: Tube = {
    stations: [
      [[0, 1.0, -0.3], 0.05, 0.05, on('Rump')],
      [[0, 1.0, -0.22], 0.1, 0.11, on('Rump')],
      [[0, 1.0, -0.1], 0.13, 0.145, on('Rump')],
      [[0, 1.0, 0.02], 0.14, 0.155, between('Rump', 'Keel')],
      [[0, 1.01, 0.14], 0.13, 0.15, on('Keel')],
      [[0, 1.04, 0.24], 0.1, 0.12, on('Keel')],
      [[0, 1.07, 0.3], 0.06, 0.08, on('Keel')],
    ],
    around: 20,
  }
  const neck: Tube = {
    stations: [
      [[0, 1.02, 0.2], 0.05, 0.06, on('Keel')],
      [[0, 1.08, 0.29], 0.045, 0.055, between('Keel', 'Neck')],
      [[0, 1.2, 0.34], 0.038, 0.045, on('Neck')],
      [[0, 1.31, 0.36], 0.034, 0.04, between('Neck', 'Nape')],
      [[0, 1.42, 0.355], 0.032, 0.036, on('Nape')],
      [[0, 1.5, 0.335], 0.032, 0.035, between('Nape', 'Head')],
    ],
    around: 14,
  }
  const head: Tube = {
    stations: [
      [[0, 1.535, 0.27], 0.03, 0.034, on('Head')],
      [[0, 1.54, 0.32], 0.04, 0.042, on('Head')],
      [[0, 1.535, 0.37], 0.03, 0.032, on('Head')],
    ],
    side: [1, 0, 0],
    around: 14,
  }
  const crown: Tube = {
    stations: [
      [[0, 1.577, 0.295], 0.017, 0.008, on('Head')],
      [[0, 1.581, 0.345], 0.017, 0.008, on('Head')],
    ],
    around: 10,
    steps: 2,
  }
  const beak: Tube = {
    stations: [
      [[0, 1.528, 0.36], 0.017, 0.019, on('Head')],
      [[0, 1.52, 0.44], 0.011, 0.012, on('Head')],
      [[0, 1.512, 0.52], 0.003, 0.003, on('Head')],
    ],
    around: 10,
  }
  const eye: Tube = {
    stations: [
      [[0.03, 1.548, 0.355], 0.008, 0.008, on('Head')],
      [[0.038, 1.548, 0.355], 0.009, 0.009, on('Head')],
    ],
    side: [0, 0, 1],
    around: 8,
    steps: 2,
    ends: [0.8, 0.8],
  }
  const bustle: Tube = {
    stations: [
      [[0, 1.02, -0.2], 0.06, 0.05, between('Rump', 'Tail', 0.6)],
      [[0, 1.0, -0.3], 0.08, 0.045, on('Tail')],
      [[0, 0.96, -0.4], 0.085, 0.035, on('Tail')],
      [[0, 0.92, -0.48], 0.06, 0.02, on('Tail')],
    ],
    around: 14,
  }
  const thigh: Tube = {
    stations: [
      [[0.055, 0.96, -0.04], 0.05, 0.06, on('Haunch.L')],
      [[0.085, 0.89, 0.03], 0.055, 0.06, on('Haunch.L')],
      [[0.1, 0.82, 0.1], 0.035, 0.038, between('Haunch.L', 'Drum.L', 0.4)],
    ],
    around: 14,
  }
  const shin: Tube = {
    stations: [
      [[0.1, 0.83, 0.095], 0.03, 0.03, between('Haunch.L', 'Drum.L', 0.6)],
      [[0.098, 0.7, 0.05], 0.022, 0.022, on('Drum.L')],
      [[0.095, 0.58, 0.01], 0.016, 0.016, on('Drum.L')],
      [[0.092, 0.5, -0.02], 0.017, 0.018, between('Drum.L', 'Shank.L')],
      [[0.091, 0.4, -0.02], 0.011, 0.011, on('Shank.L')],
      [[0.09, 0.2, -0.01], 0.01, 0.01, on('Shank.L')],
      [[0.09, 0.035, -0.005], 0.011, 0.011, between('Shank.L', 'Foot.L', 0.4)],
    ],
    around: 10,
  }
  // Its toes: three forward, spread, and one behind, on the ground.
  const toe = ([x, z]: readonly [number, number]): Tube => ({
    stations: [
      [[0.09, 0.02, 0], 0.008, 0.008, between('Shank.L', 'Foot.L', 0.7)],
      [[0.09 + x / 2, 0.012, z / 2], 0.007, 0.006, on('Foot.L')],
      [[0.09 + x, 0.008, z], 0.004, 0.003, on('Foot.L')],
    ],
    around: 8,
    steps: 2,
  })
  // A wing: its leading edge on its bones, its feathers trailing behind them, a share of its chord
  // ahead of its bones. Its stations' way back, square to its bones and level.
  const [shoulder, elbow, wrist] = ['WingUpper.L', 'WingFore.L', 'WingHand.L'].map(
    (bone) => CRANE.find(([name]) => name === bone)![2],
  )
  const tip: Vec3 = [0.962, 1.05, -0.177]
  const wingAt = (
    from: Vec3,
    to: Vec3,
    t: number,
    chord: number,
    thick: number,
    bones: Record<string, number>,
  ): Station => {
    const way = subVector3(new Float64Array(3), to, from)
    const length = lengthVector3(way)
    normalizeVector3(way)
    const back = vector([0, 0, -1])
    addScaledVector3(back, way, way[2])
    normalizeVector3(back)
    const at = vector(from)
    addScaledVector3(at, way, t * length)
    addScaledVector3(at, back, chord / 2 - 0.025)
    return [[at[0], at[1], at[2]], chord / 2, thick, bones]
  }
  const feather = () => random.uniform(0.94, 1.06)
  const wing: Tube = {
    stations: [
      wingAt(shoulder, elbow, -0.25, 0.1, 0.03, between('Keel', 'WingUpper.L', 0.7)),
      wingAt(shoulder, elbow, 0.3, 0.13, 0.022, on('WingUpper.L')),
      wingAt(shoulder, elbow, 0.85, 0.15, 0.02, between('WingUpper.L', 'WingFore.L', 0.3)),
      wingAt(elbow, wrist, 0.3, 0.15 * feather(), 0.018, between('WingUpper.L', 'WingFore.L', 0.8)),
      wingAt(elbow, wrist, 0.75, 0.145 * feather(), 0.016, on('WingFore.L')),
      wingAt(wrist, tip, 0.1, 0.13, 0.015, between('WingFore.L', 'WingHand.L', 0.7)),
      wingAt(wrist, tip, 0.5, 0.12 * feather(), 0.012, on('WingHand.L')),
      wingAt(wrist, tip, 0.9, 0.09, 0.008, on('WingHand.L')),
    ],
    side: [0, 0, -1],
    around: 14,
    ends: [0.3, 0.8],
  }
  // Its primaries: a darker, thinner panel along its hand, reaching past its grey feathers.
  const primaries: Tube = {
    stations: [
      wingAt(wrist, tip, 0.2, 0.15, 0.009, between('WingFore.L', 'WingHand.L', 0.8)),
      wingAt(wrist, tip, 0.6, 0.145 * feather(), 0.008, on('WingHand.L')),
      wingAt(wrist, tip, 1.05, 0.1, 0.005, on('WingHand.L')),
    ],
    side: [0, 0, -1],
    around: 12,
    ends: [0.3, 0.9],
  }
  const toes: readonly (readonly [number, number])[] = [
    [0, 0.12],
    [0.028, 0.09],
    [-0.028, 0.09],
    [0, -0.05],
  ]
  return [
    [0, body],
    ...pair(thigh).map((t) => [0, t] as const),
    ...pair(wing).map((t) => [0, t] as const),
    [1, neck],
    [1, head],
    [1, bustle],
    ...pair(primaries).map((t) => [1, t] as const),
    [2, crown],
    [3, beak],
    ...pair(shin).map((t) => [4, t] as const),
    ...toes.flatMap((at) => pair(toe(at))).map((t) => [4, t] as const),
    ...pair(eye).map((t) => [5, t] as const),
  ]
}

/**
 * `animals`: the horse (`horse.gltf`, `HORSE`) and the crane (`crane.gltf`, `CRANE`), each a smooth
 * mesh skinned to its skeleton and its breath (`idle`): the horse's chest rising over four seconds,
 * its neck and head nodding with it, its tail swaying; the crane's in 2.4 s, its keel, its neck and
 * its head bobbing, its tail and its half-open wings lifting a little. Neither foot moves.
 */
export async function writeAnimals(directory: string) {
  await mkdir(directory, { recursive: true })
  await writeAnimal(directory, 'horse', HORSE, HORSE_PAINTS, horseTubes(), 4, [
    ['Back', [1, 0, 0], 0.4, 0],
    ['Withers', [1, 0, 0], -0.4, 0],
    ['Neck', [1, 0, 0], 1.2, 0.5],
    ['Head', [1, 0, 0], -1, 0.5],
    ['Tail1', [0, 1, 0], 2.5, 0],
    ['Tail2', [0, 1, 0], 2, 1],
  ])
  // A wing lifts about the level way square to its upper wing, the right's the other way.
  const lift = (x: number): Vec3 => [0.418 * x, 0, 0.897]
  await writeAnimal(directory, 'crane', CRANE, CRANE_PAINTS, craneTubes(), 2.4, [
    ['Keel', [1, 0, 0], 0.8, 0],
    ['Neck', [1, 0, 0], -2, 0],
    ['Nape', [1, 0, 0], 1.5, 0.5],
    ['Head', [1, 0, 0], 1.5, 1],
    ['Tail', [1, 0, 0], 2, 1],
    ['WingUpper.L', lift(1), -2, 0],
    ['WingUpper.R', lift(-1), 2, 0],
  ])
}
