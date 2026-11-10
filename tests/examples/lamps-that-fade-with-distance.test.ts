// The row of lamps in its page, on the mock device: every lamp takes the panel's draw distance and
// fade range, the button cuts them whole at their distance and fades them again, and the walk moves
// the eye down the row.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Lamp = { kind: string; maxDrawDistance: number; maxDistanceFadeRange: number }

function lampsOf(page: ExamplePage) {
  const { scene } = page.worlds[0] as unknown as {
    scene: { traverse(visit: (node: Lamp) => void): void }
  }
  const lamps: Lamp[] = []
  scene.traverse((node) => node.kind === 'point' && lamps.push(node))
  return lamps
}

test('lamps left out past their draw distance, faded over the metres before it', async (t) => {
  const page = await runExample('lamps-that-fade-with-distance')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Lamps that fade with distance')
  const lamps = lampsOf(page)
  assert.equal(lamps.length, 16)
  assert.ok(lamps.every((lamp) => lamp.maxDrawDistance === 30 && lamp.maxDistanceFadeRange === 12))
  assert.equal(page.readout('Each lamp drawn until'), '18 → 30 m')

  page.set('Draw distance (m)', 50)
  page.set('Fade over (m)', 20)
  await page.frames(2)
  assert.equal(page.readout('Each lamp drawn until'), '30 → 50 m')
  page.press('Fade or cut')
  await page.frames(2)
  assert.ok(
    lamps.every((lamp) => lamp.maxDistanceFadeRange === 0),
    'cut whole',
  )
  assert.equal(page.readout('Each lamp drawn until'), '50 m')

  const { camera } = page.worlds[0] as unknown as { camera: { position: { z: number } } }
  const from = camera.position.z
  page.set('Walk down the row (m)', 40)
  await page.frames(2)
  assert.equal(from - camera.position.z, 40)
  assert.deepEqual(page.errors, [])
})
