import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { bufferPacker } from './gltf.ts'
import type { GltfDocument } from './gltf-types.ts'
import type { Vec3 } from './random.ts'
import {
  axisAngleQuaternion,
  conjugateQuaternion,
  multiplyQuaternion,
} from '#engine/packages/math/src/quaternion/quaternion.ts'
import { DEG2RAD, PI, TAU } from '#engine/packages/math/src/constants.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'

/** How fast Hero's gaits carry it, in metres a second: its legs are 0.66 m long. */
const HERO_WALK_SPEED = 0.8
const HERO_RUN_SPEED = 2.4

const IDENTITY: readonly number[] = [0, 0, 0, 1]
const product = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  multiplyQuaternion(new Float64Array(4), a, b)
const inverse = (a: ArrayLike<number>) => conjugateQuaternion(new Float64Array(4), a)
const about = (axis: Vec3, degrees: number) =>
  axisAngleQuaternion(new Float64Array(4), axis, degrees * DEG2RAD)

/** A turn of `x`, `y`, `z` degrees about a bone's own axes, in that order. */
const euler = ([x, y, z]: Vec3) =>
  product(product(about([1, 0, 0], x), about([0, 1, 0], y)), about([0, 0, 1], z))

/**
 * A pose, as the mannequin's (`mannequin.ts`): each bone's turn in degrees about its own axes, as
 * if every bone stood unturned at rest with the arms hanging, facing +Z, its left +X; where the
 * hips stand over `Root`; where `Root` stands, the motion a gait carries forward.
 */
type Pose = { root?: Vec3; hips: Vec3; turns: Readonly<Record<string, Vec3>> }

/** Both sides at once: `Left` as given, `Right` mirrored across the body (its y and z negated). */
const both = (name: string, [x, y, z]: Vec3, right: Vec3 = [x, -y, -z]) => ({
  [`Left${name}`]: [x, y, z] as Vec3,
  [`Right${name}`]: right,
})

/** Where the hips stand at rest, over the floor. */
const HIPS: Vec3 = [0, 0.787, 0]

/** The bones every clip keys: the body, not the fingers, which follow their hands. */
const KEYED = [
  'Hips',
  'Spine',
  'Chest',
  'UpperChest',
  'Neck',
  'Head',
  ...['Left', 'Right'].flatMap((side) =>
    ['Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toes'].map(
      (bone) => side + bone,
    ),
  ),
]

/** Standing, arms hanging a little away from the body, elbows soft. */
const STAND: Pose = {
  hips: HIPS,
  turns: { ...both('UpperArm', [0, 0, 9]), ...both('LowerArm', [-12, 0, 0]) },
}

/** Hero's skeleton read from its model: each node's parent, rest turn and place. */
function restOf(gltf: GltfDocument) {
  const index = new Map(gltf.nodes.map((node, at) => [node.name ?? '', at]))
  const parent = new Map<number, number>()
  gltf.nodes.forEach((node, at) => node.children?.forEach((child) => parent.set(child, at)))
  const local = (at: number) => gltf.nodes[at].rotation ?? IDENTITY
  const worlds = new Map<number, Float64Array>()
  const world = (at: number): Float64Array => {
    const known = worlds.get(at)
    if (known) return known
    const up = parent.get(at)
    const turn = up === undefined ? Float64Array.from(local(at)) : product(world(up), local(at))
    worlds.set(at, turn)
    return turn
  }
  const node = (name: string) => {
    const at = index.get(name)
    if (at === undefined) throw new Error(`Hero has no bone ${name}`)
    return at
  }
  const place = (at: number): Vec3 => (gltf.nodes[at].translation as Vec3 | undefined) ?? [0, 0, 0]
  const count = gltf.nodes.length
  return { node, parent, world, local, place, count }
}

/**
 * The arms hang from the shoulders: Hero's rest is a T, its arms along ±X; a quarter turn about Z
 * lowers each arm, and everything it holds, to the side of the body, as the mannequin stands.
 */
const HANG = { Left: about([0, 0, 1], -90), Right: about([0, 0, 1], 90) }

