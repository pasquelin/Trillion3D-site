// The car chase's coastal city. Its pieces on the city's plan, worked out in memory as its generator
// writes it (the signals have their own file, `a-coastal-city-signals.test.ts`): the roadside
// cameras and the next one ahead of the car, the menu's flight and the opening film — every view
// framed, the last frame the chase camera's, the bars opened — and the film played by the engine's
// sequence player, each shot through its own lens; a gamepad's pedals and presses, the lens's kernel.
// Then the page on the mock device, once the city is cooked (`pnpm compile:caches` writes its
// cache and its plan): the menu over the flight, the film on Play skipped by a key, the drive on
// the chosen camera and the next two, the car under way, and back at its start.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { animation, camera, effect, object } from '#engine/packages/sdk-browser/src/index.ts'
import { segmentDistance2 } from '#engine/packages/math/src/geometry/planarDistance.ts'
import { ROOT } from '../../scripts/engine.ts'
import { cityLayout } from '../../scripts/docs/examples/coastal-city-plan.ts'
import { dropFilm, filmOf } from '../../site/examples/chase/film.ts'
import { padPedals, padPresses, PAD } from '../../site/examples/chase/gamepad.ts'
import { lensKernel } from '../../site/examples/chase/lensKernel.ts'
import { nextSpot, roadsideSpots, shotDone } from '../../site/examples/chase/roadside.ts'
import {
  CHASE,
  chaseView,
  filmShots,
  flightShots,
  focalFor,
  LETTERBOX,
  shotKeys,
  type ShotKey,
} from '../../site/examples/chase/shots.ts'
import { FRAME_MS, runExample, sceneNode } from './page.ts'
import { GROUND_WAIT } from '../../site/examples/kit/vehicles.ts'
import { failures } from '../../site/examples/kit/failure.ts'

const { plan } = cityLayout()
const { at: start, yaw } = plan.spawns.player
const heading = [Math.sin(yaw), Math.cos(yaw)] as const

/** Whether `key` looks at `point`: the angle between its aim and the way to the point, degrees. */
function offAim(key: ShotKey, point: readonly number[]) {
  const [y, p] = [(key.yaw * Math.PI) / 180, (key.pitch * Math.PI) / 180]
  const aim = [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)]
  const to = point.map((value, k) => value - key.eye[k])
  const length = Math.sqrt(to.reduce((sum, value) => sum + value * value, 0))
  const cos = aim.reduce((sum, value, k) => sum + (value * to[k]) / length, 0)
  return (Math.acos(Math.min(1, cos)) * 180) / Math.PI
}

test('the cinema cameras stand on the pavements, the next one ahead of the car', () => {
  const spots = roadsideSpots(plan),
    roads = new Map(plan.roads.map((road) => [road.id, road]))
  assert.ok(spots.length > plan.roads.length, `${spots.length} cameras`)
  for (const { at, road: id } of spots) {
    const { centreline, width } = roads.get(id)!
    let nearest = Infinity
    for (let k = 0; k + 5 < centreline.length; k += 3) {
      const [ax, , az, bx, , bz] = centreline.slice(k, k + 6)
      nearest = Math.min(nearest, segmentDistance2(at[0], at[2], ax, az, bx, bz))
    }
    assert.ok(nearest > width / 2 + 1, `a camera of ${id} off its carriageway (${nearest} m)`)
  }
  const spot = nextSpot(spots, start, heading)
  assert.ok(spot, 'a camera for the start')
  const ahead = (spot.at[0] - start[0]) * heading[0] + (spot.at[2] - start[2]) * heading[1]
  assert.ok(ahead > 25 && ahead < 150, `the camera ${ahead.toFixed(0)} m ahead of the car`)
  assert.ok(!shotDone(spot, start, heading, 0.5), 'a shot holds a moment')
  const past = [
    start[0] + (ahead + 20) * heading[0],
    start[1],
    start[2] + (ahead + 20) * heading[1],
  ]
  assert.ok(shotDone(spot, past as never, heading, 3), 'cut once the car has gone by')
})

