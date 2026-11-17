/**
 * The three cameras the player drives with, `C` or the gamepad's Y going from one to the next, all
 * on the one avatar the player holds (`world.controls.possess`, Unreal's avatar and its arm camera):
 * the car, its keys and its arm. A camera is the arm's settings, written while the avatar is in hand
 * — never another avatar nor another kind of controls, whose change would let the mouse go and pause
 * the game:
 * - chase: the arm behind and above the car, lagging in place and in turn, its probe stopping it
 *   short of a wall; it hangs from a boom the page turns ahead of the car's turn and toward its
 *   slide, so the road the car is turning into comes into view, and it draws back and widens with
 *   speed;
 * - hood: an arm of no length on the bonnet;
 * - cinema: an arm of no length on a mount the page sets on a pavement ahead of the car
 *   (`roadside.ts`) and turns toward it, the world drawing through one of two film cameras on long
 *   lenses, cut from one to the next as the car passes — each a camera of its own, so the engine
 *   knows a cut —, zooming as the car comes and pulling its focus onto it, letterboxed.
 */
import { clamp, decayFactor, lerp, saturate } from '#engine/packages/math/src/scalar/reals.ts'
import { length2, length3 } from '#engine/packages/math/src/vector/vector.ts'
import type { Engine, Families, Vec3 } from '../kit/engineTypes.ts'
import type { PlayerCar } from './car.ts'
import type { CityPlan, Point3 } from './cityPlan.ts'
import { filmLens } from './film.ts'
import type { CityLook } from './look.ts'
import { nextSpot, roadsideFocal, roadsideSpots, shotDone, type Spot } from './roadside.ts'
import { CHASE, chaseView } from './shots.ts'

/** The cameras, in the order `C` goes through them. */
export const CAMERA_MODES = ['chase', 'hood', 'cinema'] as const
export type CameraMode = (typeof CAMERA_MODES)[number]
/** The camera after `mode`. */
const nextMode = (mode: CameraMode) =>
  CAMERA_MODES[(CAMERA_MODES.indexOf(mode) + 1) % CAMERA_MODES.length]

/** The hood camera's place on the kit's car, in its body's frame: over the bonnet, before the
 *  windscreen; and its field of view, degrees. */
const HOOD: Vec3 = [0, 0.62, -0.95],
  HOOD_FOV = 74
/** The chase camera at speed: its field of view, degrees, the speed it reaches it at, m/s, and
 *  the metres its arm grows by. */
const FAST_FOV = 78,
  FAST = 50,
  LONGER = 2.2
/** How far the chase camera looks into a turn: seconds of the car's turn rate, and the most,
 *  radians; and the share of a slide it looks along. */
const LEAD = 0.35,
  MOST_LEAD = 0.4,
  SLIDE = 0.5

type CameraEngine = Families<'camera' | 'object'>
type CameraWorld = Pick<Engine.World, 'scene' | 'camera' | 'controls' | 'beforeFrame'>

/** `angle` within half a turn of 0. */
const turnOf = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** How the car moves, read from where its body was drawn frame after frame: its place, the way
 *  it faces (`angle`, about +y, its body facing −z) and its unit heading, its velocity, speed and
 *  turn rate. */
function carMotion(body: PlayerCar['body']) {
  const motion = {
    position: [0, 0, 0] as [number, number, number],
    angle: 0,
    heading: [0, -1] as [number, number],
    velocity: [0, 0, 0],
    speed: 0,
    turning: 0,
  }
  const step = (delta: number) => {
    const { x, y, z, w } = body.quaternion,
      [fx, fz] = [-2 * (x * z + w * y), -(1 - 2 * (x * x + y * y))],
      angle = Math.atan2(-fx, -fz),
      [px, py, pz] = [body.position.x, body.position.y, body.position.z]
    if (delta > 0) {
      motion.velocity = [
        (px - motion.position[0]) / delta,
        (py - motion.position[1]) / delta,
        (pz - motion.position[2]) / delta,
      ]
      motion.speed = length2(motion.velocity[0], motion.velocity[2])
      const rate = turnOf(angle - motion.angle) / delta
      motion.turning = lerp(motion.turning, rate, 1 - decayFactor(6, delta))
    }
    motion.position = [px, py, pz]
    motion.angle = angle
    const flat = length2(fx, fz) || 1
    motion.heading = [fx / flat, fz / flat]
  }
  return { motion, step }
}
/** How the car moves, as `carMotion` reads it. */
export type CarMotion = ReturnType<typeof carMotion>['motion']

/** The yaw the chase camera's boom takes: the car's, led into its turn and toward its slide. */
function boomYaw({ angle, turning, velocity, speed, heading }: CarMotion) {
  const lead = clamp(turning * LEAD, -MOST_LEAD, MOST_LEAD)
  const forward = velocity[0] * heading[0] + velocity[2] * heading[1]
  const slide =
    speed > 3 && forward > 0 ? turnOf(Math.atan2(-velocity[0], -velocity[2]) - angle) : 0
  return angle + lead + SLIDE * clamp(slide, -0.6, 0.6)
}

/** The roadside cameras: a mount the arm hangs from, moved to each spot and turned toward the car,
 *  and two film cameras taking turns at it, wide open at f/2.8, letterboxed. */