/** Each keyed bone's turn from its parent in `pose`, for Hero's own rest. */
function solve(pose: Pose, rest: ReturnType<typeof restOf>) {
  const { node, parent, world } = rest
  const moved = new Map<string, Float64Array>(),
    placed = new Map<string, Float64Array>()
  const nameOf = new Map(KEYED.map((name) => [node(name), name]))
  const arm = (name: string): keyof typeof HANG | null => {
    for (let at: number | undefined = node(name); at !== undefined; at = parent.get(at)) {
      const bone = nameOf.get(at)
      if (bone === 'LeftUpperArm') return 'Left'
      if (bone === 'RightUpperArm') return 'Right'
    }
    return null
  }
  const turns: Record<string, number[]> = {}
  for (const name of KEYED) {
    const up = nameOf.get(parent.get(node(name)) ?? -1)
    // As if at rest every bone were unturned, the arms hanging: the turns down from the hips.
    const virtual = product(up ? moved.get(up)! : IDENTITY, euler(pose.turns[name] ?? [0, 0, 0]))
    moved.set(name, virtual)
    const side = arm(name)
    const real = product(side ? product(virtual, HANG[side]) : virtual, world(node(name)))
    placed.set(name, real)
    const local = product(inverse(up ? placed.get(up)! : IDENTITY), real)
    turns[name] = Array.from(local, (value) => Math.round(value * 1e6) / 1e6)
  }
  return turns
}

/** One leg's turns that put its ankle at `ankle`, from the hip joint at `hip`, both as (y, z) in
 *  the body's side plane, the foot pitched `pitch` degrees (toes up): Hero's thigh is 0.312 m and
 *  its shin 0.3445 m in that plane, both nearly straight down at rest. */
function leg(hip: [number, number], ankle: [number, number], pitch = 0): Record<string, Vec3> {
  const THIGH = 0.312,
    SHIN = 0.3445,
    THIGH_REST = Math.atan2(-0.001, 0.312),
    SHIN_REST = Math.atan2(-0.032, 0.343)
  const dy = ankle[0] - hip[0],
    dz = ankle[1] - hip[1]
  const reach = Math.min(length2(dy, dz), (THIGH + SHIN) * 0.9995)
  const toward = Math.atan2(dz, -dy)
  const opening = Math.acos((THIGH * THIGH + reach * reach - SHIN * SHIN) / (2 * THIGH * reach))
  const thigh = toward + opening
  const knee: [number, number] = [
    hip[0] - THIGH * Math.cos(thigh),
    hip[1] + THIGH * Math.sin(thigh),
  ]
  const shin = Math.atan2(ankle[1] - knee[1], knee[0] - ankle[0])
  const a = (thigh - THIGH_REST) / DEG2RAD,
    b = (shin - SHIN_REST) / DEG2RAD
  return { UpperLeg: [-a, 0, 0], LowerLeg: [a - b, 0, 0], Foot: [b - pitch, 0, 0] }
}

/** `leg` for both sides, named. */
const legs = (left: Record<string, Vec3>, right: Record<string, Vec3>) =>
  Object.fromEntries([
    ...Object.entries(left).map(([bone, turn]) => [`Left${bone}`, turn]),
    ...Object.entries(right).map(([bone, turn]) => [`Right${bone}`, turn]),
  ]) as Record<string, Vec3>

/** How high each joint stands over the floor when its part rests on it: the feet flat, the toes,
 *  the hands, the knees, the elbows, the pelvis, the head. */
const CONTACTS: Readonly<Record<string, number>> = {
  Hips: 0.12,
  Head: 0.13,
  Visor: 0.13,
  ...Object.fromEntries(
    ['Left', 'Right'].flatMap((side) => [
      [`${side}Foot`, 0.113],
      [`${side}Toes`, 0.065],
      [`${side}Hand`, 0.05],
      [`${side}LowerLeg`, 0.07],
      [`${side}LowerArm`, 0.05],
    ]),
  ),
}

