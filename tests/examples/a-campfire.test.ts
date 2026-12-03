// The campfire in its page, on the mock device. The mock runs none of the particles' GPU work, so
// what the page asks is proved where the engine holds it: every emitter made and none refused, the
// programs of its modules built (a flipbook, a sort, a ribbon, a mesh, a collision with the depth),
// the sparks run through the engine's own step program on the processor — they bounce off the
// ground —, the effects quality changing the share each emitter spawns, and a thrown torch whose
// landing bursts its debris and sparks.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ParticleEmitter } from '#engine/packages/sdk-core/src/modules/particles/emitter.ts'
import type { PoolRing } from '#engine/packages/sdk-browser/src/modules/particles/gpu/poolStep.ts'
import { shareInto } from '#engine/packages/sdk-browser/src/modules/particles/gpu/qualityShare.ts'
import {
  stepRun,
  type RunDepth,
} from '#engine/packages/sdk-browser/src/modules/particles/gpu/stepRun.fixture.ts'
import { moduleCode } from '#engine/tests/kit/fakeDevice/fakeRecords.ts'
import { perspectiveProjection } from '#engine/packages/math/src/projection/camera.ts'
import { composeMatrix4 } from '#engine/packages/math/src/matrix/matrix4Compose.ts'
import { invertMatrix4 } from '#engine/packages/math/src/matrix/matrix4Inverse.ts'
import { multiplyMatrix4 } from '#engine/packages/math/src/matrix/matrix4.ts'
import { burstsOf, median, runExample, type ExamplePage } from './page.ts'

/** The ground as a camera 4 m above it, looking straight down, draws its depth: 64 texels a side,
 *  each its centre's ray's depth on the plane y = 0. */
function groundDepth(): RunDepth {
  const eye = [0, 4, 0]
  const view = composeMatrix4(
    new Float64Array(16),
    eye,
    [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
    [1, 1, 1],
  )
  const viewProj = multiplyMatrix4(
    new Float64Array(16),
    perspectiveProjection(new Float64Array(16), 60, 1, 0.1, 1),
    invertMatrix4(new Float64Array(16), view),
  )
  const unproject = invertMatrix4(new Float64Array(16), viewProj)
  const times = (m: ArrayLike<number>, [x, y, z]: number[]) =>
    [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r])
  const load = ([x, y]: number[]) => {
    const far = times(unproject, [(x + 0.5) / 32 - 1, 1 - (y + 0.5) / 32, 0.5])
    const ray = [0, 1, 2].map((a) => far[a] / far[3] - eye[a])
    const t = -eye[1] / ray[1]
    const clip = times(
      viewProj,
      [0, 1, 2].map((a) => eye[a] + t * ray[a]),
    )
    return clip[2] / clip[3]
  }
  return { viewProj, size: [64, 64], load }
}

/** The shader programs the mock device built, every stage's. */
function programs(page: ExamplePage) {
  const { renderPipelines, computePipelines } = page.gpu
  return [
    ...computePipelines.map(({ compute }) => moduleCode(compute.module)),
    ...renderPipelines.flatMap(({ vertex, fragment }) => [
      moduleCode(vertex.module),
      ...(fragment ? [moduleCode(fragment.module)] : []),
    ]),
  ]
}

test('a campfire of six emitters: flipbook flames, sorted smoke, bouncing sparks, a ribbon, mesh debris, a quality share', async (t) => {
  const page = await runExample('a-campfire')
  t.after(() => page.close())
  const times = await page.frames(60)
  const [flames, smoke, sparks, trail, , debris] = page.emitters.map(({ spec }) => spec)
  assert.equal(
    page.emitters.length,
    6,
    'flames, smoke, sparks, a trail, the torch’s flames, debris',
  )
  assert.deepEqual(page.errors, [], 'no emitter refused')
  assert.ok(flames.flipbook && trail.ribbon && debris.mesh && smoke.sort === 'viewDistance')

  const built = programs(page)
  for (const [module, mark] of [
    ['flipbook', /fn frameOf/],
    ['far-to-near sort', /fn rangeStart/],
    ['collision with the depth', /fn scenePoint/],
  ] as const)
    assert.ok(
      built.some((code) => mark.test(code)),
      `the ${module} program is built`,
    )

  // One of the page's sparks, born 15 cm over the ground, within the page's depth bounds, and falling
  // at 3 m/s, its collision the page's.
  const one = new ParticleEmitter({
    ...sparks,
    capacity: 4,
    origin: [0, 0.15, 0],
    direction: [0, -1, 0],
    speed: 3,
    spread: 0,
    shape: { kind: 'point' },
    lifetime: 10,
    size: 0.05,
    curlNoise: undefined,
  })
  const run = stepRun(one.pool, undefined, groundDepth())
  one.burst(1)
  run.step()
  one.pool.advance(1 / 15)
  run.step()
  const [spark] = run.particles
  assert.ok(spark.position[3] < spark.velocity[3], 'it lives on')
  assert.ok(
    spark.velocity[1] > 0,
    `it bounced off the ground (${spark.velocity[1].toFixed(2)} m/s up)`,
  )
  assert.ok(spark.velocity[1] < 3, 'at the page’s restitution: slower than it came')

  const shareAt = (level: string) => {
    page.set('Effects quality', level)
    const pool = new ParticleEmitter(flames).pool
    pool.effects = (
      page.worlds[0] as unknown as { quality: { get(group: string): typeof pool.effects } }
    ).quality.get('effects')
    // The share the step spawns at, written into its ring (`shareInto`).
    const ring = { share: 0 } as PoolRing
    shareInto(ring, pool)
    return ring.share
  }
  assert.equal(shareAt('max'), 1, 'at max every flame is spawned')
  assert.equal(shareAt('smooth'), 0.5, 'at smooth, half of them')
  await page.frames(2)
  assert.equal(page.readout('Flame share'), '50 %')

  const landed = burstsOf(page.emitters[5]).length
  page.press('Throw torch')
  await page.frames(100)
  assert.deepEqual(
    burstsOf(page.emitters[5]).slice(landed),
    [50],
    'the torch landed: its debris burst',
  )
  assert.ok(burstsOf(page.emitters[2]).includes(120), 'and its sparks')
  // The trail and the chips drawn once they live: the programs of their ribbon and their mesh.
  const drawn = programs(page)
  assert.ok(
    drawn.some((code) => /let ahead = state\.particles/.test(code)),
    'the ribbon program is built',
  )
  assert.ok(
    drawn.some((code) => /fn meshTurn/.test(code)),
    'the mesh program is built',
  )
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
