// The fireflies in their page, on the mock device: the page hands the world one light for each firefly
// shown, where its dot is, at every frame, and an empty list when the lights are off.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Light {
  position: number[]
  radius: number
  color: number[]
  exponent: number
  lightId: { localId: number }
}
interface Night {
  scene: {
    children: {
      isInstancedMesh?: boolean
      count: number
      instanceMatrix: { array: Float32Array }
    }[]
  }
  setSimpleLights(lights: readonly Light[]): void
}

test('each firefly shown hands over one light, where its dot is', async (t) => {
  const page = await runExample('fireflies-that-light-the-stones')
  t.after(() => page.close())
  const world = page.worlds[0] as unknown as Night,
    hand = world.setSimpleLights.bind(world)
  let handed: Light[] = [],
    times = 0
  world.setSimpleLights = (lights) => {
    handed = structuredClone([...lights])
    hand(lights)
    times++
  }
  await page.frames(3)
  const dots = world.scene.children.find((node) => node.isInstancedMesh)!
  assert.equal(handed.length, 400)
  assert.equal(new Set(handed.map(({ lightId }) => lightId.localId)).size, 400)
  for (const [k, { position, color }] of handed.entries()) {
    for (let axis = 0; axis < 3; axis++)
      assert.ok(Math.abs(position[axis] - dots.instanceMatrix.array[k * 16 + 12 + axis]) < 1e-5)
    assert.ok(color[1] > color[2], 'a green light')
  }

  const before = handed[0].position
  page.set('Fireflies', 50)
  page.set('Reach (m)', 3)
  page.set('Soft edge', 4)
  page.set('Colour', 'blue')
  await page.frames(2)
  assert.equal(handed.length, 50)
  assert.equal(dots.count, 50, 'as many dots as lights')
  assert.ok(handed.every(({ radius, exponent }) => radius === 3 && exponent === 4))
  assert.ok(handed.every(({ color }) => color[2] > color[0]))
  assert.notDeepEqual(handed[0].position, before, 'they fly')

  page.set('Fly', false)
  await page.frames(2)
  times = 0
  await page.frames(3)
  assert.equal(times, 0, 'held still, they keep the lights handed over')

  page.set('Lights', false)
  await page.frames(1)
  assert.equal(times, 1, 'a setting hands them again')
  assert.deepEqual(handed, [])
  assert.equal(page.readout('Lights handed over'), '0')
  assert.deepEqual(page.errors, [])
})