test('the film frames every view, cut to cut, and ends on the chase camera, the bars open', () => {
  const angle = yaw + Math.PI,
    aspect = 16 / 9,
    shots = filmShots(plan, start, angle, aspect)
  assert.equal(shots.length, plan.views.length + 1, 'a shot a view, then the car')
  shots.forEach((shot, k) => assert.equal(shot.start, k ? shots[k - 1].end : 0, 'cut to cut'))
  for (const [k, view] of plan.views.entries())
    for (const key of shotKeys(shots[k])) {
      assert.ok(offAim(key, view.target) < 0.5, `shot ${k} at ${key.time} s frames its view`)
      assert.equal(key.crop, LETTERBOX, 'letterboxed')
    }
  const keys = shotKeys(shots.at(-1)!),
    last = keys.at(-1)!,
    { eye, target } = chaseView(start, angle)
  for (const [k, value] of eye.entries())
    assert.ok(Math.abs(last.eye[k] - value) < 1e-6, 'it ends where the chase camera stands')
  assert.ok(offAim(last, target) < 1e-3, 'looking where it looks')
  assert.equal(keys[0].crop, LETTERBOX)
  assert.ok(Math.abs(last.crop - aspect) < 1e-9, 'the bars opened to the page')
  assert.ok(
    Math.abs(last.focal - focalFor(CHASE.fov, aspect)) < 1e-9,
    "at the chase camera's field",
  )
  for (let k = 1; k < keys.length; k++)
    assert.ok(Math.abs(keys[k].yaw - keys[k - 1].yaw) < 30, 'the orbit never spins the long way')
})

test("the film plays on the engine's sequence player, each shot through its own lens", async () => {
  const pass = effect.depthOfField(),
    own = camera.perspective(),
    world = { scene: object.group(), camera: own },
    shots = filmShots(plan, start, yaw + Math.PI, 16 / 9)
  const made = await filmOf(world as never, { animation, camera }, pass, shots)
  for (const [k, shot] of shots.entries()) {
    const keys = shotKeys(shot),
      key = keys[keys.length >> 1],
      lens = made.lenses[k]
    made.film.seek(key.time)
    assert.equal(world.camera, lens, `shot ${k} through its own camera`)
    const at = [lens.position.x, lens.position.y, lens.position.z]
    for (const [axis, value] of key.eye.entries())
      assert.ok(Math.abs(at[axis] - value) < 1e-3, `shot ${k}'s camera where its key puts it`)
    assert.ok(Math.abs(lens.focalLength - key.focal) < 1e-6, `shot ${k}'s focal length`)
    assert.ok(Math.abs(lens.focusDistance - key.focus) < 1e-6, `shot ${k}'s focus`)
    assert.equal(pass.focusDistance, lens.focusDistance, 'the pass focused by the camera shooting')
    assert.equal(pass.aperture, lens.aperture)
  }
  made.film.seek(shots.at(-1)!.end)
  assert.ok(Math.abs(made.lenses.at(-1)!.cropAspectRatio - 16 / 9) < 1e-6, 'the bars opened')
  dropFilm(world as never, made)
  assert.equal(world.camera, own, "the world's own camera given back")
  assert.equal(world.scene.children.length, 0, 'the cameras gone')
})

test("the menu's flight loops over every view on long lenses wide open", () => {
  const shots = flightShots(plan)
  assert.equal(shots.length, plan.views.length)
  for (const [k, shot] of shots.entries()) {
    assert.equal(shot.start, k ? shots[k - 1].end : 0)
    assert.ok(shot.from.focal >= 50 && shot.from.aperture <= 2, 'a shallow depth of field')
    for (const key of shotKeys(shot)) assert.ok(offAim(key, plan.views[k].target) < 0.5)
  }
})

test("a gamepad's triggers and stick drive, past the stick's dead zone; a press is told once", () => {
  const pad = (axes: number[], pressed: number[] = [], values: Record<number, number> = {}) => ({
    axes,
    buttons: Array.from({ length: 16 }, (_, k) => ({
      pressed: pressed.includes(k) || (values[k] ?? 0) > 0,
      value: values[k] ?? (pressed.includes(k) ? 1 : 0),
    })),
  })
  assert.equal(padPedals(pad([0.08])).steer, 0, 'a worn stick steers nothing')
  assert.equal(padPedals(pad([1])).steer, 1)
  const half = padPedals(pad([-0.5])).steer
  assert.ok(half < 0 && half > -0.5, `gentle at half travel (${half})`)
  const pedals = padPedals(pad([0], [PAD.handbrake], { [PAD.throttle]: 0.6, [PAD.brake]: 0.2 }))
  assert.deepEqual(pedals, { throttle: 0.6, brake: 0.2, steer: 0, handbrake: true })
  const held: boolean[] = []
  assert.deepEqual(padPresses(pad([0], [PAD.camera]), held), [PAD.camera])
  assert.deepEqual(padPresses(pad([0], [PAD.camera]), held), [], 'held, not pressed again')
})

