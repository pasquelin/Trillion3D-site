// The coastal city's traffic signals on the city's plan, worked out in memory as its generator
// writes it: each intersection's cycle of phases, and the heads made with the engine's families —
// eight instanced draws, each colour's lit lenses the heads showing it, and a pool of point lights
// at the heads nearest the eye, each in its head's colour.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geometry, light, material, object } from '#engine/packages/sdk-browser/src/index.ts'
import { cityLayout } from '../../scripts/docs/examples/coastal-city-plan.ts'
import { cycleLength } from '../../site/examples/chase/cityPlan.ts'
import { lampAt, trafficSignals } from '../../site/examples/chase/signals.ts'

const { plan } = cityLayout()
const { at: start } = plan.spawns.player

test('each signal runs its phases: one phase green, then amber, then red all round', () => {
  const signalled = plan.intersections.filter(({ signalled }) => signalled)
  assert.ok(signalled.length > 10, `${signalled.length} signalled intersections`)
  for (const crossing of signalled) {
    const roads = [...new Set(crossing.heads.map(({ road }) => road))],
      length = cycleLength(crossing.phases),
      greens = new Set<string>()
    for (let time = 0; time < length; time += 0.25) {
      const going = roads.filter((road) => lampAt(crossing, road, time) !== 'red')
      assert.ok(
        crossing.phases.some((phase) => going.every((road) => phase.roads.includes(road))),
        `${crossing.id} at ${time} s: ${going.join(', ')} go together`,
      )
      for (const road of roads) if (lampAt(crossing, road, time) === 'green') greens.add(road)
    }
    assert.deepEqual([...greens].sort(), roads.sort(), `${crossing.id}: every approach turns green`)
    // The cycle stands `offset` seconds in at the world's time zero.
    const [first] = crossing.phases,
      at = (t: number) => t - crossing.offset,
      road = first.roads[0]
    assert.equal(lampAt(crossing, road, at(first.green - 0.1)), 'green')
    assert.equal(lampAt(crossing, road, at(first.green + 0.1)), 'amber')
    for (const any of roads)
      assert.equal(lampAt(crossing, any, at(first.green + first.amber + 0.1)), 'red')
  }
})

type Drawn = {
  isInstancedMesh?: true
  isLight?: true
  count: number
  instanceMatrix: { array: Float32Array }
  material: { emissive: { getHexString(): string } }
  position: { x: number; y: number; z: number }
  color: { getHexString(): string }
}

test("the signals: eight instanced draws, lit by the world's time, a pool of lights round the eye", () => {
  const scene = object.group(),
    hooks: ((frame: { time: number }) => void)[] = [],
    [x, y, z] = start
  const camera = { position: { x, y, z } }
  const world = {
    scene,
    camera,
    onFrame: (hook: (typeof hooks)[number]) => (hooks.push(hook), () => {}),
  }
  const signals = trafficSignals(world as never, { geometry, light, material, object }, plan)
  const heads = plan.intersections
    .filter(({ signalled }) => signalled)
    .flatMap((crossing) => crossing.heads.map(({ road, head }) => ({ crossing, road, head })))
  assert.equal(signals.count, heads.length, 'a head an approach')
  const children = scene.children as unknown as Drawn[],
    meshes = children.filter((child) => child.isInstancedMesh),
    lights = children.filter((child) => child.isLight)
  assert.equal(meshes.length, 8, 'housings, visors, three dark lenses and three lit ones')
  assert.ok(lights.length > 0 && lights.length <= 24, `${lights.length} lights in the pool`)
  const lit = meshes.slice(5),
    colours = lit.map(({ material }) => material.emissive.getHexString())
  const away = (at: readonly number[]) => Math.hypot(at[0] - x, at[1] - y, at[2] - z)
  const nearest = heads.map(({ head }) => away(head)).sort((a, b) => a - b)
  for (const time of [0, 7.5, 31, 64.25]) {
    for (const hook of hooks) hook({ time })
    const lamps = heads.map(({ crossing, road }) => lampAt(crossing, road, time))
    assert.deepEqual(signals.shown(), lamps, `the lamps at ${time} s`)
    ;(['red', 'amber', 'green'] as const).forEach((lamp, k) => {
      const showing = heads.filter((_, h) => lamps[h] === lamp)
      assert.equal(lit[k].count, showing.length, `the ${lamp} lenses lit at ${time} s`)
      showing.forEach(({ head }, i) => {
        const placed = lit[k].instanceMatrix.array.subarray(i * 16 + 12, i * 16 + 15)
        const off = Math.hypot(...head.map((value, axis) => value - placed[axis]))
        assert.ok(off < 0.5, `a lit ${lamp} lens on its head (${off.toFixed(2)} m off)`)
      })
    })
    for (const each of lights) {
      const at = [each.position.x, each.position.y, each.position.z],
        h = heads.findIndex(
          ({ head }) => Math.hypot(...head.map((value, i) => value - at[i])) < 0.6,
        )
      assert.ok(
        away(heads[h].head) <= nearest[lights.length - 1] + 1e-6,
        'a light at a nearest head',
      )
      const k = ['red', 'amber', 'green'].indexOf(lamps[h])
      assert.equal(each.color.getHexString(), colours[k], "in its head's colour")
    }
  }
})
