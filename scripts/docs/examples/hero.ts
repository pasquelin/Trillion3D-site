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
const HERO_JOG_SPEED = 1.6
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

/** A bone's turn: degrees about its own axes (`euler`), or a quaternion worked out whole. */
type Turn = Vec3 | Float64Array

/**
 * A pose, as the mannequin's (`mannequin.ts`): each bone's turn in degrees about its own axes, as
 * if every bone stood unturned at rest with the arms hanging, facing +Z, its left +X; where the
 * hips stand over `Root`; where `Root` stands, the motion a gait carries forward, and how far it
 * has turned about the vertical, in degrees to the left (a turn on the spot).
 */
type Pose = { root?: Vec3; rootTurn?: number; hips: Vec3; turns: Readonly<Record<string, Turn>> }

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
    const turn = pose.turns[name]
    const own = turn instanceof Float64Array ? turn : euler(turn ?? [0, 0, 0])
    const virtual = product(up ? moved.get(up)! : IDENTITY, own)
    moved.set(name, virtual)
    const side = arm(name)
    const real = product(side ? product(virtual, HANG[side]) : virtual, world(node(name)))
    placed.set(name, real)
    const local = product(inverse(up ? placed.get(up)! : IDENTITY), real)
    turns[name] = Array.from(local, (value) => Math.round(value * 1e6) / 1e6)
  }
  return turns
}

/** How far the thigh and the shin swing forward from their rest, in degrees, to put the ankle at
 *  `ankle` from the hip joint at `hip`, both as (y, z) in the leg's plane: Hero's thigh is 0.312 m
 *  and its shin 0.3445 m in that plane, both nearly straight down at rest. */
function bends(hip: [number, number], ankle: [number, number]): [number, number] {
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
  return [(thigh - THIGH_REST) / DEG2RAD, (shin - SHIN_REST) / DEG2RAD]
}

/** One leg's turns that put its ankle at `ankle`, from the hip joint at `hip`, both as (y, z) in
 *  the body's side plane, the foot pitched `pitch` degrees (toes up). */
function leg(hip: [number, number], ankle: [number, number], pitch = 0): Record<string, Vec3> {
  const [a, b] = bends(hip, ankle)
  return { UpperLeg: [-a, 0, 0], LowerLeg: [a - b, 0, 0], Foot: [b - pitch, 0, 0] }
}

/** Where a hip joint stands out from the middle of the body, and where its ankle stands out from
 *  the hip at rest — the knee bows out a little —, in metres. */
const HIP_OUT = 0.1003,
  ANKLE_OUT = 0.0536

/**
 * One leg's turns that put its ankle at `ankle`, from its hip joint at `hip`, both (x, y, z) in
 * the body (x its left, y up, z ahead), `side` 1 for the left leg and −1 for the right: the leg's
 * plane leaned about the body's forward axis, so the ankle stands out or in from where it rests —
 * a step to the side —, and turned `yaw` degrees to the left about the vertical, the foot with
 * it — a step round a turn. The foot stays level, pitched `pitch` degrees (toes up).
 */
