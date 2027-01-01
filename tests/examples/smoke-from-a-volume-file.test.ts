// The censer and its smoke in their page, on the mock device: the smoke is one object of the scene whose
// source is the node that cites the file, over the coals, and the panel writes its settings and its
// graph's parameters.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Smoke {
  type: string
  position: { toArray(): number[] }
  settings: {
    model: unknown
    source: number
    playing: boolean
    looping: boolean
    frameRate: number
    frame: number
    stepFactor: number
    castShadow: boolean
    graph: { values: Map<string, unknown> }
  }
}

test('the smoke plays from its file over the coals, and the panel sets it', async (t) => {
  const page = await runExample('smoke-from-a-volume-file')
  t.after(() => page.close())
  await page.frames(5)
  const world = page.worlds[0] as unknown as {
    scene: { children: Smoke[] }
    densityVolumeRendering: { densityVolumesShadows: boolean }
  }
  const volumes = world.scene.children.filter(({ type }) => type === 'DensityVolume')
  assert.equal(volumes.length, 1)
  const [{ settings, position }] = volumes
  assert.equal(settings.source, 0)
  assert.ok(world.scene.children.includes(settings.model as Smoke), 'the model that cites the file')
  assert.deepEqual(position.toArray(), [-0.72, 0.87, -0.72])
  assert.ok(settings.playing && settings.looping && settings.castShadow)
  assert.equal(settings.frameRate, 12)
  assert.equal(world.densityVolumeRendering.densityVolumesShadows, true)
  assert.equal(page.readout('Frames'), '24')
  assert.match(page.readout('Voxels per frame'), /^\d+ × \d+ × \d+$/)

  page.set('Thickness', 10)
  assert.equal(settings.graph.values.get('thickness'), 10)
  page.set('Play', false)
  page.set('Frame when stopped', 15)
  page.set('Step (voxels)', 2)
  page.set('Shadow', false)
  assert.deepEqual(
    [settings.playing, settings.frame, settings.stepFactor, settings.castShadow],
    [false, 15, 2, false],
  )
  await page.frames(2)
  assert.deepEqual(page.errors, [])
})
