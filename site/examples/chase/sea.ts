/**
 * The bay round the city, which the scene does not cook: the physics' water at the plan's sea level
 * — what a car that leaves a quay floats in, or sinks — and its drawn surface, one grid laid on
 * the rest plane, its rows fine over the city and its quays and wider toward the horizon, which
 * the GPU carries where the same waves put it every frame. The land stands above it; past the
 * quays the cooked ground falls to the seabed under it. The grid is kept to some three hundred
 * thousand points: the engine bounds every page of a surface its waves move again each frame, on
 * the CPU, so a grid of a million cost 11 ms of every frame.
 */
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import type { Engine, Families } from '../kit/engineTypes.ts'
import type { CityPlan } from './cityPlan.ts'

/** A sheltered bay's swell and the chop a sea breeze raises across it, metres: neither shorter
 *  than three of the grid's finest steps, which draw it. */
const WAVES = [
  { direction: [0.8, -0.6], wavelength: 36, amplitude: 0.22, steepness: 0.25 },
  { direction: [0.55, -0.85], wavelength: 17, amplitude: 0.1, steepness: 0.2 },
]

/** The grid: a step of `STEP` metres out to `INNER` from the city's middle — the whole city and
 *  its quays —, then each step `GROWTH` times the last out to `REACH`, past what the eye sees of
 *  the sea under the haze. */
const STEP = 5,
  INNER = 1200,
  GROWTH = 1.2,
  REACH = 30000

type SeaEngine = Families<'buffer' | 'geometry' | 'material' | 'object'>
type SeaWorld = Pick<Engine.World, 'scene' | 'physics'>

/** The grid's coordinates along one axis, from the middle: even inside, growing outside. */
function axis() {
  const outer: number[] = []
  for (let at = INNER, step = STEP; at < REACH;) outer.push((at += step *= GROWTH))
  const inner = Array.from(
    { length: Math.round((2 * INNER) / STEP) + 1 },
    (_, k) => k * STEP - INNER,
  )
  return [...outer.map((at) => -at).reverse(), ...inner, ...outer]
}

/** The water's grid round `[cx, cz]` at height `level`: positions, normals up, two triangles a
 *  cell. */
function seaGrid({ buffer, geometry }: SeaEngine, [cx, cz]: readonly number[], level: number) {
  const along = axis(),
    side = along.length,
    position = new Float32Array(side * side * 3),
    normal = new Float32Array(position.length),
    index = new Uint32Array((side - 1) * (side - 1) * 6)
  for (let row = 0, at = 0; row < side; row++)
    for (let column = 0; column < side; column++, at += 3) {
      position[at] = cx + along[column]
      position[at + 1] = level
      position[at + 2] = cz + along[row]
      normal[at + 1] = 1
    }
  for (let row = 0, at = 0; row + 1 < side; row++)
    for (let column = 0; column + 1 < side; column++, at += 6) {
      const a = row * side + column,
        b = a + side
      // Written one by one: a list a cell would be a million made and dropped.
      index[at] = a
      index[at + 1] = index[at + 4] = b
      index[at + 2] = index[at + 3] = a + 1
      index[at + 5] = b + 1
    }
  return geometry.createBuffer({
    position: buffer.float32(position, 3),
    normal: buffer.float32(normal, 3),
    index: buffer.uint32(index, 1),
  })
}

/** Sets the bay's water in the world's physics and lays its surface in the scene. */
export function sea(world: SeaWorld, engine: SeaEngine, plan: CityPlan) {
  const { min, max } = plan.bounds,
    middle = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]
  const physics = world.physics
  if (!physics) throw new Error('the sea needs the world made with physics')
  physics.water = {
    level: plan.seaLevel,
    waves: WAVES.map(({ direction: [x, z], ...wave }) => {
      const length = length2(x, z)
      return { ...wave, direction: [x / length, z / length] as [number, number], phase: 0 }
    }),
  }
  // Deep, clean water: glossy, so it mirrors the low sun, the sky and the city.
  const surface = engine.object.mesh(
    seaGrid(engine, middle, plan.seaLevel),
    engine.material.meshStandard({ color: '#0a3346', roughness: 0.05, metalness: 0 }),
  )
  surface.castShadow = false
  surface.waves = physics.waterSurface
  world.scene.add(surface)
  return surface
}