/** `pose` with its hips raised or lowered until its lowest part rests on the floor. */
function grounded(pose: Pose, rest: ReturnType<typeof restOf>): Pose {
  const turns = solve(pose, rest)
  const nameOf = new Map(KEYED.map((name) => [rest.node(name), name]))
  const hips = rest.node('Hips')
  const places = new Map<number, { turn: Float64Array; at: Vec3 }>()
  const placed = (at: number): { turn: Float64Array; at: Vec3 } => {
    const known = places.get(at)
    if (known) return known
    const name = nameOf.get(at)
    const turn = name ? turns[name] : rest.local(at)
    const offset = at === hips ? pose.hips : rest.place(at)
    const up = rest.parent.get(at)
    let result
    if (up === undefined) result = { turn: Float64Array.from(turn), at: offset }
    else {
      const parent = placed(up)
      const moved = product(product(parent.turn, [...offset, 0]), inverse(parent.turn))
      result = {
        turn: product(parent.turn, turn),
        at: [parent.at[0] + moved[0], parent.at[1] + moved[1], parent.at[2] + moved[2]] as Vec3,
      }
    }
    places.set(at, result)
    return result
  }
  const lowest = Math.min(
    ...Object.entries(CONTACTS).map(([name, clear]) => placed(rest.node(name)).at[1] - clear),
  )
  return { ...pose, hips: [pose.hips[0], pose.hips[1] - lowest, pose.hips[2]] }
}

/** One leg of a body whose pelvis is pitched `pelvis` degrees (forward), its ankle `down` metres
 *  under its hip joint and `ahead` metres in front, both counted level, the foot's toes `toesUp`
 *  degrees up from level. */
function seatedLeg(pelvis: number, down: number, ahead: number, toesUp = 0) {
  const turn = -pelvis * DEG2RAD
  const y = -down * Math.cos(turn) - ahead * Math.sin(turn),
    z = -down * Math.sin(turn) + ahead * Math.cos(turn)
  return leg([0, 0], [y, z], pelvis + toesUp)
}

/** Eases 0 to 1 slowly at both ends. */
const ease = (t: number) => 0.5 - 0.5 * Math.cos(PI * clamp(t, 0, 1))

/**
 * A gait of `period` seconds at `speed` metres a second, `keys` keys: each foot planted for
 * `stance` of the period, carried forward between, lifted `lift` metres; the hips dip `dip`
 * metres as a foot lands; `lean` degrees forward; the arms swing `swing` degrees, elbows bent
 * `elbow`. The feet stay where they land while `Root` carries the body on.
 */
function gait(o: {
  period: number
  speed: number
  stance: number
  lift: number
  hips: number
  dip: number
  lean: number
  swing: number
  elbow: number
  keys: number
}): [number, Pose][] {
  const travel = o.speed * o.period * o.stance,
    reach = travel / 2
  // One foot's place over the floor at `phase` (0: it lands), relative to the hips.
  const foot = (phase: number): [number, number, number] => {
    const p = ((phase % 1) + 1) % 1
    if (p < o.stance) return [0.113, reach - (p / o.stance) * travel - 0.033, 0]
    const u = (p - o.stance) / (1 - o.stance)
    return [0.113 + o.lift * Math.sin(PI * u), -reach + 2 * reach * ease(u) - 0.033, 0]
  }
  const poses: [number, Pose][] = []
  for (let key = 0; key <= o.keys; key++) {
    const t = (key / o.keys) * o.period,
      phase = t / o.period
    // The hips lowest as each foot lands, twice a period.
    const height = o.hips - o.dip * (0.5 + 0.5 * Math.cos(2 * TAU * phase))
    const hip: [number, number] = [height - 0.019, 0]
    const l = foot(phase),
      r = foot(phase + 0.5)
    // The heel rises as the foot leaves the floor, the toes rise as it lands.
    const roll = (p: number) => {
      const q = ((p % 1) + 1) % 1
      return q < 0.08
        ? 12 * (1 - q / 0.08)
        : q > o.stance - 0.15 && q < o.stance
          ? -25 * ease((q - o.stance + 0.15) / 0.15)
          : 0
    }
    const arm = o.swing * Math.cos(TAU * phase)
    poses.push([
      t,
      {
        root: [0, 0, o.speed * t],
        hips: [0, height, 0],
        turns: {
          // The shoulders turn against the stride, the pelvis square: a turned pelvis would carry
          // the planted foot with it.
          Spine: [o.lean * 0.4, -arm * 0.08, 0],
          Chest: [o.lean * 0.3, -arm * 0.08, 0],
          UpperChest: [o.lean * 0.3, 0, 0],
          Head: [-o.lean * 0.6, 0, 0],
          ...legs(leg(hip, [l[0], l[1]], roll(phase)), leg(hip, [r[0], r[1]], roll(phase + 0.5))),
          LeftUpperArm: [arm, 0, 9],
          RightUpperArm: [-arm, 0, -9],
          ...both('LowerArm', [-o.elbow, 0, 0]),
        },
      },
    ])
  }
  return poses
}

