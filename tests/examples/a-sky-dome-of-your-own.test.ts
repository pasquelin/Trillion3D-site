// The painted sky in its page, on the mock device: the dome wears a sky material, the sky light
// is the real-time one, and each time of day paints the picture again and sends it up.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

type Dome = { material: { sky?: boolean; side?: string } }

test('a dome wearing a sky material painted for each time of day', async (t) => {
  const page = await runExample('a-sky-dome-of-your-own')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'A sky dome of your own')
  const { scene } = page.worlds[0] as unknown as {
    scene: { children: Dome[]; sky: { skyLight?: unknown } }
  }
  assert.ok(
    scene.children.some((node) => node.material?.sky === true),
    'a sky material worn',
  )
  assert.ok(scene.sky.skyLight, 'the real-time sky light')
  assert.equal(page.readout('Time of day'), 'dawn')

  const times = []
  for (let n = 0; n < 3; n++) {
    const sent = page.gpu.textureWrites.length
    page.press('Next time of day')
    await page.frames(3)
    times.push(page.readout('Time of day'))
    assert.ok(
      page.gpu.textureWrites
        .slice(sent)
        .some(({ size }) => (size as GPUExtent3DDict).width === 256),
      'the picture painted again goes up',
    )
  }
  assert.deepEqual(times, ['noon', 'dusk', 'dawn'])
  assert.deepEqual(page.errors, [])
})
