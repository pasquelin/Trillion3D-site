/**
 * The shots the films are cut from, as plain numbers: where each camera stands, what it frames and
 * through which lens, at the start and the end of its shot, and the keys a sequence's tracks are
 * written from (`film.ts`). The menu's flight over the city and the opening film are both laid
 * over the plan's views (`CityPlan.views`); the film ends on the player's car, its last frame the
 * chase camera's own, so the game takes over without a cut. Nothing of the engine: a test reads
 * them as the page does.
 *
 * Angles as a camera turned yaw first, then pitch (Euler order `YXZ`): a yaw of 0 looks along −z,
 * a positive pitch up.
 */
import { DEG2RAD, RAD2DEG, TAU } from '#engine/packages/math/src/constants.ts'
import { lerp } from '#engine/packages/math/src/scalar/reals.ts'
import { directionYawPitch } from '#engine/packages/math/src/vector/spherical.ts'
import { length2, length3 } from '#engine/packages/math/src/vector/vector.ts'
import { ease } from '../kit/opening.ts'
import type { CityPlan, Point3, View } from './cityPlan.ts'

/** The film's shape: a scope picture, black bars round it. */
export const LETTERBOX = 2.39

/** A camera's place, aim and lens at one moment of a shot. */
export interface Frame {
  eye: Point3
  target: Point3
  /** Focal length, millimetres. */
  focal: number
  /** Aperture, an f-stop. */
  aperture: number
  /** Where the lens focuses, metres; left out, on the target. */
  focus?: number
  /** The picture's shape (`cropAspectRatio`); left out, the letterbox. */
  crop?: number
}

/** One shot: its seconds on the film, its first and last frames, eased between them. */
export interface Shot {
  start: number
  end: number
  from: Frame
  to: Frame
  /** The eye swung round `centre` by `sweep` radians (counter-clockwise seen from above) rather
   *  than carried straight, its distance and height moving from the first frame's to the last's. */
  orbit?: { centre: Point3; sweep: number }
  /** How far into the shot, 0 to 1, the picture starts changing shape: the bars open at its end. */
  reveal?: number
}

/** A shot's frame at one time, as the tracks key it: angles in degrees. */
export interface ShotKey {
  time: number
  eye: [number, number, number]
  yaw: number
  pitch: number
  focal: number
  aperture: number
  focus: number
  crop: number
}

/** The yaw and pitch, radians, of a key's aim, written by `keyAt`. */
const aim = new Float64Array(2)

/** `angle` moved by whole turns to within half a turn of `near`. */
const unwrapNear = (angle: number, near: number) => angle - TAU * Math.round((angle - near) / TAU)

/** The point `u` of the way from `a` to `b`. */
const between = (a: Point3, b: Point3, u: number): [number, number, number] => [
  lerp(a[0], b[0], u),
  lerp(a[1], b[1], u),
  lerp(a[2], b[2], u),
]

/** The eye `u` of the way along `shot`: carried straight, or swung round its orbit's centre. */
function eyeAt({ from, to, orbit }: Shot, u: number): [number, number, number] {
  if (!orbit) return between(from.eye, to.eye, u)
  const [cx, , cz] = orbit.centre,
    start = Math.atan2(from.eye[0] - cx, from.eye[2] - cz),
    radius = lerp(
      length2(from.eye[0] - cx, from.eye[2] - cz),
      length2(to.eye[0] - cx, to.eye[2] - cz),
      u,
    ),
    angle = start + orbit.sweep * u
  return [
    cx + radius * Math.sin(angle),
    lerp(from.eye[1], to.eye[1], u),
    cz + radius * Math.cos(angle),
  ]
}

