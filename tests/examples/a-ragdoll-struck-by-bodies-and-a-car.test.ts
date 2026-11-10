// The ragdoll struck by bodies and a car, in its page on the mock device: a ball thrown at its
// chest strikes it and it steps or falls; the car, driven, runs down its lane past where the
// mannequin stood, strikes it, brakes, and parks back at its start.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode } from './page.ts'

/** What the engine owes these pages before their blows can be proved. */
const WAITS =
  'waits for the engine: lot 1286-skinned-no-static-collider, a contact naming the ragdoll’s model, a launch velocity kept'

test('a thrown ball and a driven car strike the mannequin', async (t) => {
  const page = await runExample('a-ragdoll-struck-by-bodies-and-a-car')
  t.after(() => page.close())
  await page.frames(30)
  const car = sceneNode(page, 'car')
  const start = car.position.z
  assert.ok(Math.abs(start + 16) < 0.5, `the car parked 16 m back (${start})`)

  await t.test(
    'a ball thrown at its chest strikes it, and it steps or falls',
    { todo: WAITS },
    async () => {
      page.set('Mass (kg)', 40)
      page.press('Throw')
      await page.until(
        () => page.readout('Struck by').startsWith('a ball'),
        'the ball strikes it',
        60,
      )
      await page.until(
        () => /stumbled|lost its balance/.test(page.readout('Events')),
        'a step, or its balance lost',
        120,
      )
    },
  )

  // Driven, the car runs down its lane at the mannequin, strikes it, drives on past where it stood
  // and brakes to a stop.
  page.press('Drive the car')
  await page.until(() => car.position.z > -6, 'the car down its lane', 300)
  await t.test(
    'the car strikes it, it falls, and the car drives past',
    { todo: WAITS },
    async () => {
      await page.until(() => /^the car/.test(page.readout('Struck by')), 'the car strikes it', 120)
      await page.until(() => /fallen/.test(page.readout('Events')), 'fallen', 240)
      await page.until(() => car.position.z > 4, 'the car past where it stood', 300)
      let last = car.position.z
      await page.until(
        () => {
          const still = Math.abs(car.position.z - last) < 1e-3
          last = car.position.z
          return still
        },
        'the car stopped',
        600,
      )
      assert.ok(car.position.z < 14, `braked short of the floor's edge (${car.position.z})`)
    },
  )

  // Back at its start, and still.
  page.press('Car back')
  await page.frames(30)
  assert.ok(Math.abs(car.position.z + 16) < 0.5, `parked back (${car.position.z})`)
  assert.deepEqual(page.errors, [])
})
