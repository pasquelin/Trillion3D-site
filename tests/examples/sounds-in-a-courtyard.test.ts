// The courtyard's sounds in their page, on the mock device and the engine tests' Web Audio context:
// every source playing on the engine's audio; the drone's pitch rising and falling as it passes
// (Doppler); the music box muffled behind the hall's wall, the very line the occlusion traces
// through the physics; and the hall's reverb made once the listener stands in it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  FakeNode,
  FakeSource,
} from '#engine/packages/sdk-browser/src/modules/audio/fakeAudio.fixture.ts'
import { median, runExample, type ExamplePage } from './page.ts'

/** The source playing the samples that last `seconds`. */
function sourceOf(page: ExamplePage, seconds: number): FakeSource {
  const found = page.audio[0].sources.findLast((source) => source.buffer?.duration === seconds)
  if (!found) throw new Error(`no source of ${seconds} s`)
  return found
}

/** The lowest cut of every low-pass downstream of `node`: what is left of its highs. */
function lowestCut(node: FakeNode, seen = new Set<FakeNode>()): number {
  if (seen.has(node)) return Infinity
  seen.add(node)
  const own =
    'frequency' in node
      ? (node as unknown as { frequency: { value: number } }).frequency.value
      : Infinity
  return Math.min(own, ...[...node.outputs].map((next) => lowestCut(next, seen)))
}

test('sounds placed in the courtyard: attenuated, Doppler-shifted, occluded by walls, echoed by the hall', async (t) => {
  const page = await runExample('sounds-in-a-courtyard')
  t.after(() => page.close())
  const times = await page.frames(30)
  const playing = (seconds: number) =>
    page.audio[0].sources.some(
      (source) => source.buffer?.duration === seconds && source.started && !source.stopped,
    )
  assert.ok(playing(3) && playing(1), 'in the courtyard: the fountain and the drone')
  assert.ok(
    !playing(4) && !playing(3.2),
    'out of earshot, the music box and the speaker’s chimes hold no voice',
  )

  const drone = sourceOf(page, 1).playbackRate
  const pitches: number[] = []
  for (let frame = 0; frame < 360; frame++) {
    await page.frames(1)
    pitches.push(drone.value)
  }
  assert.ok(
    Math.max(...pitches) > 1.02 && Math.min(...pitches) < 0.98,
    `its pitch rises and falls as it passes (${Math.min(...pitches).toFixed(3)} to ${Math.max(...pitches).toFixed(3)})`,
  )
  page.set('Doppler', 0)
  await page.frames(30)
  assert.ok(Math.abs(drone.value - 1) < 1e-6, 'no Doppler, its own pitch')

  assert.equal(page.readout('Music box'), 'in sight', 'from the courtyard, through the doorway')
  page.set('Stand', 'behindTheHall')
  await page.until(() => page.readout('Music box') === 'behind a wall', 'the wall between', 120)
  await page.frames(60)
  assert.ok(playing(4), 'near enough, the music box plays')
  const radio = sourceOf(page, 4)
  const muffled = lowestCut(radio)
  page.set('Occlusion', false)
  await page.frames(60)
  const clear = lowestCut(radio)
  assert.ok(
    muffled <= 1000 && clear > muffled,
    `behind the wall its highs are cut, without occlusion they come back (${muffled} → ${clear} Hz)`,
  )

  assert.equal(
    page.audio[0].created.createConvolver ?? 0,
    0,
    'no reverb made while nobody stood in the hall',
  )
  page.set('Stand', 'inTheHall')
  await page.until(() => page.readout('Standing') === 'in the hall', 'the listener in the hall', 60)
  await page.frames(30)
  assert.ok(
    (page.audio[0].created.createConvolver ?? 0) > 0,
    'the hall’s reverb made as the listener stands in it',
  )
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
