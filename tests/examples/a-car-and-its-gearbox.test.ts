// The car in its page, on the mock device: its autopilot drives it round the ring road of the
// terrain, its gearbox shifting up as it gathers speed — each shift told and drawn —, and a gearbox
// changed from the panel makes the car again where it runs, which drives on and shifts again.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { median, runExample, type ExamplePage } from './page.ts'

/** The speed the gauge reads, km/h. */
const speed = (page: ExamplePage) => Number.parseInt(page.readout('Speed'), 10)

test('the car shifts up its gears round the ring, and drives on with another gearbox', async (t) => {
  const page = await runExample('a-car-and-its-gearbox')
  t.after(() => page.close())
  const gears: string[] = []
  const times: number[] = []
  for (let frame = 0; frame < 900 && !gears.includes('3'); frame++) {
    times.push(...(await page.frames(1)))
    const gear = page.readout('Gear')
    if (gears.at(-1) !== gear) gears.push(gear)
  }
  assert.deepEqual(
    gears.filter((gear) => gear !== 'N'),
    ['1', '2', '3'],
    'from neutral at rest, up through first, second and third',
  )
  assert.match(page.readout('Last shift'), /^2 → 3 · \d+ rpm$/, 'the shift told as it happens')
  const rpm = Number(page.readout('Rpm'))
  assert.ok(rpm > 1000 && rpm <= 6100, `the engine turns within its range (${rpm} rpm)`)
  assert.ok(speed(page) > 60, `it gathered speed (${speed(page)} km/h)`)

  page.set('Switch time', 1.5)
  page.set('Shift up rpm', 4000)
  const before = speed(page)
  await page.until(
    () => page.readout('Gear') === '4',
    'a shift into fourth with the new gearbox',
    900,
  )
  assert.match(page.readout('Last shift'), /^3 → 4/)
  assert.ok(
    speed(page) >= before - 5,
    `the car made again drove on at its pace (${before} → ${speed(page)} km/h)`,
  )
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
