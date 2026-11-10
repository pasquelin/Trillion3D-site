// The ragdoll hit by a car, in its page on the mock device: the car parks 16 m down its lane and,
// driven, runs at the mannequin; it strikes it, the mannequin falls, the car drives past and
// brakes; Reset parks it back at its start.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode } from './page.ts'

test('a car driven down its lane into a standing ragdoll', async (t) => {
  const page = await runExample('a-ragdoll-hit-by-a-car')
  t.after(() => page.close())
  await page.frames(30)
  const car = sceneNode(page, 'car')
  assert.ok(Math.abs(car.position.z + 16) < 0.5, `parked 16 m down the lane (${car.position.z})`)
  assert.equal(page.readout('Car speed'), '0 km/h')

  page.press('Drive')
  await page.until(() => car.position.z > -6, 'the car down its lane', 300)
  assert.notEqual(page.readout('Car speed'), '0 km/h')
  await t.test(
    'it strikes the mannequin, which falls, and drives past to a stop',
    { todo: 'waits for the engine lot 1286-skinned-no-static-collider' },
    async () => {
      await page.until(() => /fallen/.test(page.readout('Events')), 'fallen', 240)
      await page.until(() => car.position.z > 4, 'the car past where it stood', 300)
      await page.until(() => page.readout('Car speed') === '0 km/h', 'the car stopped', 600)
      assert.ok(car.position.z < 20, `braked short of the wall (${car.position.z})`)
    },
  )

  page.press('Reset')
  await page.frames(30)
  assert.ok(Math.abs(car.position.z + 16) < 0.5, `parked back (${car.position.z})`)
  assert.deepEqual(page.errors, [])
})
