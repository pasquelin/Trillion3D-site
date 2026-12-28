// The two heads in their page, on the mock device: the world reads the strands its compiled scene
// carries, the panel sets how they are drawn, and the camera comes up to the head asked for.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test('the strands of the scene are on and set by the panel; the view goes to one head', async (t) => {
  const page = await runExample('hair-in-strands')
  t.after(() => page.close())
  await page.frames(5)
  const world = page.worlds[0] as unknown as {
    hairStrands: Record<string, unknown>
    controls: { target: { x: number } }
  }
  assert.equal(world.hairStrands.hairStrands, true)
  assert.match(page.readout('Strands, on the left'), /^9\D?588$/)
  assert.match(page.readout('Cards, on the right'), /^2\D?061$/)

  page.set('Shadow density', 5)
  page.set('Samples per pixel', '4')
  assert.equal(world.hairStrands.hairVoxelDensityScale, 5)
  assert.equal(world.hairStrands.hairVisibilitySamplesPerPixel, 4)
  page.set('Look at', 'strands')
  assert.ok(world.controls.target.x < 0, 'the strands stand on the left')
  await page.frames(5)
  page.set('Drawn', false)
  assert.equal(world.hairStrands.hairStrands, false)
  await page.frames(2)
  assert.deepEqual(page.errors, [])
})
