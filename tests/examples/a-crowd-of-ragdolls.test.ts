// A crowd of twenty-four active ragdolls in its page, on the mock device: the physics simulates the
// eight nearest the eye (`world.budget.physics.ragdolls`) within the simulation range, their discs
// green, and lets the others go; walking the eye along the crowd hands the simulation to those it
// nears; a range shorter than the nearest lets every one go; a knock fells simulated ones alone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode, type ExamplePage, type SceneNode } from './page.ts'

/** The mannequins of the page, and the colour of the disc under a simulated one. */
const COUNT = 24,
  SIMULATED = '3fa36b'

type Spot = SceneNode & { material: { color: { getHexString(): string } } }

/** Each mannequin: whether its disc says it is simulated, and its hips' distance to the eye. */
function crowd(page: ExamplePage) {
  const eye = (page.worlds[0] as unknown as { camera: { position: SceneNode['position'] } }).camera
    .position
  return Array.from({ length: COUNT }, (_, i) => {
    const spot = sceneNode(page, `spot ${i}`) as Spot
    const { x, z } = spot.position
    return {
      simulated: spot.material.color.getHexString() === SIMULATED,
      distance: Math.hypot(x - eye.x, 0.95 - eye.y, z - eye.z),
    }
  })
}

/** The ranks of the simulated mannequins, having checked that they are the nearest the eye. */
function nearestSimulated(page: ExamplePage) {
  const all = crowd(page)
  const simulated = all.filter((each) => each.simulated).map((each) => each.distance)
  const letGo = all.filter((each) => !each.simulated).map((each) => each.distance)
  assert.equal(simulated.length, 8, 'the budget: eight simulated')
  // Measured from each one's spot: a simulated one may have stepped or fallen a metre off it.
  assert.ok(
    Math.max(...simulated) <= Math.min(...letGo) + 1,
    `the nearest are simulated (farthest simulated ${Math.max(...simulated).toFixed(2)} m, nearest let go ${Math.min(...letGo).toFixed(2)} m)`,
  )
  return all.flatMap((each, i) => (each.simulated ? [i] : []))
}

test('the eight nearest the eye are simulated, the others let go, the walk hands them on', async (t) => {
  const page = await runExample('a-crowd-of-ragdolls')
  t.after(() => page.close())
  await page.frames(30)
  assert.equal(page.readout('Ragdolls'), '24')
  assert.equal(page.readout('Simulated at most'), '8')
  assert.equal(page.readout('Simulated'), '8')
  assert.equal(page.readout('Let go'), '16')
  const first = nearestSimulated(page)

  // The eye at the crowd's other end: the simulation follows it.
  for (let k = 0; k < 6; k++) page.press('Walk right')
  await page.frames(90)
  const then = nearestSimulated(page)
  assert.ok(
    then.filter((rank) => first.includes(rank)).length < 4,
    `others simulated now (${first} then ${then})`,
  )

  // A range shorter than the nearest mannequin: every one let go.
  page.set('Simulation range (m)', 3)
  await page.frames(10)
  assert.equal(page.readout('Simulated'), '0')
  assert.equal(page.readout('Let go'), '24')
  assert.deepEqual(page.errors, [])

  // In range again, a knock: only the simulated fall, the let-go ones stand on their clip; then up.
  page.set('Simulation range (m)', 40)
  await page.frames(30)
  await t.test(
    'a knock fells the simulated ones alone, and they get back up',
    { todo: 'waits for the engine lot 1286-skinned-no-static-collider' },
    async () => {
      assert.equal(page.readout('Fallen'), '0', 'all on their feet')
      page.press('Knock them all')
      let most = 0
      await page.until(
        () => (most = Math.max(most, Number(page.readout('Fallen')))) >= 4,
        'half the simulated ones down',
        240,
      )
      assert.ok(most <= 8, `only simulated ones fall (${most})`)
      await page.until(() => page.readout('Fallen') === '0', 'every one up again', 1200)
      assert.deepEqual(page.errors, [])
    },
  )
})
