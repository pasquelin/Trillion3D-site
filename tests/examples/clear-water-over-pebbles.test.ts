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

interface Pile {
  isInstancedMesh?: boolean
  castShadow: boolean
  geometry: { getAttribute(name: string): { array: Float32Array } }
}

test('the panel sets what the water absorbs and scatters; a kind of water sets it all', async (t) => {
  const page = await runExample('clear-water-over-pebbles')
  t.after(() => page.close())
  await page.frames(3)
  // Each place of a pebble has one normal, on the seam of its sphere too.
  const shapes = new Set(
    page.worlds[0].scene.children
      .map((node) => node as unknown as Pile)
      // The grass is laid in instances too, and casts no shadow.
      .filter((node) => node.isInstancedMesh && node.castShadow)
      .map((pile) => pile.geometry),
  )
  assert.equal(shapes.size, 5)
  for (const shape of shapes) {
    const [points, normals] = ['position', 'normal'].map((name) => shape.getAttribute(name).array)
    const met = new Map<string, number[]>()
    for (let k = 0; k < points.length; k += 3) {
      const place = [0, 1, 2].map((c) => Math.round(points[k + c] * 1e4)).join()
      const normal = [0, 1, 2].map((c) => normals[k + c]),
        first = met.get(place)
      if (first) normal.forEach((each, c) => assert.ok(Math.abs(each - first[c]) < 1e-5, place))
      else met.set(place, normal)
    }
    assert.ok(met.size < points.length / 3, 'the sphere has a seam')
  }

  const water = sceneNode(page, 'water') as Water
  const set = (name: string) => water.material.graph.values.get(name) as number[]
  assert.equal(page.readout('Pebbles laid'), '295,983')

  const clear = set('absorption')
  assert.ok(
    clear[0] > clear[1] && clear[1] > clear[2] * 0.5,
    'a mountain stream takes the red first',
  )
  const far = parseFloat(page.readout('Sight through the water'))
  page.set('Strength (per m)', 1.8)
  set('absorption').forEach((each, k) => assert.ok(Math.abs(each - clear[k] * 2) < 1e-6))
  assert.ok(parseFloat(page.readout('Sight through the water')) < far, 'one sees less far')

  const scattered = set('scattering')[0]
  page.set('Kind of water', 'flood')
  assert.ok(set('scattering')[0] > scattered * 50, 'a flood is cloudy')
  assert.ok(parseFloat(page.readout('Sight through the water')) < 1)

  const thin = () => (page.worlds[0] as unknown as { thinWater: Record<string, unknown> }).thinWater
  assert.ok(thin().thinWaterRipples && thin().thinWaterCaustics)
  page.set('Fine ripples', false)
  page.set('Sunlight on the bed', false)
  assert.ok(!thin().thinWaterRipples && !thin().thinWaterCaustics)

  page.set('Water', false)
  // No frame past the first three: the mock device places the 388,000 instances one by one, minutes a
  // frame, and what the panel writes is read above without one.
  assert.equal(water.visible, false)
  assert.deepEqual(page.errors, [])
})
