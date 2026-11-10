import { SceneGltf, type Channel } from './gltf-scene.ts'
import { lathe, moved, type Mesh } from './mesh.ts'
import type { Vec3 } from './random.ts'
import {
  axisAngleQuaternion,
  multiplyQuaternion,
} from '#engine/packages/math/src/quaternion/quaternion.ts'
import { length2, length3 } from '#engine/packages/math/src/vector/vector.ts'
import { DEG2RAD } from '#engine/packages/math/src/constants.ts'

/** A bone: its name, its parent's rank (-1 for the root), its place from its parent at rest. Every
 *  bone stands unturned at rest, so a bone's axes are the model's: a turn about +X bends forward. */
type Bone = { name: string; parent: number; offset: Vec3 }

/** One side's arm under the chest `spine` and leg under the `pelvis`: the left (`sign` 1, +X) or
 *  the right (-1). */
const side = (sign: 1 | -1, bones: Bone[], spine: number, pelvis: number) => {
  const at = (bone: Bone) => bones.push(bone) - 1
  const s = sign === 1 ? 'l' : 'r'
  const clavicle = at({ name: `clavicle_${s}`, parent: spine, offset: [0.03 * sign, 0.13, 0] })
  const upper = at({ name: `upperarm_${s}`, parent: clavicle, offset: [0.16 * sign, -0.01, 0] })
  const lower = at({ name: `lowerarm_${s}`, parent: upper, offset: [0.05 * sign, -0.28, 0] })
  at({ name: `hand_${s}`, parent: lower, offset: [0.025 * sign, -0.25, 0] })
  const thigh = at({ name: `thigh_${s}`, parent: pelvis, offset: [0.095 * sign, -0.05, 0] })
  const calf = at({ name: `calf_${s}`, parent: thigh, offset: [0.005 * sign, -0.42, 0] })
  const foot = at({ name: `foot_${s}`, parent: calf, offset: [0, -0.4, 0] })
  at({ name: `ball_${s}`, parent: foot, offset: [0, -0.055, 0.13] })
}

/** The skeleton, every parent before its children. */
function skeleton(): Bone[] {
  const bones: Bone[] = [{ name: 'root', parent: -1, offset: [0, 0, 0] }]
  const at = (bone: Bone) => bones.push(bone) - 1
  const pelvis = at({ name: 'pelvis', parent: 0, offset: [0, 0.95, 0] })
  const spine1 = at({ name: 'spine_01', parent: pelvis, offset: [0, 0.1, 0] })
  const spine2 = at({ name: 'spine_02', parent: spine1, offset: [0, 0.14, 0] })
  const spine3 = at({ name: 'spine_03', parent: spine2, offset: [0, 0.14, 0] })
  const neck = at({ name: 'neck_01', parent: spine3, offset: [0, 0.17, 0] })
  at({ name: 'head', parent: neck, offset: [0, 0.1, 0] })
  side(1, bones, spine3, pelvis)
  side(-1, bones, spine3, pelvis)
  return bones
}

/** Where each bone stands at rest, in the model. */
const restPlaces = (bones: readonly Bone[]) => {
  const places: Vec3[] = []
  for (const { parent, offset } of bones) {
    const base = parent < 0 ? [0, 0, 0] : places[parent]
    places.push([base[0] + offset[0], base[1] + offset[1], base[2] + offset[2]])
  }
  return places
}

/** An ellipsoid of `radii` about `centre`. */
function ellipsoid(centre: Vec3, radii: Vec3, rows = 9, segments = 16): Mesh {
  const profile: [number, number][] = []
  for (let row = 0; row <= rows; row++) {
    const angle = (Math.PI * row) / rows
    profile.push([Math.sin(angle), -Math.cos(angle)])
  }
  return moved(lathe(profile, segments, { caps: false }), centre, radii)
}

/** `mesh` turned so that its +Y runs along the unit `direction`. */
function along(mesh: Mesh, direction: Vec3): Mesh {
  const [x, y, z] = direction
  // The turn about Y × direction by the angle between them, as a matrix; straight down, a half
  // turn about X.
  const axis = [z, 0, -x],
    length = length2(axis[0], axis[2])
  if (length < 1e-9 && y > 0) return mesh
  const [ax, , az] = length < 1e-9 ? [1, 0, 0] : [axis[0] / length, 0, axis[2] / length]
  const c = y,
    s = length,
    t = 1 - c
  const m = [
    [t * ax * ax + c, -s * az, t * ax * az],
    [s * az, c, -s * ax],
    [t * ax * az, s * ax, t * az * az + c],
  ]
  const turn = (values: number[]) => {
    const out: number[] = []
    for (let k = 0; k < values.length; k += 3) {
      const v = [values[k], values[k + 1], values[k + 2]]
      for (const row of m) out.push(row[0] * v[0] + row[1] * v[1] + row[2] * v[2])
    }
    return out
  }
  return { ...mesh, positions: turn(mesh.positions), normals: turn(mesh.normals) }
}

