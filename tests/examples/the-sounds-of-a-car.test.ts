// The sounds of a car in their page, on the mock device: the autopilot laps the ring, and the panel
// writes the world's vehicle sounds and the car's own motor.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Vector3 {
  x: number
  z: number
  set(x: number, y: number, z: number): void
}

test("the car drives by itself; its motor and the world's vehicle sounds follow the panel", async (t) => {
  const page = await runExample('the-sounds-of-a-car')
  t.after(() => page.close())
  const speed = () => Number.parseInt(page.readout('Speed'), 10)
  await page.until(() => speed() > 25, 'the car under way', 400)

  const world = page.worlds[0] as unknown as {
    vehicleSounds: Record<string, number>
    controls: { vehicle: { input: Record<string, unknown>; options: { sound?: object } } }
    scene: {
      getObjectByName(name: string): object | undefined
      children: { position: Vector3; physics?: { mass?: number } }[]
    }
  }
  // The meters read the engine's sounds by these names, and stay flat where one is missing.
  for (const name of ['engine', 'engine-off-load', 'tyre-squeal', 'tyre-roll', 'tyre-roll-loose'])
    assert.ok(world.scene.getObjectByName(`vehicle-${name}`), `the sound vehicle-${name}`)
  page.set('Motor volume', 0.5)
  page.set('Heard up to (m)', 100)
  page.set('Doppler', 2)
  assert.equal(world.vehicleSounds.vehicleSoundsEngineVolume, 0.5)
  assert.equal(world.vehicleSounds.vehicleSoundsDistance, 100)
  assert.equal(world.vehicleSounds.vehicleSoundsDoppler, 2)

  page.set('Motor', 'turbine')
  page.set('Sounds', false)
  page.press('Drop a weight on it')
  await page.frames(20)
  page.set('Autopilot', false)
  const { throttle, handbrake } = world.controls.vehicle.input
  assert.deepEqual({ throttle, handbrake }, { throttle: 0, handbrake: false })

  // Off the pad there is no ground below the car: it comes back to its start.
  const car = world.scene.children.find(({ physics }) => (physics?.mass ?? 0) > 700)
  assert.ok(car, 'the car')
  car.position.set(400, -30, 0)
  page.press('Put back on wheels')
  await page.until(() => Math.hypot(car.position.x, car.position.z) < 25, 'the car back', 200)
  assert.deepEqual(page.errors, [])
})
