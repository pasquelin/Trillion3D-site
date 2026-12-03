// A camera's own picture settings in their page, on the mock device: each look is the camera's
// post-process settings, blended by the panel's weight; the overscan and the letterbox are the
// camera's own, the letterbox keeping a 2.39:1 picture, off the whole window.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Camera = {
  postProcessSettings: Record<string, number> | null
  postProcessBlendWeight: number
  overscan: number
  constrainAspectRatio: boolean
  aspect: number
}

const cameraOf = (page: ExamplePage) => (page.worlds[0] as unknown as { camera: Camera }).camera

test("the camera's look, its weight, its overscan and its letterbox", async (t) => {
  const page = await runExample('a-cameras-own-look')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, "A camera's own look")
  const camera = cameraOf(page)
  assert.equal(page.readout('Look'), 'old lens')
  assert.equal(camera.postProcessSettings?.vignette, 0.8)

  page.set("Look's weight", 0.4)
  await page.frames(2)
  assert.equal(camera.postProcessBlendWeight, 0.4)
  assert.equal(page.readout('Blended at'), '40 %')

  const looks = []
  for (let n = 0; n < 4; n++) {
    page.press('Next look')
    await page.frames(2)
    looks.push(page.readout('Look'))
  }
  assert.deepEqual(looks, ['night watch', 'bleach bypass', 'crisp video', "the world's own"])
  assert.equal(camera.postProcessSettings, null)

  page.set('Overscan', 0.2)
  await page.frames(2)
  assert.equal(camera.overscan, 0.2)

  assert.equal(page.readout('Picture'), 'the whole window')
  page.press('Letterbox 2.39:1')
  await page.frames(2)
  assert.equal(camera.constrainAspectRatio, true)
  assert.equal(page.readout('Picture'), '2.39:1 with black bars')
  page.press('Letterbox 2.39:1')
  await page.frames(2)
  assert.equal(camera.constrainAspectRatio, false)
  assert.equal(page.readout('Picture'), 'the whole window')
  assert.deepEqual(page.errors, [])
})
