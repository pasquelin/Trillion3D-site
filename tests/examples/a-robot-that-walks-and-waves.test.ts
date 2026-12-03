// The robot's animation graph in its page, on the mock device: a state machine standing it still or
// walking and running it by the asked speed, its feet carrying it round its ring (root motion), and
// a greeting played once over its arm and head (a montage in a layer) while its legs walk on.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { median, runExample, sceneNode, type ExamplePage } from './page.ts'

/** The pace the page reads off the robot's move, m/s. */
const pace = (page: ExamplePage) => Number.parseFloat(page.readout('Pace'))

type Bone = {
  position: { clone(): { y: number } }
  getWorldPosition(into: { y: number }): { y: number }
}

/** How high Hero's right hand stands over the floor, m. */
const handHeight = (page: ExamplePage) => {
  const hand = sceneNode(page, 'RightHand') as unknown as Bone
  return hand.getWorldPosition(hand.position.clone()).y
}

test('the graph stands it, walks it and runs it by speed; its feet carry it; a greeting waves over the walk', async (t) => {
  const page = await runExample('a-robot-that-walks-and-waves')
  t.after(() => page.close())
  const times = await page.frames(120)
  assert.equal(page.readout('State'), 'walking or running', 'asked 0.8 m/s at the start, it walks')
  assert.ok(Math.abs(pace(page) - 0.8) < 0.15, `its steps carry it 0.8 m/s (${pace(page)})`)
  // Hero as the page loaded it: the node over its skeleton's root, in the world's scene.
  let robot = sceneNode(page, 'Root')
  while (robot.parent?.parent) robot = robot.parent
  const fromMiddle = Math.hypot(robot.position.x, robot.position.z)
  assert.ok(
    Math.abs(fromMiddle - 2.4) < 0.15,
    `it steers itself round the first ring (${fromMiddle})`,
  )

  page.set('Speed', 2.4)
  await page.frames(150)
  assert.ok(pace(page) > 2.2, `asked 2.4 m/s, it runs (${pace(page)})`)

  page.set('Speed', 0)
  await page.until(() => page.readout('State') === 'standing', 'the graph back to idle', 240)
  await page.frames(30)
  assert.ok(pace(page) < 0.05, `standing, it goes nowhere (${pace(page)})`)

  page.set('Speed', 0.8)
  page.set('Root motion', false)
  await page.frames(90)
  assert.equal(page.readout('State'), 'walking or running')
  assert.ok(pace(page) < 0.05, `without root motion it walks where it stands (${pace(page)})`)
  page.set('Root motion', true)

  const leg = sceneNode(page, 'LeftUpperLeg').rotation
  page.press('Greet')
  let raised = 0
  const swung = new Set<number>()
  for (let frame = 0; frame < 90; frame++) {
    await page.frames(1)
    raised = Math.max(raised, handHeight(page))
    swung.add(Math.round(leg.x * 10))
  }
  assert.ok(raised > 1.1, `the greeting raises its right hand (${raised.toFixed(2)} m)`)
  assert.ok(
    swung.size > 4,
    'its legs walk on under the greeting: the montage moves its arm and head alone',
  )
  await page.frames(120)
  assert.ok(
    handHeight(page) < 0.8,
    `the greeting over, the hand is the walk's again (${handHeight(page).toFixed(2)} m)`,
  )
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
