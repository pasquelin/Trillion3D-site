// The lamp through the slats in its page, on the mock device: the haze is asked as a volume at the
// page's quality, the panel writes its density and the light the lamp scatters, and the buttons
// switch the lamp's shadows in the fog and step the volume's quality.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type World = {
  scene: { sky: { heightFog?: { volumetric?: boolean; baseDensity?: number } } }
  volumetricFog: { volumetricFogQuality: string }
}

const worldOf = (page: ExamplePage) => page.worlds[0] as unknown as World

test('a volume of haze lit by a lamp whose shadow shadows it', async (t) => {
  const page = await runExample('light-shafts-in-the-haze')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Light shafts in the haze')
  const world = worldOf(page)
  assert.equal(world.scene.sky.heightFog?.volumetric, true)
  assert.equal(world.volumetricFog.volumetricFogQuality, 'high')
  assert.equal(page.readout('Shadows in the fog'), 'on')
  await page.frames(15)
  assert.ok(
    page.gpu.computePipelines.some(({ label }) => /fog scatter/.test(String(label))),
    "the volume's light scattered cell by cell",
  )

  page.set('Haze density', 0.12)
  await page.frames(2)
  assert.equal(world.scene.sky.heightFog?.baseDensity, 0.12)

  page.press('Shadows in the fog')
  await page.frames(2)
  assert.equal(page.readout('Shadows in the fog'), 'off')
  page.press('Fog quality')
  await page.frames(2)
  assert.equal(world.volumetricFog.volumetricFogQuality, 'ultra')
  assert.equal(page.readout('Fog quality'), 'ultra')
  assert.deepEqual(page.errors, [])
})
