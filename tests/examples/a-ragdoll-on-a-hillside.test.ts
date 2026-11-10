// The ragdoll on a hillside, in its page on the mock device: the terrain's slope is solid where it
// is drawn, and written again whole when the slope changes; its ground turns from grass to ice; the
// mannequin, shoved downhill, tumbles down the slope and comes to rest farther on ice than on grass.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Xyz = { x: number; y: number; z: number }
type Vector = Xyz & { clone(): Vector; set(x: number, y: number, z: number): Vector }
type World = {
  camera: { position: Vector }
  raycast(ray: unknown, options: { exact: boolean }): Promise<{ point: Xyz } | null>
}

/** The height of the terrain's collision beside the mannequin's spot, as the physics meets it. */
async function groundBeside(page: ExamplePage) {
  const world = page.worlds[0] as unknown as World
  const { position } = world.camera
  const ray = {
    isRay: true,
    origin: position.clone().set(-4, 50, 3),
    direction: position.clone().set(0, -1, 0),
  }
  const hit = await world.raycast(ray, { exact: true })
  assert.ok(hit, 'the terrain is solid below the spot')
  return hit.point.y
}

/** Metres the mannequin came down the slope once shoved and at rest. */
async function slide(page: ExamplePage) {
  page.press('Back to its spot')
  await page.frames(60)
  page.press('Shove downhill')
  await page.until(() => page.readout('State') === 'falling', 'fallen', 240)
  await page.until(() => page.readout('State') !== 'falling', 'at rest', 900)
  return Number.parseFloat(page.readout('Down the slope'))
}

test('a hillside of the terrain, its slope and its ground changed live', async (t) => {
  const page = await runExample('a-ragdoll-on-a-hillside')
  t.after(() => page.close())
  await page.frames(30)
  assert.equal(page.readout('Ground under it'), 'grass')
  const steep = await groundBeside(page)
  assert.ok(steep > 4, `28° high on the slope (${steep.toFixed(2)} m)`)

  page.set('Ground', 'ice')
  await page.frames(5)
  assert.equal(page.readout('Ground under it'), 'ice')

  // A gentler slope: the whole hillside written again, solid at once.
  page.set('Slope (°)', 10)
  await page.frames(10)
  const gentle = await groundBeside(page)
  assert.ok(gentle < 2, `10° lower on the slope (${gentle.toFixed(2)} m)`)
  assert.equal(page.readout('Down the slope'), '0 m', 'the mannequin set back on its spot')

  page.set('Slope (°)', 28)
  await t.test(
    'shoved downhill it tumbles, farther on ice than on grass',
    { todo: 'waits for the engine lot 1286-skinned-no-static-collider' },
    async () => {
      page.set('Ground', 'grass')
      const onGrass = await slide(page)
      assert.ok(onGrass > 1.5, `down the slope on grass (${onGrass} m)`)
      page.set('Ground', 'ice')
      const onIce = await slide(page)
      assert.ok(onIce > onGrass + 1, `farther on ice (${onIce} m, ${onGrass} m on grass)`)
    },
  )
  assert.deepEqual(page.errors, [])
})
