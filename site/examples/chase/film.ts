/**
 * A film cut from shots (`shots.ts`), played by the engine's sequencer (`animation.sequence`,
 * Unreal's Level Sequence): one cine camera a shot (`camera.cine`, Unreal's Cine Camera), its lens
 * a film's — six blades, cropped to the letterbox —, and the tracks that move it — its place and
 * aim, its focal length, its focus and aperture, the picture's shape —, a camera cut track lending
 * the world each camera for its shot. The depth of field pass is the world's one: a camera hands
 * it its lens only while it shoots (`focusMethod`, `manual` for its shot and `doNotOverride`
 * around it), so each shot is focused through its own lens.
 */
import type { Engine, Families } from '../kit/engineTypes.ts'
import { FAR } from './look.ts'
import { LETTERBOX, shotKeys, type Frame, type Shot, type ShotKey } from './shots.ts'

type CineCamera = Engine.CineCamera
type FilmEngine = Families<'animation' | 'camera'>
type FilmWorld = Pick<Engine.World, 'scene' | 'camera'>

/** A curve through the keys' values, cubic from key to key with Unreal's auto tangents, which
 *  never overshoot: the camera glides. */
const curve = (keys: readonly ShotKey[], value: (key: ShotKey) => number) => ({
  keys: keys.map((key) => ({ time: key.time, value: value(key) })),
})

/** The lens's numbers the tracks move, each from its key's field. */
const LENS_TRACKS = [
  ['focalLength', 'focal'],
  ['focusDistance', 'focus'],
  ['aperture', 'aperture'],
  ['cropAspectRatio', 'crop'],
] as const

/** The tracks that play `shot` through `lens`. */
function shotTracks(lens: CineCamera, shot: Shot): Engine.SequenceTrack[] {
  const keys = shotKeys(shot)
  const hands = [
    ...(shot.start > 0 ? [{ time: 0, value: 'doNotOverride' }] : []),
    { time: shot.start, value: 'manual' },
    { time: shot.end, value: 'doNotOverride' },
  ]
  return [
    {
      kind: 'transform',
      target: lens,
      position: {
        x: curve(keys, ({ eye }) => eye[0]),
        y: curve(keys, ({ eye }) => eye[1]),
        z: curve(keys, ({ eye }) => eye[2]),
      },
      rotation: { x: curve(keys, ({ pitch }) => pitch), y: curve(keys, ({ yaw }) => yaw) },
    },
    ...LENS_TRACKS.map(([property, field]) => ({
      kind: 'number' as const,
      target: lens,
      property,
      channel: curve(keys, (key) => key[field]),
    })),
    {
      kind: 'enum',
      target: lens,
      property: 'focusMethod',
      values: ['doNotOverride', 'manual'],
      channel: { keys: hands },
    },
  ]
}

/** A cine camera with the film's lens — six blades, a scope crop unless `frame` names another —
 *  at `frame`'s focal length and aperture, in the scene, turned yaw first (`YXZ`) as the shots'
 *  keys are written, and handing the pass nothing until it is told to (`focusMethod`). */
export async function filmLens(
  world: FilmWorld,
  { camera }: Pick<FilmEngine, 'camera'>,
  pass: Engine.DepthOfField,
  frame: Pick<Frame, 'focal' | 'aperture' | 'crop'>,
) {
  const lens = await camera.cine({
    focalLength: frame.focal,
    aperture: frame.aperture,
    cropAspectRatio: frame.crop ?? LETTERBOX,
    bladeCount: 6,
    minFStop: 1.4,
    depthOfField: pass,
    focusMethod: 'doNotOverride',
    near: 0.1,
    far: FAR,
  })
  lens.rotation.order = 'YXZ'
  world.scene.add(lens)
  return lens
}

/**
 * The film of `shots`, paused at its start: played once, or looped (`loop`). The world's own camera
 * is given back when it ends or stops.
 * @returns The sequence, and its cameras in the shots' order.
 */
export async function filmOf(
  world: FilmWorld,
  engine: FilmEngine,
  pass: Engine.DepthOfField,
  shots: readonly Shot[],
  loop = false,
) {
  const lenses = await Promise.all(shots.map(({ from }) => filmLens(world, engine, pass, from)))
  const film = await engine.animation.sequence(world.scene, {
    end: shots.at(-1)?.end ?? 0,
    loopCount: loop ? -1 : 0,
    tracks: [
      {
        kind: 'cameraCut',
        view: world,
        sections: shots.map(({ start, end }, k) => ({ start, end, camera: lenses[k] })),
      },
      ...shots.flatMap((shot, k) => shotTracks(lenses[k], shot)),
    ],
  })
  return { film, lenses }
}

/** A film made, and how to let it go: its sequence disposed, its cameras out of the scene. */
export function dropFilm(world: FilmWorld, { film, lenses }: Awaited<ReturnType<typeof filmOf>>) {
  film.dispose()
  for (const lens of lenses) world.scene.remove(lens)
}