test("the lens's kernel: its centre the brightest, a blue streak along the rows", () => {
  const { width, pixels } = lensKernel(),
    middle = width / 2,
    texel = (x: number, y: number) => pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)
  const centre = texel(middle, middle)[1]
  for (let k = 1; k < pixels.length; k += 4) assert.ok(pixels[k] <= centre)
  const [r, , b] = texel(middle + 60, middle),
    above = texel(middle, middle - 60)[2]
  assert.ok(b > r, 'the streak is blue')
  assert.ok(b > 3 * above, 'along the rows, not the columns')
})

/** The frames the car's road is waited for, setting it down and back at its start: as long as the
 *  page itself waits for it (`GROUND_WAIT`), and a little. */
const ROAD_FRAMES = (GROUND_WAIT * 1000) / FRAME_MS + 120

/** The cooked city and its plan, which `pnpm compile:caches` writes. */
const COOKED = ['cache/native/full/manifest.json', 'city-plan.json'].every((file) =>
  existsSync(resolve(ROOT, 'site/assets/examples/coastal-city', file)),
)

type Seen = {
  camera: { isFilmCamera?: boolean; cropAspectRatio?: number }
  controls: { kind: string }
}

/** A key pressed and let go, as a browser sends it: to the document, then up to the window. */
function key(code: string, letter = code) {
  for (const type of ['keydown', 'keyup'])
    for (const target of [globalThis.document, globalThis])
      target.dispatchEvent(new KeyboardEvent(type, { code, key: letter }))
}

test(
  'the page: the menu over the flight, the film on Play, a key to skip it, the three cameras',
  { skip: !COOKED && 'the coastal city is not cooked (pnpm compile:caches)' },
  async (t) => {
    const page = await runExample('a-coastal-city')
    t.after(() => page.close())
    const world = page.worlds[0] as unknown as Seen
    await page.frames(30)
    assert.ok(world.camera.isFilmCamera, "the menu's flight shoots through a film camera")
    assert.equal(page.readout('Camera'), '—')
    // The menu's Play: the canvas holds the mouse, the game runs, the film is made and plays.
    Object.assign(globalThis.document, { pointerLockElement: page.canvas })
    globalThis.document.dispatchEvent(new Event('pointerlockchange'))
    await page.frames(120)
    assert.equal(world.controls.kind, 'none', 'the film holds the camera')
    key('Enter')
    // The car set down first, on a road the physics streams in as the cooked cells load, read and
    // decoded at the machine's pace while the frames run at the test's (`ROAD_FRAMES`).
    await page.until(() => page.readout('Camera') === 'chase', 'the chase camera', ROAD_FRAMES)
    await page.until(() => world.controls.kind === 'avatar', 'the car in hand', 600)
    for (const [next, letter] of [
      ['hood', 'c'],
      ['cinema', 'c'],
    ]) {
      key('KeyC', letter)
      await page.until(() => page.readout('Camera') === next, `the ${next} camera`, 300)
    }
    await page.frames(10)
    assert.equal(world.controls.kind, 'avatar', 'the car stays in hand while the page shoots')
    assert.ok(world.camera.isFilmCamera && world.camera.cropAspectRatio === LETTERBOX)
    key('KeyC', 'c')
    await page.until(() => page.readout('Camera') === 'chase', 'back to the chase', 300)
    globalThis.document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' }))
    await page.until(() => Number.parseFloat(page.readout('Speed')) > 10, 'the car under way', 900)
    globalThis.document.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' }))
    const car = sceneNode(page, 'player car')
    const driven = car.physics
    key('KeyR', 'r')
    // Set down anew on the road its ray down found, not only put back over its start: its body is
    // made again, so the page has nothing left waiting when it leaves.
    await page.until(
      () =>
        car.physics !== driven &&
        Math.hypot(car.position.x - start[0], car.position.z - start[2]) < 1,
      'the car back at its start',
      ROAD_FRAMES,
    )
    assert.deepEqual(page.errors, [])
    assert.deepEqual([...failures], [], 'no act stopped on the way')
  },
)
