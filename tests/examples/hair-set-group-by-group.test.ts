// The three heads in their page, on the mock device: the world draws the strands of the compiled
// scene, the two switches set the world's own settings, which a group follows where the compile job
// names nothing for it, and the camera goes to the head asked for.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test('the switches set the world, and the view goes to the head asked for', async (t) => {
  const page = await runExample('hair-set-group-by-group')
  t.after(() => page.close())
  await page.frames(5)
  const world = page.worlds[0] as unknown as {
    hairStrands: Record<string, unknown>
    controls: { target: { x: number } }
  }
  assert.equal(world.hairStrands.hairStrands, true)
  assert.notEqual(page.readout('Strands'), '')
  page.set('Stable width', true)
  assert.equal(world.hairStrands.hairStableRasterization, true)
  assert.equal(world.hairStrands.hairScatterSceneLighting, false)
  page.set('Light of the skin', true)
  assert.equal(world.hairStrands.hairScatterSceneLighting, true)
  assert.equal(world.hairStrands.hairStrands, true, 'the strands stay on')
  page.set('Look at', 'left')
  assert.ok(world.controls.target.x < 0)
  await page.frames(2)
  assert.deepEqual(page.errors, [])
})
