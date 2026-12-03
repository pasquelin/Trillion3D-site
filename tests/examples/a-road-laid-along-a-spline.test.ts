// The road laid along a spline in its page, on the mock device: one segment between each two of
// its four points; a ball dropped over the hump lands on the road and rolls off its top — the
// segments are bodies —; a point moved, banked or widened lays the road again; tiled or
// stretched.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Spline = {
  isSplineMesh?: boolean
  points: { position: number[]; roll?: number; width?: number }[]
  tile: boolean
}

function roadOf(page: ExamplePage) {
  const { scene } = page.worlds[0] as unknown as {
    scene: { children: (Spline & { segments?: unknown[] })[] }
  }
  const road = scene.children.find((node) => node.segments)
  if (!road) throw new Error('no spline mesh')
  return road
}

const height = (page: ExamplePage) => Number.parseFloat(page.readout("Last ball's height"))

test('a road bent through its points, solid, laid again as they move', async (t) => {
  const page = await runExample('a-road-laid-along-a-spline')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'A road laid along a spline')
  assert.equal(page.readout('Segments'), '3')
  const road = roadOf(page)

  page.press('Drop a ball')
  await page.frames(90)
  const landed = height(page)
  assert.ok(landed > 0.5, `the ball stands on the road's hump, not the floor (${landed} m)`)
  await page.until(() => height(page) < landed - 0.3, 'the ball rolling down the road', 300)

  page.set('Bend (m)', 3)
  page.set('Bank (°)', 20)
  page.set('Width at the end (m)', 5)
  await page.frames(2)
  assert.deepEqual(road.points[1].position, [-3, 0.06, 3])
  assert.ok(Math.abs((road.points[2].roll ?? 0) - (20 * Math.PI) / 180) < 1e-9)
  assert.equal(road.points[3].width, 5)

  assert.equal(page.readout('Laid'), 'tile after tile')
  page.press('Tiled or stretched')
  await page.frames(2)
  assert.equal(road.tile, false)
  assert.equal(page.readout('Laid'), 'one tile a segment, stretched')
  assert.deepEqual(page.errors, [])
})