/** `shot`'s key at `time`, its yaw within half a turn of `near` (the key before). */
function keyAt(shot: Shot, time: number, near: number): ShotKey {
  const { from, to, start, end, reveal = 0 } = shot,
    u = ease.smooth((time - start) / (end - start))
  const eye = eyeAt(shot, u),
    target = between(from.target, to.target, u),
    [yaw, pitch] = directionYawPitch(
      aim,
      target[0] - eye[0],
      target[1] - eye[1],
      target[2] - eye[2],
    )
  const focus =
    from.focus !== undefined && to.focus !== undefined
      ? lerp(from.focus, to.focus, u)
      : length3(target[0] - eye[0], target[1] - eye[1], target[2] - eye[2])
  return {
    time,
    eye,
    yaw: unwrapNear(yaw, near) * RAD2DEG,
    pitch: pitch * RAD2DEG,
    focal: lerp(from.focal, to.focal, u),
    aperture: lerp(from.aperture, to.aperture, u),
    focus,
    crop: lerp(
      from.crop ?? LETTERBOX,
      to.crop ?? LETTERBOX,
      ease.smooth(((time - start) / (end - start) - reveal) / (1 - reveal)),
    ),
  }
}

/** The keys of `shot` every `step` seconds from its start to its end, both included, each yaw
 *  within half a turn of the one before: the tracks never spin the long way round. */
export function shotKeys(shot: Shot, step = 0.25): ShotKey[] {
  const count = Math.max(1, Math.round((shot.end - shot.start) / step)),
    keys: ShotKey[] = []
  for (let k = 0; k <= count; k++) {
    const time = k === count ? shot.end : shot.start + k * step
    keys.push(keyAt(shot, time, (keys.at(-1)?.yaw ?? 0) * DEG2RAD))
  }
  return keys
}

/** The chase camera's arm (`cameras.ts`): its length, its pitch (radians, down below 0), how high
 *  over the car's origin it hangs, and the field of view it starts at, degrees. */
export const CHASE = { length: 6.4, pitch: -0.19, height: 1.3, fov: 60 }

/** Where the chase camera stands behind a car at `position` turned `angle` about +y (its body
 *  facing −z), and a point straight ahead along its look. */
export function chaseView(position: Point3, angle: number) {
  const { length, pitch, height } = CHASE,
    origin = [position[0], position[1] + height, position[2]]
  const ahead = [
    -Math.sin(angle) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(angle) * Math.cos(pitch),
  ]
  const along = (k: number, by: number) => origin[k] + ahead[k] * by
  return {
    eye: [along(0, -length), along(1, -length), along(2, -length)] as const,
    target: [along(0, 20), along(1, 20), along(2, 20)] as const,
  }
}

/** The focal length, millimetres, a letterboxed film of `crop` shows a vertical field of view of
 *  `fov` degrees through, on the cine camera's default film (23.76 × 13.365 mm). */
export function focalFor(fov: number, crop: number) {
  const width = 23.76,
    height = 13.365,
    seen = crop > width / height ? height * (width / height / crop) : height
  return seen / (2 * Math.tan(fov * DEG2RAD * 0.5))
}

/** A view's distance, its way in, its way across (to the right), and its eye moved by
 *  `[ahead, right, up]` shares of its distance. */
function along({ eye, target }: View) {
  const d = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]],
    distance = length3(d[0], d[1], d[2]),
    flat = length2(d[0], d[2]) || 1
  const moved = (ahead: number, right: number, up: number): Point3 => [
    eye[0] + distance * (ahead * (d[0] / distance) - right * (d[2] / flat)),
    eye[1] + distance * (ahead * (d[1] / distance) + up),
    eye[2] + distance * (ahead * (d[2] / distance) + right * (d[0] / flat)),
  ]
  return { distance, moved }
}

/** A move of the camera over a view: its first and last frames. */
type Move = (view: View) => Pick<Shot, 'from' | 'to'>

/** The film's moves, one a view in turn: a truck across, a crane up the tower, a push in, a dolly
 *  zoom down the street (the eye pulled back as the lens closes in, the street stretched), a
 *  focus racked from the near water to the skyline, and a crane down. */
