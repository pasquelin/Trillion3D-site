// The dry hull in its page, on the mock device: one exclusion volume hangs in one of the two boats,
// comes out and goes back with the switch, and the load sinks the boats.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Node {
  waterBody?: { depth?: number } | null
  position: { y: number }
  parent: Node | null
}

test('the exclusion volume hangs in one boat and is taken out by the switch', async (t) => {
  const page = await runExample('a-dry-hull-in-the-water')
  t.after(() => page.close())
  await page.frames(3)
  const { scene } = page.worlds[0] as unknown as {
    scene: { traverse(each: (node: Node) => void): void }
  }
  const all = () => {
    const nodes: Node[] = []
    scene.traverse((node) => nodes.push(node))
    return nodes
  }
  const volumes = () => all().filter((node) => node.constructor.name === 'WaterExclusionVolume')
  assert.equal(all().filter((node) => node.waterBody).length, 1, 'one lake')
  assert.equal(volumes().length, 1)
  const boat = volumes()[0].parent
  page.set('Load (m deeper)', 0.2)
  await page.frames(3)
  assert.ok(boat && boat.position.y < -0.17, 'the boat sits deeper')
  page.set('Dry hull', false)
  assert.equal(volumes().length, 0)
  page.set('Dry hull', true)
  assert.equal(volumes()[0].parent, boat)
  assert.deepEqual(page.errors, [])
})
