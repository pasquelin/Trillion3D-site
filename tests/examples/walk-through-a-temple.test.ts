// The temple run in its page, on the mock device: the game started (the mouse locked to the
// canvas), W held runs the engine's character at the game's jog, and Shift held with it raises
// the walk speed to a sprint, as an Unreal game sets its character's MaxWalkSpeed; the view
// widens with the sprint and never reads a number that is not one.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Controls = { walkSpeed: number; velocity: { x: number; z: number } }
type Camera = { fov: number }

/** A key pressed or let go, as a browser sends it: to the document, then up to the window. */
function key(type: 'keydown' | 'keyup', code: string) {
  const event = () => new KeyboardEvent(type, { code, key: code })
  globalThis.document.dispatchEvent(event())
  globalThis.dispatchEvent(event())
}

/** The runner's speed on the level, m/s. */
function speed(page: ExamplePage) {
  const { velocity } = (page.worlds[0] as unknown as { controls: Controls }).controls
  return Math.hypot(velocity.x, velocity.z)
}

test('W runs the character at a jog, Shift raises it to a sprint', async (t) => {
  const page = await runExample('walk-through-a-temple')
  t.after(() => page.close())
  const world = page.worlds[0] as unknown as { controls: Controls; camera: Camera }
  // The menu's Play: the canvas holds the mouse, the game runs.
  Object.assign(globalThis.document, { pointerLockElement: page.canvas })
  globalThis.document.dispatchEvent(new Event('pointerlockchange'))
  await page.frames(10)
  assert.equal(world.controls.walkSpeed, 3.5, 'the game walks at its jog')

  // Ahead and to the left at once: the start's top is longest that way, 6 m from the spot.
  key('keydown', 'KeyW')
  key('keydown', 'KeyA')
  await page.until(() => speed(page) > 3.3, 'the jog gathered', 120)
  await page.frames(10)
  assert.ok(speed(page) <= 3.51, `no faster than the jog (${speed(page).toFixed(2)} m/s)`)

  key('keydown', 'ShiftLeft')
  await page.until(() => speed(page) > 6.3, 'the sprint gathered', 120)
  assert.equal(world.controls.walkSpeed, 6.5, 'Shift held raises the walk speed to the sprint')
  await page.frames(10)
  assert.ok(Number.isFinite(world.camera.fov), 'the view widens by a number')
  assert.ok(world.camera.fov > 80, `the view widened with the sprint (${world.camera.fov}°)`)

  key('keyup', 'ShiftLeft')
  await page.until(() => speed(page) < 3.6, 'back to the jog', 120)
  key('keyup', 'KeyW')
  key('keyup', 'KeyA')
  assert.deepEqual(page.errors, [])
})
