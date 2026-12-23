// The stream in its page, on the mock device: the sheet is a body of water to the engine, the panel
// writes what it absorbs and scatters into the graph's parameters, a kind of water sets them all,
// and the water can be taken away.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode, type SceneNode } from './page.ts'

interface Water extends SceneNode {
  visible: boolean
  material: { graph: { values: Map<string, unknown> } }
}

test('the panel sets what the water absorbs and scatters; a kind of water sets it all', async (t) => {
  const page = await runExample('clear-water-over-pebbles')
  t.after(() => page.close())
  await page.frames(3)
  const water = sceneNode(page, 'water') as Water
  const set = (name: string) => water.material.graph.values.get(name) as number[]
  assert.equal(page.readout('Pebbles laid'), '12006')

  const clear = set('absorption')
  assert.ok(
    clear[0] > clear[1] && clear[1] > clear[2] * 0.5,
    'a mountain stream takes the red first',
  )
  const far = parseFloat(page.readout('Sight through the water'))
  page.set('Strength', 2.4)
  set('absorption').forEach((each, k) => assert.ok(Math.abs(each - clear[k] * 2) < 1e-6))
  assert.ok(parseFloat(page.readout('Sight through the water')) < far, 'one sees less far')

  const scattered = set('scattering')[0]
  page.set('Kind of water', 'flood')
  await page.frames(2)
  assert.ok(set('scattering')[0] > scattered * 50, 'a flood is cloudy')
  assert.ok(parseFloat(page.readout('Sight through the water')) < 1)

  page.set('Water', false)
  assert.equal(water.visible, false)
  await page.frames(2)
  assert.deepEqual(page.errors, [])
})