/** A limb's shell from `from` to `to`, `r0` wide at its start and `r1` at its end, rounded at
 *  both: a spindle whose sides run nearly straight. */
function limb(from: Vec3, to: Vec3, r0: number, r1: number): Mesh {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const length = length3(...d)
  const profile: [number, number][] = []
  const rows = 10
  for (let row = 0; row <= rows; row++) {
    const t = row / rows,
      round = Math.pow(Math.max(0, 1 - Math.pow(2 * t - 1, 6)), 0.25)
    profile.push([(r0 + (r1 - r0) * t) * round, t * length])
  }
  const shell = along(lathe(profile, 14, { caps: false }), [
    d[0] / length,
    d[1] / length,
    d[2] / length,
  ])
  return moved(shell, from)
}

/** A bone's turn of `x`, `y`, `z` degrees about its own axes, in that order. */
function euler([x, y, z]: Vec3): number[] {
  const quaternion = new Float64Array(4),
    out = new Float64Array(4)
  axisAngleQuaternion(out, [1, 0, 0], x * DEG2RAD)
  multiplyQuaternion(out, out, axisAngleQuaternion(quaternion, [0, 1, 0], y * DEG2RAD))
  multiplyQuaternion(out, out, axisAngleQuaternion(quaternion, [0, 0, 1], z * DEG2RAD))
  return Array.from(out, (value) => Math.round(value * 1e6) / 1e6)
}

/** A pose: each bone's turn in degrees (`euler`), absent unturned, and where the pelvis stands. */
type Pose = { hips: Vec3; turns: Record<string, Vec3> }

/** Both sides at once: `l` as given, `r` mirrored across the body (its y and z turns negated). */
const both = (name: string, [x, y, z]: Vec3, right: Vec3 = [x, -y, -z]) => ({
  [`${name}_l`]: [x, y, z] as Vec3,
  [`${name}_r`]: right,
})

/** Standing, arms hanging a little away from the body, elbows soft. */
const STAND: Pose = {
  hips: [0, 0.95, 0],
  turns: { ...both('upperarm', [0, 0, 7]), ...both('lowerarm', [-10, 0, 0]) },
}

/** A clip of `keys` (seconds and poses): every bone a pose of it turns is keyed at every key. */
function clip(
  gltf: SceneGltf,
  name: string,
  keys: readonly [number, Pose][],
  nodes: Map<string, number>,
) {
  const times = keys.map(([time]) => time)
  const named = new Set(keys.flatMap(([, pose]) => Object.keys(pose.turns)))
  const channels: Channel[] = [
    {
      node: nodes.get('pelvis')!,
      path: 'translation',
      times,
      values: keys.flatMap(([, pose]) => [...pose.hips]),
    },
  ]
  for (const bone of named)
    channels.push({
      node: nodes.get(bone)!,
      path: 'rotation',
      times,
      values: keys.flatMap(([, pose]) => euler(pose.turns[bone] ?? [0, 0, 0])),
    })
  gltf.animation(name, channels)
}

