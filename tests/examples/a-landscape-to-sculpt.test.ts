// The landscape in its page, on the mock device: its components streamed round the eye and drawn
// at their levels of detail; the brushes sculpt the heights — the crate resting there lifted with
// the ground —, paint a layer the physics then reads, and cut a hole a ball falls through.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aimAt, median, runExample, sceneNode, type ExamplePage } from './page.ts'

type Land = {
  position: { x: number; z: number }
  surfaceAt(x: number, z: number): { name: string } | null
}

/** The terrain of the page's world: the node that answers `surfaceAt`. */
function landOf(page: ExamplePage): Land {
  let found: Land | undefined
  ;(
    page.worlds[0] as unknown as { scene: { traverse(each: (node: object) => void): void } }
  ).scene.traverse((node) => void ('surfaceAt' in node && (found = node as Land)))
  if (!found) throw new Error('no terrain in the scene')
  return found
}

/** A stroke of the brush `tool` held `frames` frames over the world point `at`. */
async function stroke(
  page: ExamplePage,
  tool: string,
  at: { x: number; y: number; z: number },
  frames: number,
) {
  page.set('Tool', tool)
  const { x, y } = aimAt(page, at)
  page.pointer('pointerdown', x, y)
  await page.frames(frames)
  page.pointer('pointerup', x, y)
}

/** The count of components the page says are loaded. */
const loaded = (page: ExamplePage) => Number.parseInt(page.readout('Loaded'), 10)

test('a sculpted landscape: streamed, levelled, raised under a crate, painted, holed under a ball', async (t) => {
  const page = await runExample('a-landscape-to-sculpt')
  t.after(() => page.close())
  const times = await page.frames(90)
  const near = loaded(page)
  assert.ok(
    near > 0 && near < 64,
    `the components near the eye are loaded, the far ones not (${near} of 64)`,
  )
  const levels = page.readout('Components by level').split(' · ').map(Number)
  assert.ok(
    levels.length > 1 && levels[0] > 0,
    `the nearest finest, the farther coarser (${levels.join(' · ')})`,
  )

  const crate = sceneNode(page, 'crate 0').position
  const rested = { x: crate.x, y: crate.y, z: crate.z }
  page.set('Radius', 5)
  page.set('Strength', 1)
  await stroke(page, 'raise', { x: rested.x, y: rested.y - 0.6, z: rested.z }, 20)
  await page.frames(60)
  assert.ok(
    crate.y > rested.y + 1,
    `the raised ground lifted the crate (${rested.y.toFixed(2)} → ${crate.y.toFixed(2)})`,
  )
  assert.ok(Math.hypot(crate.x - rested.x, crate.z - rested.z) < 1.5, 'carried up where it stood')

  const land = landOf(page)
  const local = { x: crate.x - land.position.x, z: crate.z - land.position.z }
  await stroke(page, 'rock', { x: crate.x, y: crate.y - 0.6, z: crate.z }, 30)
  assert.equal(
    land.surfaceAt(local.x, local.z)?.name,
    'rock',
    'the painted layer rules the ground the physics reads',
  )

  const ball = sceneNode(page, 'ball 0').position
  const before = ball.y
  page.set('Radius', 3)
  await stroke(page, 'hole', { x: ball.x, y: ball.y - 0.6, z: ball.z }, 2)
  await page.frames(90)
  assert.ok(
    ball.y < before - 3,
    `the ball fell through the hole cut under it (${before.toFixed(2)} → ${ball.y.toFixed(2)})`,
  )

  page.set('Loading range', 80)
  await page.frames(30)
  assert.ok(
    loaded(page) < near,
    `a shorter loading range lets the farther components go (${near} → ${loaded(page)})`,
  )
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