function sideLeg(side: 1 | -1, hip: Vec3, ankle: Vec3, pitch = 0, yaw = 0): Record<string, Turn> {
  // The ankle seen from a frame turned with the foot.
  const back = -yaw * DEG2RAD,
    dx = ankle[0] - hip[0],
    dz = ankle[2] - hip[2]
  const x = dx * Math.cos(back) + dz * Math.sin(back),
    y = ankle[1] - hip[1],
    z = -dx * Math.sin(back) + dz * Math.cos(back)
  // The rest leg's ankle stands `out` across and `drop` down: leaned, it stands at `x` and `y`.
  const out = side * ANKLE_OUT,
    drop = Math.sqrt(Math.max(x * x + y * y - out * out, 1e-6))
  const lean = (Math.atan2(x, -y) - Math.atan2(out, drop)) / DEG2RAD
  const [a, b] = bends([0, 0], [-drop, z])
  return {
    [`${side > 0 ? 'Left' : 'Right'}UpperLeg`]: product(
      product(about([0, 1, 0], yaw), about([0, 0, 1], lean)),
      about([1, 0, 0], -a),
    ),
    [`${side > 0 ? 'Left' : 'Right'}LowerLeg`]: about([1, 0, 0], a - b),
    // Level again: the shin's bend, lean and turn undone, the pitch alone kept.
    [`${side > 0 ? 'Left' : 'Right'}Foot`]: product(
      product(about([1, 0, 0], b), about([0, 0, 1], -lean)),
      about([1, 0, 0], -pitch),
    ),
  }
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
 * `elbow`. The feet stay where they land while `Root` carries the body on — ahead, or along
 * `way` (x, z) in the body, x its left: backwards, to a side, on a slant, each foot then set
 * `width` metres further out than at rest so that the legs never cross. The left foot lands as
 * the clip starts and the right foot half a period later, unless `from` starts the loop that
 * share of a period on: 0.5 starts it on the right foot's landing.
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
  way?: readonly [number, number]
  width?: number
  from?: number
}): [number, Pose][] {
  const [wayX, wayZ] = o.way ?? [0, 1],
    width = o.width ?? 0,
    from = o.from ?? 0
  const travel = o.speed * o.period * o.stance,
    reach = travel / 2
  // One foot's height over the floor at `phase` (0: it lands) and how far along the way it stands
  // from its rest under the hips.
  const foot = (phase: number): [number, number] => {
    const p = ((phase % 1) + 1) % 1
    if (p < o.stance) return [0.113, reach - (p / o.stance) * travel]
    const u = (p - o.stance) / (1 - o.stance)
    return [0.113 + o.lift * Math.sin(PI * u), -reach + 2 * reach * ease(u)]
  }
  // The heel rises as the foot leaves the floor, the toes rise as it lands; walking backwards,
  // the toes land first and the heel leaves last.
  const roll = (p: number) => {
    const q = ((p % 1) + 1) % 1
    return (
      (q < 0.08
        ? 12 * (1 - q / 0.08)
        : q > o.stance - 0.15 && q < o.stance
          ? -25 * ease((q - o.stance + 0.15) / 0.15)
          : 0) * wayZ
    )
  }
  const poses: [number, Pose][] = []
  for (let key = 0; key <= o.keys; key++) {
    const t = (key / o.keys) * o.period,
      phase = t / o.period + from
    // The hips lowest as each foot lands, twice a period.
    const height = o.hips - o.dip * (0.5 + 0.5 * Math.cos(2 * TAU * phase))
    const hip: [number, number] = [height - 0.019, 0]
    const l = foot(phase),
      r = foot(phase + 0.5)
    // Each foot along the way: straight ahead, the legs swing in the body's side plane; else
    // each leg leans out or in as well.
    const ahead = wayX === 0 && width === 0
    const stride = ([y, along]: [number, number], side: 1 | -1, pitch: number) =>
      sideLeg(
        side,
        [side * HIP_OUT, height - 0.019, 0],
        [side * (HIP_OUT + ANKLE_OUT + width) + wayX * along, y, wayZ * along - 0.033],
        pitch,
      )
    const arm = o.swing * wayZ * Math.cos(TAU * phase)
    poses.push([
      t,
      {
        root: [wayX * o.speed * t, 0, wayZ * o.speed * t],
        hips: [0, height, 0],
        turns: {
          // The shoulders turn against the stride, the pelvis square: a turned pelvis would carry
          // the planted foot with it.
          Spine: [o.lean * 0.4, -arm * 0.08, 0],
          Chest: [o.lean * 0.3, -arm * 0.08, 0],
          UpperChest: [o.lean * 0.3, 0, 0],
          Head: [-o.lean * 0.6, 0, 0],
          ...(ahead
            ? legs(
                leg(hip, [l[0], wayZ * l[1] - 0.033], roll(phase)),
                leg(hip, [r[0], wayZ * r[1] - 0.033], roll(phase + 0.5)),
              )
            : { ...stride(l, 1, roll(phase)), ...stride(r, -1, roll(phase + 0.5)) }),
          LeftUpperArm: [arm, 0, 9],
          RightUpperArm: [-arm, 0, -9],
          ...both('LowerArm', [-o.elbow, 0, 0]),
        },
      },
    ])
  }
  return poses
}

/** `point` (x, y, z) turned `degrees` to the left about the vertical. */
function turnedLeft([x, y, z]: Vec3, degrees: number): Vec3 {
  const angle = degrees * DEG2RAD
  return [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)]
}

/**
 * A quarter turn on the spot in `seconds`, `side` 1 to the left and −1 to the right: `Root` turns
 * the body round between the feet, the head leading; the foot on the side it turns to steps round
 * first, the other after it, each planted foot staying where it stands while the body turns over
 * it. The feet end as they began, a quarter turn round. It stands still for its first and last
 * fifth: a fade into it or out of it, shorter than that, leaves the turn whole.
 */
