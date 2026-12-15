// The meadow in its page, on the mock device: Hero is handed to the character once its ground
// stands and the autopilot walks it; the foliage quality and the wind's sliders write the world's
// settings; a field of the blades grows a new grass in place of the old; the hour's presets move
// the sun; the camera's choices hand the view to the free camera and back; a rock and a deck of
// planks leave the grass under them to the engine (`grassUnder` left at its `'auto'`), a crate
// keeps it (`'keep'`), and the panel's switch grows the meadow again.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Xyz = { x: number; y: number; z: number }
type Placed = { grassUnder?: string; position: Xyz; geometry?: object }
type World = {
  controls: { kind: string; feet: Xyz }
  camera: { position: Xyz }
  wind: { windSpeed: number }
  scene: { traverse(each: (node: object) => void): void }
}

const worldOf = (page: ExamplePage) => page.worlds[0] as unknown as World

/** The meshes of the scene that say what the grass under them does (`grassUnder`). */
function standing(page: ExamplePage) {
  const found: Placed[] = []
  worldOf(page).scene.traverse(
    (node) => void ('grassUnder' in node && 'geometry' in node && found.push(node as Placed)),
  )
  return found
}

/** The grass nodes the scene holds: each the node of one `terrain.grass`. */
function grassNodes(page: ExamplePage) {
  const found: object[] = []
  worldOf(page).scene.traverse((node) => void ('grass' in node && node.grass && found.push(node)))
  return found
}

test('a meadow of blades: Hero walks it, the wind, the quality and the blades are set', async (t) => {
  const page = await runExample('a-meadow-in-the-wind')
  t.after(() => page.close())
  await page.frames(30)
  assert.equal(page.banner().title, 'A meadow in the wind')

  const world = worldOf(page)
  await page.until(() => world.controls.kind === 'character', 'Hero handed to the character', 600)
  assert.equal(page.readout('Walked by'), 'the autopilot')
  const start = { x: world.controls.feet.x, z: world.controls.feet.z }
  await page.until(
    () => Math.hypot(world.controls.feet.x - start.x, world.controls.feet.z - start.z) > 2,
    'the autopilot walking Hero',
    300,
  )

  assert.equal(page.readout('Grass density'), '40 %', 'the balanced foliage grows 40 %')
  page.set('Foliage quality', 'max')
  await page.until(() => page.readout('Grass density') === '100 %', 'the max foliage', 30)

  page.set('Speed (m/s)', 9)
  assert.equal(world.wind.windSpeed, 9, "the slider writes the world's wind")

  await page.until(() => grassNodes(page).length === 1, 'the meadow grown', 120)
  const first = grassNodes(page)[0]
  page.set('Tallest (m)', 1.2)
  await page.until(
    () => grassNodes(page).length === 1 && grassNodes(page)[0] !== first,
    'a new meadow in place of the old',
    120,
  )

  const objects = standing(page)
  assert.equal(objects.length, 3, 'a rock, a deck and a crate stand on the meadow')
  assert.deepEqual(
    objects.map((node) => node.grassUnder).sort(),
    ['auto', 'auto', 'keep'],
    'only the crate keeps its grass',
  )
  for (const node of objects)
    assert.ok(
      Math.hypot(node.position.x - world.controls.feet.x, node.position.z - world.controls.feet.z) <
        40,
      'near the start',
    )
  for (const on of [false, true]) {
    const before = grassNodes(page)[0]
    page.set('No grass under objects', on)
    await page.until(
      () => grassNodes(page).length === 1 && grassNodes(page)[0] !== before,
      'the meadow grown again',
      120,
    )
  }

  page.press('Noon')
  await page.frames(1)
  assert.equal(page.readout('Time'), '13:00')

  page.set('Camera', 'atGrass')
  assert.equal(world.controls.kind, 'fly', 'the free camera among the blades')
  page.set('Camera', 'fastFlight')
  await page.frames(2)
  const from = { ...world.camera.position }
  await page.frames(60)
  const flown = Math.hypot(world.camera.position.x - from.x, world.camera.position.z - from.z)
  assert.ok(flown > 20, `the fast flight sweeps on (${flown.toFixed(1)} m in 60 frames)`)
  page.set('Camera', 'hero')
  assert.equal(world.controls.kind, 'character', 'Hero again')
  assert.deepEqual(page.errors, [])
})
