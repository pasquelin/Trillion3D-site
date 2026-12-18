// The meadow in its page, on the mock device: Hero is handed to the character once its ground
// stands and the autopilot walks it; the foliage quality and the wind's sliders write the world's
// settings; a field of the blades changes the meadow live (`setVariety`), nothing grown again; the
// hour's presets move the sun; the camera's choices hand the view to the free camera and back; a
// rock and a deck of planks leave the grass under them to the engine (`grassUnder` left at its
// `'auto'`), a crate keeps it (`'keep'`), and the panel's switch changes the meadow's
// `clearUnderObjects`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode, type ExamplePage, type SceneNode } from './page.ts'

type Xyz = { x: number; y: number; z: number }
type World = {
  controls: { kind: string; feet: Xyz }
  camera: { position: Xyz }
  wind: { windSpeed: number }
  scene: { traverse(each: (node: object) => void): void }
}

const worldOf = (page: ExamplePage) => page.worlds[0] as unknown as World

/** The scene's nodes that pass `test`. */
function nodesWhere<Node extends object>(page: ExamplePage, test: (node: object) => boolean) {
  const found: Node[] = []
  worldOf(page).scene.traverse((node) => void (test(node) && found.push(node as Node)))
  return found
}

/** The grass nodes the scene holds: each the node of one `terrain.grass`. */
const grassNodes = (page: ExamplePage) =>
  nodesWhere<GrassNode>(page, (node) => 'grass' in node && !!node.grass)

/** A grass's node and the part of its grass the page calls (`TerrainGrass`). */
type GrassNode = { grass: { setVariety(index: number, changes: object): void } }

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
  // Each change the page asks of the meadow, heard on its grass.
  const [meadow] = grassNodes(page),
    { grass } = meadow!,
    asked: [number, object][] = []
  const setVariety = grass.setVariety.bind(grass)
  grass.setVariety = (index, changes) => (asked.push([index, changes]), setVariety(index, changes))
  for (const [label, value, changes] of [
    ['Tallest (m)', 1.2, { blades: { height: [0.3, 1.2] } }],
    ['Stays laid (s)', 4, { blades: { trampleHold: 4 } }],
    ['Wake gone by (s)', 7, { blades: { trampleDuration: 7 } }],
    ['Laid down to', 0.5, { blades: { trampleDepth: 0.5 } }],
    ['Lawn and paths kept short', false, { blades: { heightLayer: undefined } }],
    // A start past the end goes as it is: the engine cuts the blades sharp at the end.
    ['Thinning from (m)', 250, { startCullDistance: 250 }],
  ] as const) {
    page.set(label, value)
    assert.deepEqual(asked.pop(), [0, changes], `${label} changes the meadow live`)
  }

  const [rock, deck, crate] = ['rock', 'deck', 'crate'].map(
    (name) => sceneNode(page, name) as SceneNode & { grassUnder?: string },
  )
  assert.equal(rock.grassUnder, 'auto', 'the rock leaves its grass to the engine')
  assert.equal(deck.grassUnder, 'auto', 'the deck leaves its grass to the engine')
  assert.equal(crate.grassUnder, 'keep', 'the crate keeps its grass')
  const posts = nodesWhere<{ grassUnder?: string }>(
    page,
    (node) => 'name' in node && node.name === 'deck-post',
  )
  assert.equal(posts.length, 6, 'the deck stands on six posts')
  assert.ok(
    posts.every((post) => post.grassUnder === 'auto'),
    'the posts leave their grass to the engine',
  )
  for (const node of [rock, deck, crate])
    assert.ok(
      Math.hypot(node.position.x - start.x, node.position.z - start.z) < 40,
      'near the start',
    )
  for (const on of [false, true]) {
    page.set('No grass under objects', on)
    assert.deepEqual(asked.pop(), [0, { clearUnderObjects: on }], 'the switch changes the meadow')
  }
  await page.frames(2)
  assert.deepEqual(grassNodes(page), [meadow], 'nothing grown again')

  page.press('Noon')
  await page.frames(1)
  assert.equal(page.readout('Time'), '13:00')

  page.set('Camera', 'atGrass')
  assert.equal(world.controls.kind, 'fly', 'the free camera among the blades')
  page.set('Camera', 'fastFlight')
  await page.frames(2)
  // Read by name: a vector's x, y and z are its class's, which a spread leaves behind.
  const from = { x: world.camera.position.x, z: world.camera.position.z }
  await page.frames(60)
  const flown = Math.hypot(world.camera.position.x - from.x, world.camera.position.z - from.z)
  assert.ok(flown > 20, `the fast flight sweeps on (${flown.toFixed(1)} m in 60 frames)`)
  page.set('Camera', 'hero')
  assert.equal(world.controls.kind, 'character', 'Hero again')
  assert.deepEqual(page.errors, [])
})
