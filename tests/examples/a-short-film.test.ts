// The short film in its page, on the mock device: the sequence plays on the world's frames, its
// camera cut lending the world each film camera in turn, letterboxed; the close-up's focus and focal
// length follow their curves; the robot turns and greets; an event lights the lamp; the confetti
// starts on the film's clock and is replayed by a scrub; the music and the chime play on its audio
// track; a pause holds the head.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { median, runExample, sceneNode, type ExamplePage } from './page.ts'

type Lens = {
  focalLength: number
  focusDistance: number
  aspect: number
  constrainAspectRatio: boolean
}

/** The camera the world draws through now. */
const shooting = (page: ExamplePage) => (page.worlds[0] as unknown as { camera: Lens }).camera

type Bone = {
  position: { clone(): { y: number } }
  getWorldPosition(into: { y: number }): { y: number }
}

/** How high Hero's right hand stands over the stage, m. */
const handHeight = (page: ExamplePage) => {
  const hand = sceneNode(page, 'RightHand') as unknown as Bone
  return hand.getWorldPosition(hand.position.clone()).y
}

/** The head the readout gives, seconds. */
const head = (page: ExamplePage) => Number.parseFloat(page.readout('Time'))

/** Runs frames until the head reaches `time`. */
const playTo = (page: ExamplePage, time: number) =>
  page.until(() => head(page) >= time, `the head at ${time} s`, 1200)

test('a film of two film cameras, a lamp lit by an event, a greeting, confetti and music on one clock', async (t) => {
  const page = await runExample('a-short-film')
  t.after(() => page.close())
  const times = await page.frames(30)
  assert.equal(page.readout('Shot'), 'wide')
  const wide = shooting(page)
  assert.ok(
    wide.constrainAspectRatio && Math.abs(wide.aspect - 2.39) < 1e-6,
    'a 2.39:1 picture, black bars round it',
  )
  assert.equal(wide.focalLength, 24)
  await playTo(page, 2.4)
  assert.equal(page.readout('Event'), 'the lamp is lit', 'the event told as the head passed it')
  const sounds = () =>
    page.audio[0].sources
      .filter((source) => source.started && !source.stopped)
      .map((source) => source.buffer?.duration)
  assert.deepEqual(sounds(), [10], 'the music plays from its section')

  await playTo(page, 5.5)
  assert.equal(page.readout('Shot'), 'close-up', 'cut to the 85 mm')
  const close = shooting(page)
  assert.notEqual(close, wide)
  assert.ok(
    Math.abs(close.focusDistance - 11.4) < 0.2,
    `focused on the lamp (${close.focusDistance.toFixed(2)} m)`,
  )
  assert.ok(sounds().includes(2), 'the chime as it greets')
  await playTo(page, 6.4)
  assert.ok(
    Math.abs(close.focusDistance - 7.5) < 0.15,
    `racked to the robot (${close.focusDistance.toFixed(2)} m)`,
  )
  assert.ok(
    handHeight(page) > 1.1,
    `the robot greets (its right hand at ${handHeight(page).toFixed(2)} m)`,
  )
  const confetti = page.emitters[0]
  assert.ok(
    confetti.calls.some(
      ([name, patch]) => name === 'update' && (patch as { active?: boolean }).active === true,
    ),
    'the confetti started at its section',
  )

  await playTo(page, 8.7)
  assert.equal(page.readout('Shot'), 'wide', 'back to the wide shot')
  assert.ok(
    Math.abs(close.focalLength - 55) < 2,
    `the close-up zoomed out to 55 mm (${close.focalLength.toFixed(1)})`,
  )

  page.set('Scrub', 6)
  await page.frames(10)
  assert.equal(head(page), 6, 'a scrub puts the head there and holds it')
  assert.equal(page.readout('Shot'), 'close-up')
  assert.ok(
    confetti.calls.some(([name]) => name === 'restart'),
    'the confetti replayed from its start for the frame scrubbed to',
  )
  page.press('Play')
  await page.frames(30)
  assert.ok(head(page) > 6.3, 'playing on from the scrub')
  page.press('Pause')
  const held = head(page)
  await page.frames(30)
  assert.equal(head(page), held, 'paused, the head holds')
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
