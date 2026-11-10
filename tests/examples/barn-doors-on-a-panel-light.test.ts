// The panel light's barn doors in their page, on the mock device: the sliders write the doors'
// angle and length onto the engine's rectangle light — the beam's spread narrowing as they close
// or grow, none at all with no doors —, and the button shows the light's shape.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Lamp = { kind: string; barnDoorAngle: number; barnDoorLength: number }

/** The page's rectangle light. */
function panelOf(page: ExamplePage) {
  const { scene } = page.worlds[0] as unknown as {
    scene: { traverse(visit: (node: Lamp) => void): void }
  }
  let found: Lamp | undefined
  scene.traverse((node) => node.kind === 'rectArea' && (found = node))
  if (!found) throw new Error('no rectangle light')
  return found
}

const spread = (page: ExamplePage) => Number.parseInt(page.readout('Beam spread across'), 10)

test("the doors' angle and length shape the panel's beam", async (t) => {
  const page = await runExample('barn-doors-on-a-panel-light')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Barn doors on a panel light')
  const panel = panelOf(page)
  assert.deepEqual([panel.barnDoorAngle, panel.barnDoorLength], [45, 0.25])
  const opened = spread(page)

  page.set('Door angle (°)', 10)
  await page.frames(2)
  assert.equal(panel.barnDoorAngle, 10)
  assert.ok(
    spread(page) < opened,
    `closed toward the beam, it narrows (${opened}° → ${spread(page)}°)`,
  )
  const closed = spread(page)
  page.set('Door length (m)', 0.6)
  await page.frames(2)
  assert.equal(panel.barnDoorLength, 0.6)
  assert.ok(spread(page) < closed, 'longer doors narrow it more')
  page.set('Door length (m)', 0)
  await page.frames(2)
  assert.equal(spread(page), 180, 'no doors, no cut')

  assert.equal(page.readout('Shape shown'), '—')
  assert.deepEqual(page.errors, [])

  await t.test(
    "the button shows the light's shape",
    {
      todo: "waits for the engine's mock device: the light shape pass draws indexed (pass.drawIndexed)",
    },
    async () => {
      page.press("Show the light's shape")
      await page.frames(2)
      assert.equal(page.readout('Shape shown'), '✓')
      assert.deepEqual(page.errors, [])
    },
  )
})
