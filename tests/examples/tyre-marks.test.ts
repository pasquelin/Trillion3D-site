// The tyre marks in their page, on the mock device: the autopilot drives the car off the sand onto
// the road, its tyres marking the ground as it goes; the button clears the marks, the switch stops
// the tyres, and the panel writes the world's settings and each ground's share of print.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode, type SceneNode } from './page.ts'

test('the car marks the sand then the road; the marks are set, cleared and switched off', async (t) => {
  const page = await runExample('tyre-marks')
  t.after(() => page.close())
  const held = () => Number(page.readout('Mark points held'))
  await page.until(() => held() > 20, "the tread's prints in the sand", 300)
  assert.equal(page.readout('Under the car'), 'Sand')
  await page.until(
    () =>
      page.readout('Under the car') === 'Asphalt' && page.readout('Most sliding tyre') === '100 %',
    'the rear tyres locked on the road',
    600,
  )
  const before = held()
  await page.until(() => held() > before + 10, 'the rubber laid on the road', 120)

  const { marks } = page.worlds[0] as unknown as { marks: Record<string, number> }
  page.set('Darkest', 0.4)
  page.set('Stays for (s)', 50)
  const written = (page.worlds[0] as unknown as { marks: Record<string, number> }).marks
  assert.equal(marks.marksMaxOpacity, 0.85, "the engine's own before the panel moves")
  assert.equal(written.marksMaxOpacity, 0.4)
  assert.equal(written.marksLifetime, 50)
  assert.equal(written.marksFadeTime, 10)
  page.set('In the snow', 0.9)
  const snow = sceneNode(page, 'snow') as SceneNode & { material: { print: number } }
  assert.equal(snow.material.print, 0.9)

  page.set('Tyres mark', false)
  page.press('Clear the marks')
  await page.frames(30)
  assert.equal(held(), 0, 'the ground bare, and no tyre marks it')
  assert.deepEqual(page.errors, [])
})
