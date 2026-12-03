/**
 * The chase as the player lives it, in three acts on the kit's menu (`play`): behind the start
 * menu, the city flown over in a loop of slow shots on long lenses; on Play, the opening film over
 * the plan's views, any key, click or button skipping it, which ends on the car and hands it to
 * the chosen camera; then the drive, on the keyboard or a gamepad, the world's clock stopped while
 * the game is paused. The city is the page's to load, after the car (`chaseCar`) and before
 * anything else of this is made: it is the big load the page's loading screen follows, streamed
 * round the first view the camera already stands on, and the rest here is made from the plan on
 * top of it. While the page readies its first view behind its loading screen, the flight holds
 * its first frame, that view; it flies, and the menu comes, once the page says so (`fly`).
 */
import type { Engine, Families } from '../kit/engineTypes.ts'
import { codeOf, showFailure } from '../kit/failure.ts'
import type { GameKey } from '../kit/gameMenu.ts'
import type { Game, PlayOptions } from '../kit/play.ts'
import { playerCar, type PlayerCar } from './car.ts'
import { CAMERA_MODES, driveCameras, type CameraMode, type CarMotion } from './cameras.ts'
import { CITY_PLAN_FORMAT, type CityPlan } from './cityPlan.ts'
import { dropFilm, filmOf } from './film.ts'
import { firstPad, PAD, padPedals, padPresses, samePedals, type Pedals } from './gamepad.ts'
import type { CityLook } from './look.ts'
import { sea } from './sea.ts'
import { filmShots, flightShots } from './shots.ts'
import { trafficSignals } from './signals.ts'

/** The plan written beside the cooked city, read and checked. */
export async function readCityPlan(url: string): Promise<CityPlan> {
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`the city's plan ${url} could not be read (${answer.status})`)
  const plan = (await answer.json()) as CityPlan
  if (plan.formatVersion !== CITY_PLAN_FORMAT)
    throw new Error(`the city's plan is of format ${plan.formatVersion}, not ${CITY_PLAN_FORMAT}`)
  return plan
}

/** The key sheet: the keyboard's keys, the AZERTY ones where they differ, then the gamepad's. */
const KEYS: GameKey[] = [
  { action: 'accelerate', keys: ['W', '↑'], azerty: ['Z', '↑'] },
  { action: 'brake', keys: ['S', '↓'] },
  { action: 'steer', keys: ['A', 'D', '←', '→'], azerty: ['Q', 'D', '←', '→'] },
  { action: 'handbrake', keys: ['Space'] },
  { action: 'camera', keys: ['C'] },
  { action: 'restart', keys: ['R'] },
  { action: 'skip', keys: ['Space'] },
  { action: 'pause', keys: ['Esc'] },
  { action: 'padDrive', keys: ['RT', 'LT'] },
  { action: 'padSteer', keys: ['LS'] },
  { action: 'padHandbrake', keys: ['A'] },
  { action: 'padCamera', keys: ['Y'] },
  { action: 'padRestart', keys: ['View'] },
  { action: 'padPause', keys: ['Menu'] },
]

/** The motion blur of the film — a 180° shutter at 24 frames a second — and of the drive. */
const FILM_BLUR = { amount: 0.5, targetFps: 24 },
  DRIVE_BLUR = { amount: 0.3, targetFps: 30 }

type ChaseEngine = Families<
  | 'animation'
  | 'buffer'
  | 'camera'
  | 'geometry'
  | 'light'
  | 'material'
  | 'math'
  | 'object'
  | 'vehicle'
>
type ChaseWorld = Engine.World

/** What the page hands the chase from the kit: its menu, its words, its readouts, and the step of
 *  its loading screen to show, which resolves once shown. */
export interface ChaseKit {
  play(world: ChaseWorld, options: PlayOptions): Game
  say(key: string): string
  shown: { camera(text: string): void; speed(text: string): void; gear(text: string): void }
  step(id: 'sea' | 'signals' | 'flight' | 'cameras'): Promise<void>
}

/** What the game is doing: flying over the city behind the menu, playing its film, driving. */
type Act = 'menu' | 'film' | 'drive'

/**
 * The player's car at rest at `plan`'s start, a streaming source of the world's partition riding
 * on it (`playerCar`). The page makes it before it loads the city: a model that joins the world
 * places its first cells for the streaming sources it finds, the camera's view and the car, so
 * the road under the car is among them. Made after the city, the car stood with no road under its
 * wheels while the city's meshes were still joining.
 */