/** The shells of the body, each with the bone that holds it and whether it is a joint's ball. */
function shells(at: (name: string) => Vec3) {
  const parts: { bone: string; mesh: Mesh; ball?: boolean }[] = []
  const add = (bone: string, mesh: Mesh, ball = false) => parts.push({ bone, mesh, ball })
  const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
  add('pelvis', ellipsoid(plus(at('pelvis'), [0, -0.01, 0]), [0.155, 0.11, 0.11]))
  // The torso in three shells wider than they are deep or tall, so each one's capsule lies across
  // the body and leaves the next but one a hand's breadth away: they never meet as the spine bends.
  add('spine_01', ellipsoid(plus(at('spine_01'), [0, 0.07, 0]), [0.125, 0.09, 0.09]))
  add('spine_02', ellipsoid(plus(at('spine_02'), [0, 0.07, 0.005]), [0.15, 0.095, 0.095]))
  add('spine_03', ellipsoid(plus(at('spine_03'), [0, 0.08, 0]), [0.19, 0.115, 0.105]))
  add(
    'neck_01',
    limb(plus(at('neck_01'), [0, -0.02, 0]), plus(at('neck_01'), [0, 0.11, 0]), 0.05, 0.045),
  )
  add('head', ellipsoid(plus(at('head'), [0, 0.11, 0.005]), [0.09, 0.12, 0.105]))
  // The face, a dark visor: which way the mannequin looks, read from any side.
  add('head', ellipsoid(plus(at('head'), [0, 0.1, 0.06]), [0.072, 0.06, 0.052]), true)
  for (const s of ['l', 'r']) {
    const bone = (name: string) => `${name}_${s}`
    add(bone('upperarm'), ellipsoid(at(bone('upperarm')), [0.062, 0.062, 0.062]), true)
    add(bone('upperarm'), limb(at(bone('upperarm')), at(bone('lowerarm')), 0.056, 0.045))
    add(bone('lowerarm'), ellipsoid(at(bone('lowerarm')), [0.044, 0.044, 0.044]), true)
    add(bone('lowerarm'), limb(at(bone('lowerarm')), at(bone('hand')), 0.044, 0.034))
    add(bone('hand'), ellipsoid(plus(at(bone('hand')), [0, -0.08, 0.005]), [0.026, 0.085, 0.05]))
    add(bone('thigh'), limb(at(bone('thigh')), at(bone('calf')), 0.085, 0.06))
    add(bone('calf'), ellipsoid(at(bone('calf')), [0.056, 0.056, 0.056]), true)
    add(bone('calf'), limb(at(bone('calf')), at(bone('foot')), 0.058, 0.04))
    // The ankle's ball turns with the shin it ends: the foot's shell alone makes its capsule.
    add(bone('calf'), ellipsoid(at(bone('foot')), [0.04, 0.04, 0.04]), true)
    add(bone('foot'), ellipsoid(plus(at(bone('foot')), [0, -0.035, 0.045]), [0.046, 0.045, 0.105]))
    // The toes in line with the sole, so the foot's capsule lies level on the floor.
    add(bone('ball'), ellipsoid(plus(at(bone('ball')), [0, 0.02, 0.03]), [0.043, 0.04, 0.05]))
  }
  return parts
}

/**
 * `mannequin`: an artist's mannequin of 1.83 m on the skeleton of Unreal's own (`pelvis`,
 * `spine_01`…`spine_03`, `upperarm_l`, `calf_r`, `ball_l`…), facing +Z, its left +X: a smooth shell
 * a bone, each held whole by its bone, and ball joints at the elbows, knees, shoulders and ankles.
 * The compiler fits its ragdoll to that skin (`model.skeleton.ragdoll`) and keeps three clips:
 * `idle`, a standing breath, and the two ways up from the floor, `getUpFaceUp` from the back and
 * `getUpFaceDown` from the front, each starting lying as a ragdoll comes to rest.
 */
