// The walking character's view modes in their page, on the mock device: the view steps from the
// lit image to the wireframe and to the lit image with its edges, the engine's diagnostic mode and
// mesh edges set as each says; the skeleton's lines are shown; and the lantern hung from a bone
// of the hand rides on the walk, then hangs from the other hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

type Diagnostic = { mode: string; meshEdges: unknown }

const diagnosticOf = (page: ExamplePage) =>
  (page.worlds[0] as unknown as { diagnostic: Diagnostic }).diagnostic

const height = (page: ExamplePage) => Number.parseFloat(page.readout('Lantern height'))

test('the wireframe, the edges, the bones and a socket on a walking character', async (t) => {
  const page = await runExample('wireframe-edges-and-bones')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Wireframe, edges and bones')
  assert.ok(Number(page.readout('Bones')) > 10, 'the skeleton read from the file')

  const views = []
  for (let n = 0; n < 3; n++) {
    page.press('Next view')
    await page.frames(2)
    const { mode, meshEdges } = diagnosticOf(page)
    views.push([page.readout('View'), mode, Boolean(meshEdges)])
  }
  assert.deepEqual(views, [
    ['wireframe', 'wireframe', false],
    ['lit, with its edges', 'beauty', true],
    ['lit', 'beauty', false],
  ])

  page.press('Show the bones')
  // The lantern swings with the hand: its height moves as the walk plays.
  const heights = new Set<string>()
  for (let n = 0; n < 40; n++) {
    await page.frames(1)
    heights.add(height(page).toFixed(2))
  }
  assert.ok(heights.size > 3, `the lantern rides on the walk (${[...heights].join(', ')})`)
  assert.equal(page.readout('Lantern in the'), 'right hand')
  page.press('The other hand')
  await page.frames(2)
  assert.equal(page.readout('Lantern in the'), 'left hand')
  assert.deepEqual(page.errors, [])
})