export const chaseCar = async (world: ChaseWorld, engine: ChaseEngine, plan: CityPlan) =>
  playerCar(world, engine, plan, await world.partition())

/** The city's pieces the page makes from the plan, after the city, round the car `car` made
 *  before it (`chaseCar`), each step shown on the page's loading screen: the sea, the signals, the
 *  menu's flight held on its first frame, and the driving cameras. */
async function cityPieces(
  world: ChaseWorld,
  engine: ChaseEngine,
  plan: CityPlan,
  look: CityLook,
  car: PlayerCar,
  step: ChaseKit['step'],
) {
  // The world's own camera, before the flight lends its place to the film's.
  const own = world.camera
  await step('sea')
  sea(world, engine, plan)
  await step('signals')
  const signals = trafficSignals(world, engine, plan)
  await step('flight')
  const flight = await filmOf(world, engine, look.depthOfField, flightShots(plan), true)
  // Its first frame written, its camera the world's: the view the page readies and holds.
  flight.film.seek(0)
  await step('cameras')
  const cameras = await driveCameras(world, own, engine, plan, car, look)
  return { signals, car, cameras, flight }
}

/** The opening film over `plan`'s views, ending on the car where it stands now, its last frame
 *  opened to the canvas's shape. */
function openingFilm(
  world: ChaseWorld,
  engine: ChaseEngine,
  plan: CityPlan,
  look: CityLook,
  car: CarMotion,
) {
  const { clientWidth, clientHeight } = world.canvas,
    aspect = clientWidth / (clientHeight || 1) || 16 / 9
  const shots = filmShots(plan, car.position, car.angle, aspect)
  return filmOf(world, engine, look.depthOfField, shots)
}

/** A film made (`filmOf`). */
type Film = Awaited<ReturnType<typeof filmOf>>

/** The films that hold the camera, each let go of once: the menu's flight, then the opening once
 *  it is made and playing (`hold`). */
function heldFilms(world: ChaseWorld, flight: Film) {
  let held = [flight]
  return {
    hold: (made: Film) => void held.push(made),
    letGo() {
      for (const film of held) dropFilm(world, film)
      held = []
    },
  }
}

/** `act`, started by a key, a click or a film's end that waits on nothing: what stops it on the
 *  way — no road below, a film not made — is shown on the example's error card (`showFailure`),
 *  never left a rejection nobody handles. The physics turned off before the ray down to the road
 *  answered (`PHYSICS_OFF`) is dropped: the car then has nothing to do. */
const told = (act: () => Promise<unknown>) => (): Promise<void> =>
  act().then(
    () => {},
    (error: unknown) => {
      if (codeOf(error) !== 'PHYSICS_OFF') showFailure(error)
    },
  )

/** The story's acts over the pieces: the film started from the menu, handed over to the drive,
 *  the car put back at its start; none of them rejects (`told`). */
function story(
  world: ChaseWorld,
  engine: ChaseEngine,
  plan: CityPlan,
  look: CityLook,
  { car, cameras, flight }: Awaited<ReturnType<typeof cityPieces>>,
) {
  let act: Act = 'menu',
    mode: CameraMode = 'chase'
  const films = heldFilms(world, flight)
  // The camera behind the car — where it stands, or at its start —, the car set down on the road
  // the physics streams round that camera, and given to the chosen camera.
  const take = async (start = false) => {
    if (start) cameras.behind(car.at, car.angle)
    else cameras.behind()
    await car.place()
    cameras.enter(mode)
  }
  const drive = told(async () => {
    if (act === 'drive') return
    const was = act
    act = 'drive'
    films.letGo()
    Object.assign(look.blur, DRIVE_BLUR)
    look.lensBloom(false)
    // Stopped on the way, the car was never given: a key asks the drive again.
    await take().catch((error: unknown) => {
      act = was
      throw error
    })
  })
  const film = told(async () => {
    act = 'film'
    const made = await openingFilm(world, engine, plan, look, cameras.motion)
    // Skipped while it was being made.
    if (act !== 'film') return dropFilm(world, made)
    films.letGo()
    films.hold(made)
    Object.assign(look.blur, FILM_BLUR)
    look.lensBloom(true)
    // Handed over once the frame that ended it is through: a sequence is not let go of from
    // inside its own end.
    made.film.onFinished(() => queueMicrotask(() => void drive()))
    made.film.play()
  })
  const choose = (next: CameraMode | null) => {
    mode = next ?? mode
    if (act === 'drive' && next) cameras.enter(mode)
  }
  /** The car back at its start, from the film too. */
  const restart = told(async () => {
    if (act === 'menu') return
    // The car waits at its start through the film: ending the film hands it over there.
    if (act === 'film') return drive()
    await take(true)
  })
  return {
    get act() {
      return act
    },
    film,
    drive,
    choose,
    restart,
    cycle: () => act === 'drive' && choose(cameras.next()),
  }
}
type Story = ReturnType<typeof story>

