// The stream in its page, on the mock device: stones that stand alone by the camera hand over to
// plates of joined stones with no line between, the sheet is a body of water to the engine, the panel
// writes what it absorbs and scatters into the graph's parameters, and a kind of water sets them all.
import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { runExample, sceneNode, type SceneNode } from './page.ts'

interface Water extends SceneNode {
  visible: boolean
  material: { graph: { values: Map<string, unknown> } }
}

interface Pile {
  isInstancedMesh?: boolean
  castShadow: boolean
  count: number
  instanceMatrix: { array: Float32Array }
  geometry: {
    index: { array: ArrayLike<number> }
    getAttribute(name: string): { array: Float32Array } | undefined
  }
}

let page: Awaited<ReturnType<typeof runExample>>
let piles: Pile[]
const ofPlates = (pile: Pile) => !!pile.geometry.getAttribute('color')
/** How far each copy of `pile` stands from the point the camera looks at, along the ground. */
const distances = ({ instanceMatrix: { array }, count }: Pile) =>
  Array.from({ length: count }, (_, k) =>
    Math.hypot(array[k * 16 + 12] + 0.6, array[k * 16 + 14] + 1.8),
  )

before(async () => {
  page = await runExample('clear-water-over-pebbles')
  piles = page.worlds[0].scene.children
    .map((node) => node as unknown as Pile)
    .filter((node) => node.isInstancedMesh)
})
after(() => page.close())

test('each place of a stone has one normal, on the seam of its sphere too', () => {
  const shapes = piles
    .filter((pile) => pile.castShadow && !ofPlates(pile))
    .map((pile) => pile.geometry)
  assert.equal(shapes.length, 10, 'five shapes of pebbles, five of boulders')
  for (const shape of shapes) {
    const [points, normals] = ['position', 'normal'].map((name) => shape.getAttribute(name)!.array)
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
})

test('the stones that stand alone thin out where the plates take over, and the plates reach the end', () => {
  const alone = piles
    .filter((pile) => pile.castShadow && !ofPlates(pile) && pile.count > 100)
    .flatMap(distances)
  const plates = piles.filter(ofPlates).flatMap(distances)
  const within = (list: number[], from: number, to: number) =>
    list.filter((far) => far >= from && far < to).length
  assert.equal(within(alone, 12, Infinity), 0)
  assert.ok(within(alone, 6, 8) > within(alone, 8, 10))
  assert.ok(within(alone, 8, 10) > within(alone, 10, 12), 'they thin out')
  assert.ok(within(alone, 10, 12) > 0)
  for (let far = 0; far < 100; far += 5) assert.ok(within(plates, far, far + 5) > 0, `${far} m`)
})

test('the scene stays light: 25 million triangles before any is thinned, 0.4 million of grass', () => {
  const triangles = (some: Pile[]) =>
    some.reduce((sum, { geometry, count }) => sum + (geometry.index.array.length / 3) * count, 0)
  assert.ok(triangles(piles) < 25e6, `${triangles(piles)}`)
  assert.ok(triangles(piles.filter((pile) => !pile.castShadow)) < 4e5)
})

test('the panel sets what the water absorbs and scatters; a kind of water sets it all', async () => {
  await page.frames(2)
  const water = sceneNode(page, 'water') as Water
  const set = (name: string) => water.material.graph.values.get(name) as number[]
  assert.notEqual(page.readout('Pebbles laid'), '')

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
  page.set('Fine ripples', 'plain')
  assert.ok(thin().thinWaterRipples && !thin().thinWaterCaustics)
  page.set('Fine ripples', 'none')
  assert.ok(!thin().thinWaterRipples && !thin().thinWaterCaustics)

  page.set('Water', false)
  assert.equal(water.visible, false)
  await page.frames(1)
  assert.deepEqual(page.errors, [])
})
