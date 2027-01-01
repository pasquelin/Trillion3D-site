// The sky's occlusion in its page, on the mock device: the bounce is off, as the occlusion asks,
// and the panel writes the world's settings and those of the sky light.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test("the sky's occlusion is set on the world and on its sky light", async (t) => {
  const page = await runExample('shade-under-a-portico')
  t.after(() => page.close())
  await page.frames(3)
  const world = page.worlds[0] as unknown as {
    bounce: unknown
    fieldSkyOcclusion: { fieldSkyOcclusion: boolean; fieldSkyOcclusionQuality: number }
    scene: { sky: { skyLight: { occlusionMaxDistance: number; minOcclusion: number } } }
  }
  assert.equal(world.bounce, false)
  assert.equal(world.fieldSkyOcclusion.fieldSkyOcclusion, true)
  assert.equal(world.fieldSkyOcclusion.fieldSkyOcclusionQuality, 2)
  assert.equal(world.scene.sky.skyLight.occlusionMaxDistance, 1000, 'ten metres, in centimetres')
  page.set('Method', 'medium')
  assert.equal(world.fieldSkyOcclusion.fieldSkyOcclusionQuality, 1)
  page.set('Reach (m)', 20)
  page.set('Least light', 0.3)
  assert.equal(world.scene.sky.skyLight.occlusionMaxDistance, 2000)
  assert.equal(world.scene.sky.skyLight.minOcclusion, 0.3)
  page.set('Sky occlusion', false)
  await page.frames(3)
  assert.equal(world.fieldSkyOcclusion.fieldSkyOcclusion, false)
  assert.deepEqual(page.errors, [])
})