function quarterTurn(side: 1 | -1, seconds: number, keys: number): [number, Pose][] {
  const QUARTER = 90 * side
  // Each foot's ankle on the floor at the start and at the end, and the shares of the clip it
  // steps between.
  const feet = ([1, -1] as const).map((foot) => {
    const start: Vec3 = [foot * (HIP_OUT + ANKLE_OUT), 0.113, -0.033]
    return {
      foot,
      start,
      end: turnedLeft(start, QUARTER),
      steps: foot === side ? [0.16, 0.52] : [0.48, 0.84],
    }
  })
  const poses: [number, Pose][] = []
  for (let key = 0; key <= keys; key++) {
    const t = key / keys,
      turned = QUARTER * ease((t - 0.18) / 0.64)
    const stepping = feet.map(({ steps }) => clamp((t - steps[0]) / (steps[1] - steps[0]), 0, 1))
    // While a foot steps, the weight goes over the other one.
    const shift = feet.reduce(
      (sum, { foot }, k) => sum - foot * 0.03 * Math.sin(PI * stepping[k]),
      0,
    )
    const turns: Record<string, Turn> = {}
    for (const [k, { foot, start, end }] of feet.entries()) {
      const u = stepping[k],
        along = ease(u)
      const onFloor: Vec3 = [
        start[0] + (end[0] - start[0]) * along,
        start[1] + 0.07 * Math.sin(PI * u),
        start[2] + (end[2] - start[2]) * along,
      ]
      Object.assign(
        turns,
        sideLeg(
          foot,
          [foot * HIP_OUT + shift, HIPS[1] - 0.03 - 0.019, 0],
          turnedLeft(onFloor, -turned),
          0,
          QUARTER * along - turned,
        ),
      )
    }
    // The head looks round first, the chest follows it, both straight again as the turn ends.
    const look = Math.sin(PI * clamp((t - 0.1) / 0.75, 0, 1))
    poses.push([
      t * seconds,
      {
        root: [0, 0, 0],
        rootTurn: turned,
        hips: [shift, HIPS[1] - 0.03, 0],
        turns: {
          ...STAND.turns,
          Spine: [2, 6 * side * look, 0],
          Chest: [2, 6 * side * look, 0],
          Head: [0, 22 * side * look, 0],
          ...turns,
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
 * `HERO_RUN_SPEED`); `wave`, its right arm waved round and round; `greet`, a wave played once;
 * the two ways up from the floor, `getUpFaceUp` and `getUpFaceDown`, each starting lying as a
 * ragdoll comes to rest; the walk in seven more ways round (`walkBack`, `strafeLeft`,
 * `strafeRight`, `walkForwardLeft`, `walkForwardRight`, `walkBackLeft`, `walkBackRight`), the
 * `jog` (`HERO_JOG_SPEED`), and `turnLeft` and `turnRight`, quarter turns on the spot that turn
 * `Root`. Every gait but the jog lands its left foot as it starts and its right foot half a
 * period later; the jog starts on its right foot. The model's own file is the library's, served
 * beside: this one adds a root joint and its clips, in `clips.bin`.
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
    // A turn on the spot turns `Root` too: what root motion hands on as a turn of the body.
    const turning = keys.some(([, pose]) => pose.rootTurn !== undefined)
    const rootTurns = keys.flatMap(([, pose]) =>
      Array.from(about([0, 1, 0], pose.rootTurn ?? 0), (value) => Math.round(value * 1e6) / 1e6),
    )
    const tracks: [number, 'translation' | 'rotation', number[]][] = [
      [root, 'translation', keys.flatMap(([, pose]) => [...(pose.root ?? [0, 0, 0])])],
      ...(turning ? [[root, 'rotation', rootTurns] as [number, 'rotation', number[]]] : []),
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
  // The walk in the seven other ways round, at its pace, for a blend space of two parameters
  // (`animation.graph`): backwards, the toes landing first; to each side in quick short steps,
  // the feet set a little wider so that the legs never cross; on each slant between.
  const SLANT = Math.SQRT1_2
  const walkTo = (way: readonly [number, number], period: number, width: number, swing: number) =>
    gait({
      period,
      speed: HERO_WALK_SPEED,
      stance: 0.6,
      lift: 0.065,
      hips: 0.763,
      dip: 0.02,
      lean: way[1] < 0 ? 1 : 3,
      swing,
      elbow: 15,
      keys: 24,
      way,
      width,
    })
  clip('walkBack', walkTo([0, -1], 0.86, 0, 12))
  clip('strafeLeft', walkTo([1, 0], 0.6, 0.03, 0))
  clip('strafeRight', walkTo([-1, 0], 0.6, 0.03, 0))
  clip('walkForwardLeft', walkTo([SLANT, SLANT], 0.78, 0.02, 14))
  clip('walkForwardRight', walkTo([-SLANT, SLANT], 0.78, 0.02, 14))
  clip('walkBackLeft', walkTo([SLANT, -SLANT], 0.8, 0.02, 10))
  clip('walkBackRight', walkTo([-SLANT, -SLANT], 0.8, 0.02, 10))
  // A jog between the walk and the run, its loop cut on its right foot's landing, as a clip from
  // another source may be: blended with the walk by the same share of their lengths, the legs
  // would cross; by their sync markers (`Clip.markers`, a page's), they step together.
  clip(
    'jog',
    gait({
      period: 0.72,
      speed: HERO_JOG_SPEED,
      stance: 0.45,
      lift: 0.11,
      hips: 0.752,
      dip: 0.03,
      lean: 8,
      swing: 30,
      elbow: 60,
      keys: 24,
      from: 0.5,
    }),
  )
  // A quarter turn on the spot each way, carried by `Root`'s turn: what root motion hands on.
  clip('turnLeft', quarterTurn(1, 1.5, 30))
  clip('turnRight', quarterTurn(-1, 1.5, 30))
  gltf.bufferViews.push(...pack.views)
  gltf.accessors.push(...pack.accessors)
  gltf.buffers.push({ uri: 'clips.bin', byteLength: pack.byteLength() })
  gltf.asset = { ...gltf.asset, generator: 'Trillion3D example writer' }
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'clips.bin'), Buffer.concat(pack.chunks))
  await writeFile(resolve(directory, 'hero.gltf'), JSON.stringify(gltf))
}