/** Up from the back, as the mannequin's (`mannequin.ts`), at Hero's height. */
const GET_UP_FACE_UP: [number, Pose][] = [
  [0, { hips: [0, 0.13, 0], turns: { Hips: [-90, 0, 0], ...both('UpperArm', [0, 0, 12]) } }],
  [
    0.5,
    {
      hips: [0, 0.14, 0],
      turns: {
        Hips: [-55, 0, 0],
        Spine: [15, 0, 0],
        Chest: [15, 0, 0],
        UpperChest: [10, 0, 0],
        // Propped on straight arms behind, the hands flat on the floor.
        ...both('UpperArm', [48, 0, 14]),
        ...both('UpperLeg', [-35, 0, 0]),
      },
    },
  ],
  [
    1.0,
    {
      hips: [0, 0.14, 0],
      turns: {
        Hips: [-25, 0, 0],
        Spine: [10, 0, 0],
        Chest: [10, 0, 0],
        UpperChest: [5, 0, 0],
        ...both('UpperArm', [25, 0, 15]),
        // The knees drawn up, the feet flat on the floor a forearm in front.
        ...legs(seatedLeg(-25, 0.02, 0.33), seatedLeg(-25, 0.02, 0.33)),
      },
    },
  ],
  [
    1.5,
    {
      hips: [0, 0.26, 0.1],
      turns: {
        Hips: [5, 0, 0],
        Spine: [20, 0, 0],
        Chest: [15, 0, 0],
        UpperChest: [5, 0, 0],
        ...both('UpperArm', [-50, 0, 8]),
        ...both('LowerArm', [-30, 0, 0]),
        // Crouched over the feet, the weight on them.
        ...legs(seatedLeg(5, 0.13, 0.1), seatedLeg(5, 0.13, 0.1)),
      },
    },
  ],
  [
    2.0,
    {
      hips: [0, 0.52, 0.04],
      turns: {
        Hips: [15, 0, 0],
        Spine: [10, 0, 0],
        Chest: [5, 0, 0],
        ...both('UpperArm', [-25, 0, 8]),
        ...both('LowerArm', [-25, 0, 0]),
        ...legs(seatedLeg(15, 0.39, 0.06), seatedLeg(15, 0.39, 0.06)),
      },
    },
  ],
  [2.6, STAND],
]

