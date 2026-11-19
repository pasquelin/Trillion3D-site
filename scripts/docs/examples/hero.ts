import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { bufferPacker } from './gltf.ts'
import type { GltfDocument } from './gltf-types.ts'
import type { Vec3 } from './random.ts'
import {
  axisAngleQuaternion,
  conjugateQuaternion,
  multiplyQuaternion,
  normalizeQuaternion,
  rotateByQuaternion,
  slerpQuaternion,
} from '#engine/packages/math/src/quaternion/quaternion.ts'
import { DEG2RAD, PI, TAU } from '#engine/packages/math/src/constants.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { length2, length3 } from '#engine/packages/math/src/vector/vector.ts'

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
 * A pose: each bone's turn in degrees about its own axes, as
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
  // Every node a node holds, down to the tips.
  const below = (at: number): number[] =>
    (gltf.nodes[at].children ?? []).flatMap((child) => [child, ...below(child)])
  const keyed = new Map(KEYED.map((name) => [node(name), name]))
  return { node, parent, world, local, place, below, keyed }
}

type Rest = ReturnType<typeof restOf>

/**
 * The arms hang from the shoulders: Hero's rest is a T, its arms along ±X; a quarter turn about Z
 * lowers each arm, and everything it holds, to the side of the body.
 */
const HANG = { Left: about([0, 0, 1], -90), Right: about([0, 0, 1], 90) }

/** Each keyed bone's turn from its parent in `pose`, for Hero's own rest (`turns`), and its turn
 *  in the model as if every bone were unturned at rest, the arms hanging (`moved`): the frame its
 *  own turn in a pose is counted in. */
