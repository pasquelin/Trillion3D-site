// Forces, torques and spin in their page, on the mock device: a spin written whole rolls the ball
// away; the weeble knocked over rights itself on its low centre of mass; a thrust held on the
// crate lifts it, a torque spins the disc no faster than its cap, a force on the plank's end turns
// it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

/** A readout's number. */
const read = (page: ExamplePage, label: string) => Number.parseFloat(page.readout(label))

test('five bodies moved by a spin, a centre of mass, a force and a torque', async (t) => {
  const page = await runExample('forces-torques-and-spin')
  t.after(() => page.close())
  await page.frames(30)
  assert.equal(page.banner().title, 'Forces, torques and spin', 'the banner names the example')
  assert.match(
    page.banner().line,
    /Space: spin the ball/,
    'and says what to look at, with the keys',
  )
  assert.equal(read(page, 'Ball speed'), 0)

  page.press('Spin the ball')
  await page.until(() => read(page, 'Ball speed') > 1, 'the ball rolling away', 60)

  page.press('Knock the weeble')
  await page.until(() => read(page, 'Weeble tilt') > 20, 'the weeble knocked over', 60)
  await page.until(() => read(page, 'Weeble tilt') < 8, 'the weeble upright again', 300)

  await t.test(
    'a thrust lifts the crate, a torque spins the disc to its cap, a force turns the plank',
    { todo: 'waits for the engine: a force or a torque held on a body of a world at rest' },
    async () => {
      page.set('Thrust (× weight)', 1.5)
      await page.until(() => read(page, 'Crate height') > 1, 'the crate lifted', 120)
      page.set('Thrust (× weight)', 0)
      page.set('Torque (N·m)', 60)
      await page.until(() => read(page, 'Disc spin (turns)') > 0.9, 'the disc spinning', 300)
      await page.frames(60)
      assert.ok(read(page, 'Disc spin (turns)') <= 1.01, 'one turn a second at most')
      page.set("Push the plank's end", true)
      await page.until(() => read(page, 'Plank turned') > 15, 'the plank turned', 180)
    },
  )
  assert.deepEqual(page.errors, [])
})