/** Up from the front: push up on the arms, knees under the hips, kneel, a foot through, rise. */
const GET_UP_FACE_DOWN: [number, Pose][] = [
  [
    0,
    {
      hips: [0, 0.13, 0],
      turns: { Hips: [90, 0, 0], ...both('UpperArm', [0, 0, 15]), ...both('Foot', [50, 0, 0]) },
    },
  ],
  [
    0.6,
    {
      hips: [0, 0.2, 0],
      turns: {
        Hips: [75, 0, 0],
        Chest: [-8, 0, 0],
        UpperChest: [-6, 0, 0],
        Head: [-15, 0, 0],
        ...both('UpperArm', [-80, 0, 10]),
        ...both('LowerArm', [-15, 0, 0]),
        ...both('Foot', [50, 0, 0]),
      },
    },
  ],
  [
    1.2,
    {
      hips: [0, 0.42, -0.04],
      turns: {
        Hips: [70, 0, 0],
        Spine: [8, 0, 0],
        Chest: [8, 0, 0],
        Head: [-20, 0, 0],
        ...both('UpperArm', [-75, 0, 6]),
        // On all fours: the knees under the hips, on the floor, the feet stretched behind them.
        ...both('UpperLeg', [-70, 0, 0]),
        ...both('LowerLeg', [90, 0, 0]),
        ...both('Foot', [80, 0, 0]),
      },
    },
  ],
  [
    1.8,
    {
      hips: [0, 0.5, 0.02],
      turns: {
        Hips: [20, 0, 0],
        Spine: [5, 0, 0],
        ...both('UpperArm', [-15, 0, 8]),
        ...both('UpperLeg', [-20, 0, 0]),
        ...both('LowerLeg', [90, 0, 0]),
        ...both('Foot', [80, 0, 0]),
      },
    },
  ],
  [
    2.3,
    {
      hips: [0, 0.62, 0.06],
      turns: {
        Hips: [10, 0, 0],
        Spine: [5, 0, 0],
        ...both('UpperArm', [-20, 0, 8]),
        ...both('LowerArm', [-20, 0, 0]),
        LeftUpperLeg: [-85, 0, 0],
        LeftLowerLeg: [80, 0, 0],
        LeftFoot: [5, 0, 0],
        RightUpperLeg: [-10, 0, 0],
        RightLowerLeg: [80, 0, 0],
        RightFoot: [80, 0, 0],
      },
    },
  ],
  [2.9, STAND],
]

/** Idle: a slow breath through the chest, a look round, the weight shifting from foot to foot. */
function idle(): [number, Pose][] {
  const breath = (lift: number, look: number, sway: number): Pose => ({
    hips: [sway * 0.01, HIPS[1], 0],
    turns: {
      ...STAND.turns,
      Hips: [0, 0, sway * 1.5],
      Chest: [lift, 0, -sway * 0.8],
      UpperChest: [lift * 0.6, look * 0.3, -sway * 0.7],
      Head: [-lift * 0.5, look, 0],
      ...both('UpperArm', [lift * 0.6, 0, 9 + lift * 0.4]),
      ...both('UpperLeg', [0, 0, -sway * 1.5], [0, 0, -sway * 1.5]),
    },
  })
  return [
    [0, breath(0, 0, 0)],
    [1, breath(1.8, 9, 1)],
    [2, breath(0, 2, 0)],
    [3, breath(1.8, -7, -1)],
    [4, breath(0, 0, 0)],
  ]
}

/** The right arm raised and waved from the elbow, `waves` times, `seconds` each; `once` raises
 *  it first and lowers it after, a greeting, else it stays raised, a loop. */
function wave(waves: number, seconds: number, once: boolean): [number, Pose][] {
  const raised = (sway: number): Pose => ({
    hips: HIPS,
    turns: {
      ...STAND.turns,
      UpperChest: [0, -4, 3],
      Head: [0, -10, 4],
      // The upper arm out to the side a little over level, the forearm upright, swaying.
      RightUpperArm: [12, 0, -95],
      RightLowerArm: [0, 0, -72 + sway],
      RightHand: [0, 0, sway * 0.4],
    },
  })
  const keys: [number, Pose][] = []
  const start = once ? 0.45 : 0
  if (once) keys.push([0, STAND])
  for (let i = 0; i <= waves * 2; i++)
    keys.push([start + (i * seconds) / 2, raised(i % 2 === 0 ? -18 : 18)])
  if (once) keys.push([start + waves * seconds + 0.45, STAND])
  return keys
}

/**
 * `hero`: the robot of Trillion3D, its editor and AI Desktop Studio, as modelled
 * (`models/hero/`, `CREDITS.md`), with clips written here: `idle`; `walk` and `run`, which carry
 * it forward at its feet (`Root`, a joint under the model added below its hips: `HERO_WALK_SPEED`,
 * `HERO_RUN_SPEED`); `wave`, its right arm waved round and round; `greet`, a wave played once; and
 * the two ways up from the floor, `getUpFaceUp` and `getUpFaceDown`, each starting lying as a
 * ragdoll comes to rest. The model's own file is the library's, served beside: this one adds a
 * root joint and its clips, in `clips.bin`.
 */