function solve(pose: Pose, rest: Rest) {
  const { node, parent, world, keyed: nameOf } = rest
  const moved = new Map<string, Float64Array>(),
    placed = new Map<string, Float64Array>()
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
  return { turns, moved }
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

/** A finger joint's height over the floor when its hand lies flat on it. */
const FINGERS = 0.015

/** How high each node of `rest` stands at least over the floor: its part's height resting on it
 *  (`CONTACTS`), a finger joint's (`FINGERS`), else the floor itself. */
function clearancesOf(gltf: GltfDocument, rest: Rest) {
  const fingers = new Set(['LeftHand', 'RightHand'].flatMap((hand) => rest.below(rest.node(hand))))
  return gltf.nodes.map((node, at) => CONTACTS[node.name ?? ''] ?? (fingers.has(at) ? FINGERS : 0))
}

/** How high each of Hero's nodes, by its index in `gltf`, must stand at least over the floor all
 *  along a way up (`clearancesOf`). */
export const floorClearances = (gltf: GltfDocument) => clearancesOf(gltf, restOf(gltf))

/** Hero in `pose`: where each node stands in the model, the floor at height 0, and each keyed
 *  bone's turn from an unturned rest (`solve`'s `moved`). */
function bodyOf(pose: Pose, rest: Rest) {
  const { turns, moved } = solve(pose, rest)
  const hips = rest.node('Hips')
  const places = new Map<number, { turn: Float64Array; at: Vec3 }>()
  const placed = (at: number): { turn: Float64Array; at: Vec3 } => {
    const known = places.get(at)
    if (known) return known
    const name = rest.keyed.get(at)
    const turn = name ? turns[name] : rest.local(at)
    const offset = at === hips ? pose.hips : rest.place(at)
    const up = rest.parent.get(at)
    let result
    if (up === undefined) result = { turn: Float64Array.from(turn), at: offset }
    else {
      const parent = placed(up)
      const shift = product(product(parent.turn, [...offset, 0]), inverse(parent.turn))
      result = {
        turn: product(parent.turn, turn),
        at: [parent.at[0] + shift[0], parent.at[1] + shift[1], parent.at[2] + shift[2]] as Vec3,
      }
    }
    places.set(at, result)
    return result
  }
  return { at: (node: number) => placed(node).at, moved }
}

type Body = ReturnType<typeof bodyOf>

/** `pose` with its hips raised or lowered until its lowest part rests on the floor. */
function grounded(pose: Pose, rest: Rest): Pose {
  const body = bodyOf(pose, rest)
  const lowest = Math.min(
    ...Object.entries(CONTACTS).map(([name, clear]) => body.at(rest.node(name))[1] - clear),
  )
  return { ...pose, hips: [pose.hips[0], pose.hips[1] - lowest, pose.hips[2]] }
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = (a: Vec3) => scale(a, 1 / (length3(a[0], a[1], a[2]) || 1))
/** `a` without its share along the unit `axis`. */
const across = (a: Vec3, axis: Vec3) => sub(a, scale(axis, dot(a, axis)))
/** `v` turned `angle` radians about the unit `axis`, right-handed. */
function spun(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const cos = Math.cos(angle)
  return add(
    add(scale(v, cos), scale(cross(axis, v), Math.sin(angle))),
    scale(axis, dot(axis, v) * (1 - cos)),
  )
}
/** The direction `axis` of a bone's own frame in the model, for its turn `turn`. */
function axisOf(turn: ArrayLike<number>, [x, y, z]: Vec3) {
  const axis = rotateByQuaternion(new Float64Array(3), turn, x, y, z)
  return unit([axis[0], axis[1], axis[2]])
}
/** An angle brought into (−π, π]. */
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** `bone`'s own turn in `body` once the bone, and all it holds, turns `angle` radians about the
 *  unit `axis` of the model through its joint. */
function turnedAbout(body: Body, rest: Rest, bone: string, axis: Vec3, angle: number) {
  const up = rest.keyed.get(rest.parent.get(rest.node(bone)) ?? -1)
  return product(
    inverse(up ? body.moved.get(up)! : IDENTITY),
    product(axisAngleQuaternion(new Float64Array(4), axis, angle), body.moved.get(bone)!),
  )
}

/** How far under its height a joint may stand and be on it, in metres: a key resting there
 *  computes its height to rounding. */
const ROUNDING = 1e-6

/**
 * The smallest turn in radians about the unit `axis`, up to `limit` either way (`way` 0) or
 * forward only (`way` 1), that sets each of `points`, counted from the pivot, at least its own
 * height of `floors` over the pivot: 0 if they already stand there; if no turn does it, the one
 * that raises the lowest of them most.
 */
function lift(points: Vec3[], floors: number[], axis: Vec3, way: 0 | 1, limit: number) {
  const lowest = (angle: number) =>
    Math.min(...points.map((point, k) => spun(point, axis, angle)[1] - floors[k]))
  let best = 0,
    highest = lowest(0)
  if (highest >= 0) return 0
  const STEP = PI / 360
  for (let turn = STEP; turn <= limit + 1e-9; turn += STEP)
    for (const angle of way ? [turn] : [turn, -turn]) {
      const low = lowest(angle)
      if (low >= 0) {
        // Between the last turn that fell short this way and this one.
        let short = angle - Math.sign(angle) * STEP,
          enough = angle
        for (let halving = 0; halving < 24; halving++) {
          const middle = (short + enough) / 2
          if (lowest(middle) >= 0) enough = middle
          else short = middle
        }
        return enough
      }
      if (low > highest) [best, highest] = [angle, low]
    }
  return best
}

/** Each of Hero's limbs: the bone at its root, the bone below its middle joint, the one below its
 *  end joint, the sign of the middle joint's bend about its own x (the elbow bends the forearm
 *  forward, the knee the shin back) and its side, 1 the left. */
const LIMBS = ([1, -1] as const).flatMap((side) => {
  const name = side > 0 ? 'Left' : 'Right'
  return [
    { upper: `${name}UpperArm`, lower: `${name}LowerArm`, end: `${name}Hand`, bends: -1, side },
    { upper: `${name}UpperLeg`, lower: `${name}LowerLeg`, end: `${name}Foot`, bends: 1, side },
  ]
})
type Limb = (typeof LIMBS)[number]

/** `pose` with `limb`'s end joint raised straight up to `height`, in the plane the limb bends in:
 *  the middle joint bent just enough for the limb's length to reach it from its root joint, and
 *  the limb turned at its root, about the same hinge, to set it there. */
function foldedTo(pose: Pose, body: Body, rest: Rest, limb: Limb, height: number): Pose {
  const [root, middle, end] = [limb.upper, limb.lower, limb.end].map((bone) =>
    body.at(rest.node(bone)),
  )
  // The middle joint's hinge: the root bone's own x, which the middle bone bends about.
  const hinge = axisOf(body.moved.get(limb.upper)!, [1, 0, 0])
  const level = 1 - hinge[1] * hinge[1]
  const up: Vec3 =
    level > 0.1 ? [(-hinge[1] * hinge[0]) / level, 1, (-hinge[1] * hinge[2]) / level] : [0, 1, 0]
  const target = add(end, scale(up, height - end[1]))
  // The middle joint's bend that brings the end as far from the root as the target is.
  const upper = sub(middle, root),
    lower = sub(end, middle)
  const flat = across(lower, hinge),
    side = cross(hinge, flat),
    reach = sub(target, root)
  const wanted =
    (dot(reach, reach) - dot(upper, upper) - dot(lower, lower)) / 2 -
    dot(upper, scale(hinge, dot(lower, hinge)))
  const p = dot(upper, flat),
    q = dot(upper, side),
    r = length2(p, q)
  if (r < 1e-9) return pose
  const phase = Math.atan2(q, p),
    spread = Math.acos(clamp(wanted / r, -1, 1))
  const bends = [wrapped(phase + spread), wrapped(phase - spread)].sort(
    (a, b) => Math.abs(a) - Math.abs(b),
  )
  const bend = bends.find((angle) => angle * limb.bends >= 0) ?? bends[0]
  const from = across(sub(add(middle, spun(lower, hinge, bend)), root), hinge),
    to = across(reach, hinge)
  const swing = Math.atan2(dot(hinge, cross(from, to)), dot(from, to))
  return {
    ...pose,
    turns: {
      ...pose.turns,
      [limb.lower]: turnedAbout(body, rest, limb.lower, hinge, bend),
      [limb.upper]: turnedAbout(body, rest, limb.upper, hinge, swing),
    },
  }
}

/** How close to its clearance the fold of a leg sets its lowest toe, in metres: the fold is
 *  worked out again from the toes' height once folded, until within it. */
const FOLD_CLOSE = 1e-4

/**
 * `pose` with `limb` folded (`foldedTo`) so that its end joint, the wrist or the ankle, stands no
 * lower than where its part rests on the floor (`CONTACTS`), and a leg's toes no lower than
 * theirs: a body whose shoulder stands lower than its arm is long bends its elbow, its hand on
 * the floor under where the straight arm would have gone through it; a leg tucks its knee in the
 * same way, its heel lifted until its toes stand on the floor, flexed under it. The toes are not
 * turned up at the ankle instead: a foot pointing down while its leg swings under the body has
 * the least turn that lifts its toes go one way, then the other once its toes pass under the
 * ankle (getUpFaceDown at 2.15 s, 88° one way then 58° the other), and the engine's arc between
 * two such keys sends them back through the floor.
 */
function folded(pose: Pose, rest: Rest, clearances: readonly number[], limb: Limb): Pose {
  const end = rest.node(limb.end)
  const tips = limb.bends > 0 ? rest.below(end) : []
  const short = (body: Body) =>
    Math.max(
      CONTACTS[limb.end] - body.at(end)[1],
      ...tips.map((at) => clearances[at] - body.at(at)[1]),
    )
  const body = bodyOf(pose, rest)
  let missing = short(body)
  if (missing <= ROUNDING) return pose
  let height = body.at(end)[1] + missing,
    held = pose
  for (let fold = 0; fold < 8 && missing > FOLD_CLOSE; fold++) {
    held = foldedTo(pose, body, rest, limb, height)
    missing = short(bodyOf(held, rest))
    height += Math.max(0, missing)
  }
  return held
}

/** `pose` with `bone` turned about the axis `axisIn` gives in `body`, through its joint, by the
 *  smallest turn (`lift`) that sets every joint of `held` no lower than its clearance. */
function raised(
  pose: Pose,
  rest: Rest,
  clearances: readonly number[],
  bone: string,
  held: readonly number[],
  axisIn: (body: Body) => Vec3,
  way: 0 | 1,
  limit: number,
): Pose {
  const body = bodyOf(pose, rest)
  const pivot = body.at(rest.node(bone))
  if (held.every((at) => body.at(at)[1] >= clearances[at] - ROUNDING)) return pose
  const axis = axisIn(body)
  const angle = lift(
    held.map((at) => sub(body.at(at), pivot)),
    held.map((at) => clearances[at] - pivot[1]),
    axis,
    way,
    limit,
  )
  if (!angle) return pose
  return { ...pose, turns: { ...pose.turns, [bone]: turnedAbout(body, rest, bone, axis, angle) } }
}

/**
 * `pose` held off the floor by its limbs, as a body getting up bears on them: each limb folded
 * until its wrist, or its ankle and toes, stand where they rest on the floor (`folded`); its
 * elbow or its knee, if it would still go under, swung out round the line from its root joint to
 * its end, which keeps the end where it is; then the hand turned at the wrist towards its palm
 * lying flat on the floor until every finger and the thumb stand on it. Each by the least the
 * floor asks: a limb clear of it keeps its pose.
 */
function propped(pose: Pose, rest: Rest, clearances: readonly number[]): Pose {
  let held = pose
  for (const limb of LIMBS) {
    held = folded(held, rest, clearances, limb)
    held = raised(
      held,
      rest,
      clearances,
      limb.upper,
      [rest.node(limb.lower)],
      (body) => unit(sub(body.at(rest.node(limb.end)), body.at(rest.node(limb.upper)))),
      0,
      PI,
    )
    if (limb.bends > 0) continue
    // The hand turned the shortest way from where its palm faces to straight down: a hand lying
    // on its edge rolls onto its palm, the thumb or the little finger lifted with it; a hand
    // hanging from the wrist bends back. Its palm faces out of the fingers across the thumb's
    // side, by the hand's side.
    const name = limb.side > 0 ? 'Left' : 'Right'
    held = raised(
      held,
      rest,
      clearances,
      limb.end,
      rest.below(rest.node(limb.end)),
      (body) => {
        const at = (bone: string) => body.at(rest.node(name + bone))
        const fingers = unit(sub(at('Middle1'), at('Hand'))),
          thumbward = unit(across(sub(at('Index1'), at('Ring1')), fingers))
        const palm = scale(cross(fingers, thumbward), limb.side),
          towardsDown = cross(palm, [0, -1, 0])
        // A palm already facing straight up bends back at the wrist.
        return length3(...towardsDown) > 1e-3 ? unit(towardsDown) : scale(thumbward, limb.side)
      },
      1,
      PI,
    )
  }
  return held
}

/** How many keys a second a way up is played at, at least: each one held off the floor
 *  (`propped`), more between where the engine's arcs would dip (`SPLIT_DIP`). */
const KEY_RATE = 30

/** How far under its clearance a joint may go halfway between two keys as the engine plays them,
 *  in metres, before a key is put between them; and how many times a span may be halved. Close
 *  to where a straight arm comes off the floor its elbow unbends fast: getUpFaceUp's left elbow
 *  unbent 34° in the last sixtieth of a second before 0.5 s, its fingertip 9 mm under at the
 *  half. */
const SPLIT_DIP = 0.001,
  SPLITS = 4

/** A bone's turn in `pose`, as a quaternion. */
const turnIn = (pose: Pose, bone: string) => {
  const turn = pose.turns[bone]
  return turn instanceof Float64Array ? turn : euler(turn ?? [0, 0, 0])
}

/** The pose `share` of the way from `a` to `b`, as the engine plays two keys: the hips along a
 *  line, each turn along the shorter arc — the same arc as its turn from its parent's, which
 *  differs from it by the rest's turns alone. */
function between(a: Pose, b: Pose, share: number): Pose {
  return {
    hips: add(a.hips, scale(sub(b.hips, a.hips), share)),
    turns: Object.fromEntries(
      KEYED.map((bone) => {
        // The slerp writes its turn into the buffer and returns whether the arc was a line.
        const turn = new Float64Array(4)
        slerpQuaternion(turn, turnIn(a, bone), 0, turnIn(b, bone), 0, share)
        return [bone, normalizeQuaternion(turn)]
      }),
    ),
  }
}

/**
 * A way up from the floor, its `keys` on the spot, played at `KEY_RATE` keys a second as the
 * engine would play them, each held off the floor by its limbs (`propped`): between two keys
 * the joints swing on arcs while the hips go along a line, and a straight arm or leg would go
 * through the floor that both keys rest on. Where the engine's arc between two held keys still
 * dips under a joint's clearance, a held key is put halfway, again within each half (`SPLITS`).
 */
function proppedUp(keys: readonly [number, Pose][], rest: Rest, clearances: readonly number[]) {
  const last = keys.length - 1,
    end = keys[last][0],
    count = Math.round(end * KEY_RATE)
  const held = (time: number): [number, Pose] => {
    let at = 0
    while (at < last - 1 && keys[at + 1][0] <= time) at++
    const [from, a] = keys[at],
      [to, b] = keys[at + 1]
    const share = clamp((time - from) / (to - from), 0, 1)
    return [time, propped(between(a, b, share), rest, clearances)]
  }
  const hips = rest.node('Hips'),
    joints = [hips, ...rest.below(hips)]
  const dips = (pose: Pose) => {
    const body = bodyOf(pose, rest)
    return joints.some((at) => body.at(at)[1] < clearances[at] - SPLIT_DIP)
  }
  const played: [number, Pose][] = [held(0)]
  const fill = (from: [number, Pose], to: [number, Pose], splits: number) => {
    if (splits < SPLITS && dips(between(from[1], to[1], 0.5))) {
      const middle = held((from[0] + to[0]) / 2)
      fill(from, middle, splits + 1)
      fill(middle, to, splits + 1)
    } else played.push(to)
  }
  for (let key = 1; key <= count; key++)
    fill(played.at(-1)!, held(key === count ? end : key / KEY_RATE), 0)
  return played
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

/** Up from the back, at Hero's height. */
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
 * ragdoll comes to rest and keyed at least `KEY_RATE` times a second, its limbs bearing on the
 * floor and never through it (`propped`); the walk in seven more ways round (`walkBack`,
 * `strafeLeft`, `strafeRight`, `walkForwardLeft`, `walkForwardRight`, `walkBackLeft`,
 * `walkBackRight`), the `jog` (`HERO_JOG_SPEED`), and `turnLeft` and `turnRight`, quarter turns
 * on the spot that turn `Root`. Every gait but the jog lands its left foot as it starts and its
 * right foot half a period later; the jog starts on its right foot. The model's own file is the
 * library's, served beside: this one adds a root joint and its clips, in `clips.bin`.
 */
export async function writeHero(models: string, directory: string) {
  const gltf: GltfDocument = JSON.parse(await readFile(resolve(models, 'hero/hero.gltf'), 'utf8'))
  const binary = await readFile(resolve(models, 'hero/hero.bin'))
  const pack = bufferPacker(1, gltf.bufferViews.length, gltf.accessors.length)
  const { root, clips } = heroClips(gltf)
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
  for (const { name, times, tracks } of clips) {
    const input = pack.accessor(times, 1, 'key')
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
  gltf.bufferViews.push(...pack.views)
  gltf.accessors.push(...pack.accessors)
  gltf.buffers.push({ uri: 'clips.bin', byteLength: pack.byteLength() })
  gltf.asset = { ...gltf.asset, generator: 'Trillion3D example writer' }
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'clips.bin'), Buffer.concat(pack.chunks))
  await writeFile(resolve(directory, 'hero.gltf'), JSON.stringify(gltf))
}

/** A clip of Hero's: its name, its keys' times, and its tracks, each the node it moves, what of
 *  it, and its values key by key, as glTF holds them. */
type HeroClip = {
  name: string
  times: number[]
  tracks: [number, 'translation' | 'rotation', number[]][]
}

/**
 * Hero's skeleton in `gltf`, the library's model, given its root joint (`Root`, added under the
 * model and holding the hips: `root`, its index), and every clip of Hero's (`writeHero`) worked
 * out on it, in memory.
 */
export function heroClips(gltf: GltfDocument): { root: number; clips: HeroClip[] } {
  const rest = restOf(gltf)
  const clearances = clearancesOf(gltf, rest)
  // Root: a joint on the floor holding the hips, the one a gait's root motion carries.
  const hips = rest.node('Hips')
  const holder = gltf.nodes.findIndex((node) => node.children?.includes(hips))
  const root = gltf.nodes.push({ name: 'Root', children: [hips] }) - 1
  gltf.nodes[holder].children = gltf.nodes[holder].children!.map((child) =>
    child === hips ? root : child,
  )
  const clips: HeroClip[] = []
  const clip = (name: string, keys: readonly [number, Pose][]) => {
    const times = keys.map(([time]) => time)
    const solved = keys.map(([, pose]) => solve(pose, rest).turns)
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
    clips.push({ name, times, tracks })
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
  // Each key of the ways up rests its lowest part on the floor, whatever Hero's proportions, and
  // between the keys the limbs bear on it as they fold, never through it (`proppedUp`).
  const onFloor = (keys: [number, Pose][]) =>
    proppedUp(
      keys.map(([time, pose]): [number, Pose] => [time, grounded(pose, rest)]),
      rest,
      clearances,
    )
  clip('getUpFaceUp', onFloor(GET_UP_FACE_UP))
  clip('getUpFaceDown', onFloor(GET_UP_FACE_DOWN))
  // The walk in the seven other ways round, at its pace, for a blend grid of two parameters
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
  return { root, clips }
}