async function roadsideCameras(
  world: CameraWorld,
  engine: CameraEngine,
  plan: CityPlan,
  pass: Engine.DepthOfField,
) {
  const spots = roadsideSpots(plan),
    mount = engine.object.group(),
    lens = () => filmLens(world, engine, pass, { focal: 85, aperture: 2.8 }),
    lenses = [await lens(), await lens()]
  mount.rotation.order = 'YXZ'
  world.scene.add(mount)
  let shooting = 0,
    spot: Spot | null = null,
    held = 0,
    focal = 85
  const cut = ({ position, heading }: CarMotion) => {
    const next = nextSpot(spots, position, heading, spot)
    if (!next) return
    lenses[shooting].focusMethod = 'doNotOverride'
    shooting = 1 - shooting
    ;[spot, held] = [next, 0]
    mount.position.set(...next.at)
    focal = roadsideFocal(length2(next.at[0] - position[0], next.at[2] - position[2]))
    lenses[shooting].focusMethod = 'manual'
    world.camera = lenses[shooting]
  }
  return {
    mount,
    update(delta: number, motion: CarMotion) {
      held += delta
      if (!spot || shotDone(spot, motion.position, motion.heading, held)) cut(motion)
      if (!spot) return
      // The operator's aim: the car, a little ahead of where it is; the arm turns as the mount.
      const { position: p, velocity: v } = motion,
        [dx, dy, dz] = [
          p[0] + 0.15 * v[0] - spot.at[0],
          p[1] + 0.7 - spot.at[1],
          p[2] + 0.15 * v[2] - spot.at[2],
        ],
        distance = length3(dx, dy, dz)
      mount.rotation.set(Math.atan2(dy, length2(dx, dz)), Math.atan2(-dx, -dz), 0)
      focal = lerp(focal, roadsideFocal(distance), 1 - decayFactor(2.5, delta))
      lenses[shooting].focalLength = focal
      lenses[shooting].focusDistance = distance
    },
    stop() {
      for (const each of lenses) each.focusMethod = 'doNotOverride'
      spot = null
    },
  }
}

/** Each camera's arm, every field a camera changes written, so none is left from the one before:
 *  the chase arm hung from the boom the page turns, the hood's of no length on the bonnet, the
 *  cinema's of no length on the roadside mount. */
function armsOf(
  { object }: CameraEngine,
  world: CameraWorld,
  car: PlayerCar,
  mount: Engine.Object3D,
) {
  const boom = object.group(),
    hood = object.group()
  world.scene.add(boom)
  hood.position.set(...HOOD)
  car.body.add(hood)
  const still = {
    armLength: 0,
    armPitch: null,
    armTargetOffset: [0, 0, 0] as const,
    armInheritRoll: true,
    armLag: false,
    armCollision: false,
  }
  const arms = {
    chase: {
      armLength: CHASE.length,
      armPitch: CHASE.pitch,
      armTargetOffset: [0, CHASE.height, 0] as const,
      armParent: boom,
      armInheritRoll: false,
      armLag: true,
      armLagSpeed: 9,
      armRotationLag: true,
      armRotationLagSpeed: 5,
      armCollision: true,
      armProbeRadius: 0.3,
    },
    hood: { ...still, armParent: hood, armRotationLag: true, armRotationLagSpeed: 20 },
    cinema: { ...still, armParent: mount, armRotationLag: false },
  }
  return { boom, arms }
}

/** Follows the car each frame: its motion read, the boom led into its turn, the roadside camera
 *  moved while it shoots, the chase camera drawn back and widened with speed while it is in use. */
function followCar(
  world: CameraWorld,
  own: Engine.Camera,
  car: PlayerCar,
  boom: Engine.Object3D,
  roadside: Awaited<ReturnType<typeof roadsideCameras>>,
  mode: () => CameraMode | null,
) {
  const { motion, step } = carMotion(car.body)
  world.beforeFrame(({ delta }) => {
    step(delta)
    boom.position.set(...motion.position)
    boom.rotation.set(0, boomYaw(motion), 0)
    if (mode() === 'cinema') roadside.update(delta, motion)
    if (mode() !== 'chase') return
    const fast = saturate(motion.speed / FAST),
      length = CHASE.length + LONGER * fast
    own.fov = lerp(CHASE.fov, FAST_FOV, fast)
    if (Math.abs(world.controls.armLength - length) > 0.05) world.controls.armLength = length
  })
  return motion
}

/**
 * The driving cameras over `car`, none until `enter` takes one; `own` is the world's own camera,
 * which a film playing meanwhile has lent its place to.
 * @returns The camera in use and the car's motion; how to take one, which comes next, and how to
 *   stand the world's camera behind the car.
 */
export async function driveCameras(
  world: CameraWorld,
  own: Engine.Camera,
  engine: CameraEngine,
  plan: CityPlan,
  car: PlayerCar,
  look: CityLook,
) {
  const roadside = await roadsideCameras(world, engine, plan, look.depthOfField),
    { boom, arms } = armsOf(engine, world, car, roadside.mount),
    avatar = { body: car.body, vehicle: car.vehicle, arm: arms.chase }
  let mode: CameraMode | null = null
  const motion = followCar(world, own, car, boom, roadside, () => mode)
  const enter = (next: CameraMode) => {
    mode = next
    // Taken once; taken again, nothing changes: the mouse stays held.
    world.controls.possess(avatar)
    Object.assign(world.controls, arms[next])
    // The roadside cameras cut in at the next frame; out of them, the pass off, the world's own
    // camera back.
    if (next === 'cinema') return
    roadside.stop()
    look.depthOfField.focusDistance = 0
    world.camera = own
    if (next === 'hood') own.fov = HOOD_FOV
  }
  return {
    get mode() {
      return mode
    },
    motion,
    enter,
    next: () => (mode ? nextMode(mode) : null),
    /** The world's own camera on the chase camera's frame behind the car where it stands now, or
     *  at `position` facing `angle`. */
    behind(position: Point3 = motion.position, angle = motion.angle) {
      const { eye, target } = chaseView(position, angle)
      own.set({ position: eye, target, fov: CHASE.fov })
    },
  }
}