const FILM_MOVES: Move[] = [
  (view) => {
    const { moved } = along(view)
    return {
      from: { eye: moved(0, -0.05, 0), target: view.target, focal: 35, aperture: 4 },
      to: { eye: moved(0, 0.05, 0), target: view.target, focal: 35, aperture: 4 },
    }
  },
  (view) => ({
    from: { eye: view.eye, target: view.target, focal: 18, aperture: 5.6 },
    to: { eye: along(view).moved(0.02, 0, 0.05), target: view.target, focal: 18, aperture: 5.6 },
  }),
  (view) => ({
    from: { eye: view.eye, target: view.target, focal: 50, aperture: 2.8 },
    to: { eye: along(view).moved(0.1, 0, 0), target: view.target, focal: 55, aperture: 2.8 },
  }),
  (view) => ({
    from: { eye: view.eye, target: view.target, focal: 40, aperture: 2.8 },
    to: {
      eye: along(view).moved(-0.35, 0, 0.01),
      target: view.target,
      focal: 40 * 1.36,
      aperture: 2.8,
    },
  }),
  (view) => {
    const { distance, moved } = along(view)
    return {
      from: { eye: view.eye, target: view.target, focal: 85, aperture: 1.8, focus: 9 },
      to: {
        eye: moved(0.01, 0, 0),
        target: view.target,
        focal: 85,
        aperture: 1.8,
        focus: distance,
      },
    }
  },
  (view) => ({
    from: { eye: along(view).moved(0, 0, 0.12), target: view.target, focal: 28, aperture: 4 },
    to: { eye: view.eye, target: view.target, focal: 28, aperture: 4 },
  }),
]

/** Seconds each view holds in the film, and the car's last shot; and how far from the car that
 *  shot starts, metres. */
const FILM_VIEW = 4,
  FILM_CAR = 7,
  ROUND = 6.5

/**
 * The opening film: each of `plan`'s views for `FILM_VIEW` seconds, one move each, cut from one to
 * the next; then the player's car at `position`, turned `angle`, circled low from its front and
 * risen behind it, the bars opening to the page's shape (`aspect`) and the lens closing to the
 * chase camera's field as the shot ends on the chase camera's frame.
 */
export function filmShots(plan: CityPlan, position: Point3, angle: number, aspect: number): Shot[] {
  const shots: Shot[] = plan.views.map((view, k) => ({
    start: k * FILM_VIEW,
    end: (k + 1) * FILM_VIEW,
    ...FILM_MOVES[k % FILM_MOVES.length](view),
  }))
  const start = plan.views.length * FILM_VIEW,
    { eye, target } = chaseView(position, angle),
    car: Point3 = [position[0], position[1] + 0.6, position[2]],
    sweep = 2.6,
    // The first eye: low, `ROUND` metres from the car, `sweep` round from where the last one
    // stands — before the car on its left, so the circle passes over the road, not the pavement.
    back = Math.atan2(eye[0] - position[0], eye[2] - position[2]) - sweep,
    first: Point3 = [
      position[0] + ROUND * Math.sin(back),
      position[1] + 0.7,
      position[2] + ROUND * Math.cos(back),
    ]
  shots.push({
    start,
    end: start + FILM_CAR,
    from: { eye: first, target: car, focal: 32, aperture: 2.8, focus: ROUND },
    to: {
      eye,
      target,
      focal: focalFor(CHASE.fov, aspect),
      aperture: 11,
      focus: CHASE.length,
      crop: aspect,
    },
    orbit: { centre: position, sweep },
    reveal: 0.7,
  })
  return shots
}

/** Seconds each view holds in the menu's flight. */
const FLIGHT_VIEW = 11

/** The menu's flight over the city, looped behind it: each view for `FLIGHT_VIEW` seconds, a long
 *  slow push in or drift across on a long lens wide open, its depth of field shallow. */
export function flightShots(plan: CityPlan): Shot[] {
  return plan.views.map((view, k) => {
    const { moved } = along(view),
      focal = k % 2 ? 85 : 50,
      [from, to] = k % 2 ? [moved(0, -0.03, 0), moved(0, 0.03, 0)] : [view.eye, moved(0.05, 0, 0)]
    return {
      start: k * FLIGHT_VIEW,
      end: (k + 1) * FLIGHT_VIEW,
      from: { eye: from, target: view.target, focal, aperture: 2 },
      to: { eye: to, target: view.target, focal, aperture: 2 },
    }
  })
}
