import type { Families, Look, Shape, Vec3 } from './engineTypes.ts'
import { HALF_PI } from '#engine/packages/math/src/constants.ts'

type Node = ReturnType<Families<'object'>['object']['group']>

/** The joint the robot's gaits carry forward, at its feet: its mixer's `rootBone`. */
const ROBOT_ROOT_BONE = 'root'

/**
 * A robot and its clips: `idle`, `walk` and `run`, which carry it forward at their feet (`rootBone`,
 * a joint under `robot`: 1.4 m/s walking, 4 m/s running), `wave`, an arm waving
 * round and round, and `greet`, a wave played once, its arm raised then lowered. The robot is a
 * tree of named groups, each joint a group the clips turn; `paint` is its body's material. The
 * caller adds `robot` to its scene and plays the clips on its own mixer; `walkRound` places it on a
 * circle, facing along it, for a caller that moves it by hand rather than by its clips' root motion.
 */
export function walkingRobot({
  geometry,
  material,
  object,
  animation,
}: Families<'geometry' | 'material' | 'object' | 'animation'>) {
  const paint = material.meshStandard({ color: '#f2b134', metalness: 0.3, roughness: 0.35 })
  const steel = material.meshStandard({ color: '#3b4250', metalness: 0.9, roughness: 0.3 })
  const eyes = material.meshStandard({
    color: '#000000',
    emissive: '#6ff7ff',
    emissiveIntensity: 8,
  })
  function joint(name: string, at: Vec3, parent: Node) {
    const group = object.group()
    group.name = name
    group.position.set(...at)
    parent.add(group)
    return group
  }
  function part(name: string, shape: Shape, matter: Look, at: Vec3, parent: Node) {
    const group = joint(name, at, parent)
    group.add(object.mesh(shape, matter))
    return group
  }
  function limb(name: string, at: Vec3, parent: Node, length: number) {
    const group = joint(name, at, parent)
    const bone = object.mesh(geometry.capsule(0.13, length, 8, 24), steel)
    bone.position.y = -length / 2 - 0.1
    const hand = object.mesh(geometry.sphere(0.17, 24, 16), paint)
    hand.position.y = -length - 0.2
    group.add(bone, hand)
    return group
  }
  const robot = object.group()
  // The root joint, at the feet: the walk and the run carry it forward, a step at a time.
  const root = joint(ROBOT_ROOT_BONE, [0, 0, 0], robot)
  const hips = part('hips', geometry.box(0.9, 1.1, 0.55), paint, [0, 1.55, 0], root)
  const head = part('head', geometry.box(0.7, 0.55, 0.6), paint, [0, 0.9, 0], hips)
  for (const side of [-1, 1]) {
    const eye = object.mesh(geometry.sphere(0.07, 16, 12), eyes)
    eye.position.set(side * 0.16, 0.05, 0.3)
    head.add(eye)
  }
  limb('armL', [-0.6, 0.45, 0], hips, 0.8)
  limb('armR', [0.6, 0.45, 0], hips, 0.8)
  limb('legL', [-0.25, -0.55, 0], hips, 0.7)
  limb('legR', [0.25, -0.55, 0], hips, 0.7)

  // The clips, each a list of keyed tracks: `node.property.axis`, times, values. A gait swings
  // the legs and arms in opposition, bobs the hips twice a cycle and carries the root forward.
  const swing = animation.numberTrack
  const gait = (
    name: string,
    cycle: number,
    reach: number,
    legs: number,
    arms: number,
    bob: number,
    lean: number,
  ) =>
    animation.clip(name, cycle, [
      swing('legL.rotation.x', [0, cycle / 2, cycle], [legs, -legs, legs]),
      swing('legR.rotation.x', [0, cycle / 2, cycle], [-legs, legs, -legs]),
      swing('armL.rotation.x', [0, cycle / 2, cycle], [-arms, arms, -arms]),
      swing('armR.rotation.x', [0, cycle / 2, cycle], [arms, -arms, arms]),
      swing(
        'hips.position.y',
        [0, cycle / 4, cycle / 2, (3 * cycle) / 4, cycle],
        [1.55, 1.55 + bob, 1.55, 1.55 + bob, 1.55],
      ),
      swing('hips.rotation.x', [0, cycle], [lean, lean]),
      animation.vectorTrack(`${ROBOT_ROOT_BONE}.position`, [0, cycle], [0, 0, 0, 0, 0, reach]),
    ])
  // Standing: the limbs at rest, a slow breath and a look round.
  const still = (name: string) => swing(name, [0, 3], [0, 0])
  const idle = animation.clip('idle', 3, [
    ...['legL', 'legR', 'armL', 'armR', 'hips'].map((name) => still(`${name}.rotation.x`)),
    swing('hips.position.y', [0, 1.5, 3], [1.55, 1.565, 1.55]),
    swing('armL.rotation.z', [0, 1.5, 3], [-0.06, -0.1, -0.06]),
    swing('armR.rotation.z', [0, 1.5, 3], [0.06, 0.1, 0.06]),
    swing('head.rotation.y', [0, 0.8, 1.6, 2.4, 3], [0, 0.25, 0.25, -0.15, 0]),
  ])
  const walk = gait('walk', 1, 1.4, 0.6, 0.5, 0.08, 0.05)
  const run = gait('run', 0.6, 2.4, 0.95, 0.9, 0.16, 0.22)
  const waving = (times: number[], arm: number[], head: number[]) => [
    swing('armR.rotation.z', times, arm),
    swing('head.rotation.z', times, head),
  ]
  const wave = animation.clip(
    'wave',
    0.8,
    waving([0, 0.4, 0.8], [2.3, 2.8, 2.3], [-0.15, 0.1, -0.15]),
  )
  const greet = animation.clip(
    'greet',
    2.4,
    waving(
      [0, 0.4, 0.7, 1, 1.3, 1.6, 1.9, 2.4],
      [0, 2.5, 2.9, 2.3, 2.9, 2.3, 2.6, 0],
      [0, -0.12, 0.1, -0.12, 0.1, -0.12, 0, 0],
    ),
  )
  // Round a circle of `radius` about its parent's origin, facing along it, `heading` radians on.
  const walkRound = (heading: number, radius: number) => {
    robot.position.set(Math.sin(heading) * radius, 0, Math.cos(heading) * radius)
    // All three angles at once: the engine may hand back an equivalent (π, y, π) form past ±90°.
    robot.rotation.set(0, heading + HALF_PI, 0)
  }
  return {
    robot,
    paint,
    clips: { idle, walk, run, wave, greet },
    rootBone: ROBOT_ROOT_BONE,
    walkRound,
  }
}
