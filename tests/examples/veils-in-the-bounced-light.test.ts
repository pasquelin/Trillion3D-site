// The see-through things in bounced light in their page, on the mock device: the panel writes the
// settings of the engine's volume and turns the bounce off.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test('the volume that lights see-through things is set from the panel', async (t) => {
  const page = await runExample('veils-in-the-bounced-light')
  t.after(() => page.close())
  await page.frames(3)
  const world = page.worlds[0] as unknown as {
    bounce: unknown
    translucentBounce: Record<string, unknown>
  }
  assert.equal(world.translucentBounce.translucentBounce, true)
  assert.equal(world.translucentBounce.translucentBounceGridPixelSize, 32)
  page.set('Cell size (px)', '16')
  page.set('Kept from the last image', 0.5)
  page.set('Light volume', false)
  await page.frames(3)
  assert.equal(world.translucentBounce.translucentBounceGridPixelSize, 16)
  assert.equal(world.translucentBounce.translucentBounceTemporalHistoryWeight, 0.5)
  assert.equal(world.translucentBounce.translucentBounce, false)
  page.set('Bounced light', false)
  assert.equal(world.bounce, false)
  assert.deepEqual(page.errors, [])
})