export async function writeHero(models: string, directory: string) {
  const gltf: GltfDocument = JSON.parse(await readFile(resolve(models, 'hero/hero.gltf'), 'utf8'))
  const binary = await readFile(resolve(models, 'hero/hero.bin'))
  const pack = bufferPacker(1, gltf.bufferViews.length, gltf.accessors.length)
  const rest = restOf(gltf)
  // Root: a joint on the floor holding the hips, the one a gait's root motion carries.
  const hips = rest.node('Hips')
  const holder = gltf.nodes.findIndex((node) => node.children?.includes(hips))
  const root = gltf.nodes.push({ name: 'Root', children: [hips] }) - 1
  gltf.nodes[holder].children = gltf.nodes[holder].children!.map((child) =>
    child === hips ? root : child,
  )
  for (const skin of gltf.skins ?? []) {
    const accessor = gltf.accessors[skin.inverseBindMatrices],
      view = gltf.bufferViews[accessor.bufferView]
    const binds = new Float32Array(
      binary.buffer,
      // The model's views hold their accessors from their first byte.
      binary.byteOffset + view.byteOffset,
      accessor.count * 16,
    )
    skin.joints.push(root)
    skin.inverseBindMatrices = pack.accessor(
      [...binds, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      16,
      'matrix',
    )
  }
  const clip = (name: string, keys: readonly [number, Pose][]) => {
    const times = keys.map(([time]) => time)
    const input = pack.accessor(times, 1, 'key')
    const solved = keys.map(([, pose]) => solve(pose, rest))
    const tracks: [number, 'translation' | 'rotation', number[]][] = [
      [root, 'translation', keys.flatMap(([, pose]) => [...(pose.root ?? [0, 0, 0])])],
      [hips, 'translation', keys.flatMap(([, pose]) => [...pose.hips])],
      ...KEYED.map((bone): [number, 'rotation', number[]] => [
        rest.node(bone),
        'rotation',
        solved.flatMap((turns) => turns[bone]),
      ]),
    ]
    const samplers = tracks.map(([, path, values]) => ({
      input,
      output: pack.accessor(values, path === 'rotation' ? 4 : 3, 'key'),
      interpolation: 'LINEAR' as const,
    }))
    ;(gltf.animations ??= []).push({
      name,
      samplers,
      channels: tracks.map(([node, path], sampler) => ({ sampler, target: { node, path } })),
    })
  }
  clip('idle', idle())
  clip(
    'walk',
    gait({
      period: 0.9,
      speed: HERO_WALK_SPEED,
      stance: 0.6,
      lift: 0.07,
      hips: 0.765,
      dip: 0.025,
      lean: 4,
      swing: 18,
      elbow: 15,
      keys: 24,
    }),
  )
  clip(
    'run',
    gait({
      period: 0.62,
      speed: HERO_RUN_SPEED,
      stance: 0.36,
      lift: 0.16,
      hips: 0.74,
      dip: 0.04,
      lean: 12,
      swing: 40,
      elbow: 85,
      keys: 24,
    }),
  )
  clip('wave', wave(2, 0.7, false))
  clip('greet', wave(2, 0.6, true))
  // Each key of the ways up rests its lowest part on the floor, whatever Hero's proportions.
  const onFloor = (keys: [number, Pose][]) =>
    keys.map(([time, pose]): [number, Pose] => [time, grounded(pose, rest)])
  clip('getUpFaceUp', onFloor(GET_UP_FACE_UP))
  clip('getUpFaceDown', onFloor(GET_UP_FACE_DOWN))
  gltf.bufferViews.push(...pack.views)
  gltf.accessors.push(...pack.accessors)
  gltf.buffers.push({ uri: 'clips.bin', byteLength: pack.byteLength() })
  gltf.asset = { ...gltf.asset, generator: 'Trillion3D example writer' }
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'clips.bin'), Buffer.concat(pack.chunks))
  await writeFile(resolve(directory, 'hero.gltf'), JSON.stringify(gltf))
}
