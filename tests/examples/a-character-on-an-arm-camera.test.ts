// The character on its arm camera in its page, on the mock device: the camera stands the arm's
// length behind the eye; the autopilot hands the character the game's walk in place of the keys
// and walks it round the ring; a shorter arm brings the camera in; the top view holds the arm's
// pitch.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Controls = { input: unknown; armPitch: number | null; feet: { x: number; z: number } }

const controlsOf = (page: ExamplePage) =>
  (page.worlds[0] as unknown as { controls: Controls }).controls

const metres = (text: string) => Number.parseFloat(text)

test('an arm camera behind the character, and a walk the game hands it', async (t) => {
  const page = await runExample('a-character-on-an-arm-camera')
  t.after(() => page.close())
  await page.frames(30)
  assert.equal(page.banner().title, 'A character on an arm camera')
  const reach = metres(page.readout('Camera from the eye'))
  assert.ok(Math.abs(reach - Math.hypot(4, 0.5, 0.3)) < 0.6, `the arm's length behind (${reach} m)`)

  page.press('Autopilot')
  await page.until(() => metres(page.readout('Speed')) > 2, 'the game walking it', 180)
  assert.notEqual(controlsOf(page).input, null, "the game's input in place of the keys")
  // Round the ring: the body passes on both sides of the middle.
  const sides = new Set<string>()
  for (let n = 0; n < 480 && sides.size < 2; n++) {
    await page.frames(1)
    sides.add(controlsOf(page).feet.x > 0 ? 'east' : 'west')
  }
  assert.equal(sides.size, 2, 'it walks round')
  page.press('Autopilot')
  assert.equal(controlsOf(page).input, null, 'the keys back')

  page.set('Arm length (m)', 1.5)
  await page.until(() => metres(page.readout('Camera from the eye')) < 2, 'the arm shortened', 120)
  page.press('Top view')
  assert.equal(controlsOf(page).armPitch, -Math.PI / 3)
  assert.deepEqual(page.errors, [])
})