export async function writeMannequin(directory: string) {
  const gltf = new SceneGltf()
  // Base colours are linear, as glTF stores them: a pale warm grey shell, dark joints and visor.
  const shell = gltf.material('shell', [0.62, 0.58, 0.52], { roughness: 0.45 }),
    joint = gltf.material('joint', [0.03, 0.035, 0.045], { roughness: 0.3, metallic: 0.6 })
  const bones = skeleton(),
    places = restPlaces(bones)
  const rank = new Map(bones.map(({ name }, index) => [name, index]))
  const at = (name: string) => places[rank.get(name)!]
  // The bones as nodes, each placed from its parent; the body beside them, under one root.
  const first = gltf.document.nodes.length
  const nodes = new Map(bones.map(({ name }, index) => [name, first + index]))
  for (const [index, { name, offset }] of bones.entries()) {
    const children = bones.flatMap((bone, child) => (bone.parent === index ? [first + child] : []))
    gltf.node({ name, translation: [...offset], ...(children.length ? { children } : {}) })
  }
  const inverseBinds = places.flatMap(([x, y, z]) => [
    1,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
    0,
    -x,
    -y,
    -z,
    1,
  ])
  const skin = gltf.skin('mannequin', [...nodes.values()], inverseBinds, first)
  const parts = shells(at).map(({ bone, mesh, ball }) => ({
    mesh,
    material: ball ? joint : shell,
    joint: rank.get(bone)!,
  }))
  const body = gltf.node({ name: 'body', mesh: gltf.skinned('mannequin', parts), skin })
  gltf.node({ name: 'mannequin', children: [first, body] }, true)

  // Idle: a slow breath through the chest, a look round, the weight shifting from foot to foot.
  const breath = (lift: number, look: number, sway: number): Pose => ({
    hips: [sway * 0.012, 0.95, 0],
    turns: {
      ...STAND.turns,
      pelvis: [0, 0, sway * 1.5],
      spine_02: [lift, 0, -sway * 0.8],
      spine_03: [lift * 0.6, look * 0.3, -sway * 0.7],
      head: [-lift * 0.5, look, 0],
      ...both('upperarm', [lift * 0.6, 0, 7 + lift * 0.4]),
      ...both('thigh', [0, 0, -sway * 1.5], [0, 0, -sway * 1.5]),
    },
  })
  clip(
    gltf,
    'idle',
    [
      [0, breath(0, 0, 0)],
      [1, breath(1.8, 9, 1)],
      [2, breath(0, 2, 0)],
      [3, breath(1.8, -7, -1)],
      [4, breath(0, 0, 0)],
    ],
    nodes,
  )

  // Up from the back: sit up on the hands, draw the knees in, lean over the feet, rise.
  clip(
    gltf,
    'getUpFaceUp',
    [
      [0, { hips: [0, 0.11, 0], turns: { pelvis: [-90, 0, 0], ...both('upperarm', [0, 0, 12]) } }],
      [
        0.5,
        {
          hips: [0, 0.12, 0],
          turns: {
            pelvis: [-55, 0, 0],
            spine_01: [15, 0, 0],
            spine_02: [15, 0, 0],
            spine_03: [10, 0, 0],
            ...both('upperarm', [30, 0, 14]),
            ...both('thigh', [-35, 0, 0]),
          },
        },
      ],
      [
        1.0,
        {
          hips: [0, 0.13, 0],
          turns: {
            pelvis: [-25, 0, 0],
            spine_01: [10, 0, 0],
            spine_02: [10, 0, 0],
            spine_03: [5, 0, 0],
            ...both('upperarm', [25, 0, 15]),
            ...both('thigh', [-95, 0, 4]),
            ...both('calf', [125, 0, 0]),
            ...both('foot', [-10, 0, 0]),
          },
        },
      ],
      [
        1.5,
        {
          hips: [0, 0.3, 0.12],
          turns: {
            pelvis: [5, 0, 0],
            spine_01: [20, 0, 0],
            spine_02: [15, 0, 0],
            spine_03: [5, 0, 0],
            ...both('upperarm', [-50, 0, 8]),
            ...both('lowerarm', [-30, 0, 0]),
            ...both('thigh', [-120, 0, 5]),
            ...both('calf', [130, 0, 0]),
            ...both('foot', [-15, 0, 0]),
          },
        },
      ],
      [
        2.0,
        {
          hips: [0, 0.62, 0.05],
          turns: {
            pelvis: [15, 0, 0],
            spine_01: [10, 0, 0],
            spine_02: [5, 0, 0],
            ...both('upperarm', [-25, 0, 8]),
            ...both('lowerarm', [-25, 0, 0]),
            ...both('thigh', [-80, 0, 3]),
            ...both('calf', [95, 0, 0]),
            ...both('foot', [-15, 0, 0]),
          },
        },
      ],
      [2.6, STAND],
    ],
    nodes,
  )

  // Up from the front: push up on the arms, knees under the hips, kneel, step a foot through, rise.
  clip(
    gltf,
    'getUpFaceDown',
    [
      [
        0,
        {
          hips: [0, 0.11, 0],
          turns: {
            pelvis: [90, 0, 0],
            ...both('upperarm', [0, 0, 15]),
            ...both('foot', [50, 0, 0]),
          },
        },
      ],
      [
        0.6,
        {
          hips: [0, 0.22, 0],
          turns: {
            pelvis: [75, 0, 0],
            spine_02: [-8, 0, 0],
            spine_03: [-6, 0, 0],
            head: [-15, 0, 0],
            ...both('upperarm', [-80, 0, 10]),
            ...both('lowerarm', [-15, 0, 0]),
            ...both('foot', [50, 0, 0]),
          },
        },
      ],
      [
        1.2,
        {
          hips: [0, 0.5, -0.05],
          turns: {
            pelvis: [70, 0, 0],
            spine_01: [8, 0, 0],
            spine_02: [8, 0, 0],
            head: [-20, 0, 0],
            ...both('upperarm', [-75, 0, 6]),
            ...both('thigh', [-70, 0, 0]),
            ...both('calf', [90, 0, 0]),
            ...both('foot', [40, 0, 0]),
          },
        },
      ],
      [
        1.8,
        {
          hips: [0, 0.6, 0.02],
          turns: {
            pelvis: [20, 0, 0],
            spine_01: [5, 0, 0],
            ...both('upperarm', [-15, 0, 8]),
            ...both('thigh', [-20, 0, 0]),
            ...both('calf', [90, 0, 0]),
            ...both('foot', [30, 0, 0]),
          },
        },
      ],
      [
        2.3,
        {
          hips: [0, 0.74, 0.08],
          turns: {
            pelvis: [10, 0, 0],
            spine_01: [5, 0, 0],
            ...both('upperarm', [-20, 0, 8]),
            ...both('lowerarm', [-20, 0, 0]),
            thigh_l: [-85, 0, 0],
            calf_l: [80, 0, 0],
            foot_l: [5, 0, 0],
            thigh_r: [-10, 0, 0],
            calf_r: [80, 0, 0],
            foot_r: [30, 0, 0],
          },
        },
      ],
      [2.9, STAND],
    ],
    nodes,
  )
  await gltf.write(directory, 'mannequin')
}
