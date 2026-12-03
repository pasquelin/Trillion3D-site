// The displaced cobbles in their page, on the mock device: the right slab's material names its
// height map and how far it moves, the tessellation dices it, the panel writes both, and the button
// turns the tessellation off and on.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type World = { tessellation: { tessellation: boolean; tessellationDicingRate: number } }

const worldOf = (page: ExamplePage) => page.worlds[0] as unknown as World

test('a slab displaced by its height map beside a flat one', async (t) => {
  const page = await runExample('displaced-by-a-map')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Displaced by a map')
  const world = worldOf(page)
  assert.equal(world.tessellation.tessellation, true)
  assert.equal(page.readout("Stones' height"), '8 cm')
  await page.frames(15)
  assert.ok(
    page.gpu.computePipelines.some(({ label }) => /^tessellation tessDice/.test(String(label))),
    'the displaced slab is diced into micro-triangles',
  )

  page.set("Stones' height (m)", 0.15)
  page.set('Micro-triangle size (px)', 4)
  await page.frames(2)
  assert.equal(page.readout("Stones' height"), '15 cm')
  assert.equal(world.tessellation.tessellationDicingRate, 4)

  page.press('Tessellation on or off')
  await page.frames(2)
  assert.equal(world.tessellation.tessellation, false)
  assert.equal(page.readout('Tessellation'), 'off')
  page.press('Tessellation on or off')
  await page.frames(5)
  assert.equal(page.readout('Tessellation'), 'on')
  assert.deepEqual(page.errors, [])
})