/** Keys, clicks and the gamepad: any of them skips the film; C and R, Y and View change the camera
 *  and start again while driving; the gamepad's pedals and wheel drive the car, and Menu pauses. */
function inputs(world: ChaseWorld, car: PlayerCar, acts: Story, game: () => Game | null) {
  // Only while the game runs: a key or a click on the paused menu is the menu's.
  const playing = () => game()?.running === true
  addEventListener('keydown', (event) => {
    if (!playing() || event.repeat || event.metaKey || event.ctrlKey || event.code === 'Escape')
      return
    if (acts.act === 'film') return void acts.drive()
    const letter = event.key.toLowerCase()
    if (letter === 'c') acts.cycle()
    else if (letter === 'r') void acts.restart()
  })
  addEventListener('pointerdown', () => playing() && acts.act === 'film' && void acts.drive())
  const held: boolean[] = []
  let sent: Pedals = { throttle: 0, brake: 0, steer: 0, handbrake: false }
  world.beforeFrame(() => {
    const pad = firstPad(navigator.getGamepads?.() ?? [])
    if (!pad || !playing()) return
    const presses = padPresses(pad, held)
    if (acts.act === 'film' && presses.length) void acts.drive()
    if (presses.includes(PAD.camera)) acts.cycle()
    if (presses.includes(PAD.restart)) void acts.restart()
    if (presses.includes(PAD.pause)) document.exitPointerLock()
    const pedals = padPedals(pad)
    if (acts.act !== 'drive' || samePedals(pedals, sent)) return
    car.vehicle.drive(pedals)
    sent = pedals
  })
}

/** The readouts, each frame: the camera, the speed and the gear. */
function readouts(
  world: ChaseWorld,
  car: PlayerCar,
  cameras: { mode: CameraMode | null },
  kit: ChaseKit,
) {
  world.onFrame(() => {
    const { speed, gear } = car.vehicle
    kit.shown.camera(cameras.mode ? kit.say(cameras.mode) : '—')
    kit.shown.speed(`${Math.round(Math.abs(speed) * 3.6)} km/h`)
    kit.shown.gear(gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear))
  })
}

/**
 * The chase over `plan`'s city, which the page has loaded, in the look `look` dressed, with the
 * car `car` made before the city (`chaseCar`): the sea, the signals, the car's cameras and the
 * films made, the flight held on its first frame.
 * @returns Its acts, the pieces made, and `fly`: the flight played and the menu up over it, once.
 */
export async function coastalChase(
  world: ChaseWorld,
  engine: ChaseEngine,
  plan: CityPlan,
  look: CityLook,
  car: PlayerCar,
  kit: ChaseKit,
) {
  const pieces = await cityPieces(world, engine, plan, look, car, kit.step)
  const acts = story(world, engine, plan, look, pieces)
  let game: Game | null = null
  inputs(world, car, acts, () => game)
  readouts(world, car, pieces.cameras, kit)
  const fly = () => {
    if (game) return
    pieces.flight.film.play()
    // The world lives on while the menu flies over it; once played, a pause stops its clock — the
    // car, the signals, the film.
    world.beforeFrame(() => world.invalidate())
    game = kit.play(world, {
      keys: KEYS,
      options: [{ id: 'camera', choices: [...CAMERA_MODES], value: 'chase' }],
      onStart: () => void acts.film(),
      onPause: () => (world.clock.paused = true),
      onResume: () => (world.clock.paused = false),
      onRestart: () => void acts.restart(),
      onOption: (id, value) => id === 'camera' && acts.choose(value as CameraMode),
    })
  }
  return { acts, fly, ...pieces }
}
