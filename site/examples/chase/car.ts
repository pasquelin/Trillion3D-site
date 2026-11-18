/**
 * The player's car, the kit's for now (`vehicles.ts`: a body on Jolt's own vehicle constraint, its
 * engine, gearbox, differentials, suspension and anti-roll bars), its body repainted in a metallic
 * red under a clear coat. It waits on its lane at the plan's start (`spawns.player`), facing along
 * it, at rest on the plan's ground; a streaming source of the city's partition rides on it
 * (the engine's world grid streaming source), so the cells round the car stay loaded and drawn
 * wherever the camera flies. The physics streams the city's collision round the camera, or the avatar
 * in hand: the car is set down on its road and simulated once the camera has come to it
 * (`place`).
 */
import { PI } from '#engine/packages/math/src/constants.ts'
import type { Engine, Families } from '../kit/engineTypes.ts'
import { vehicles } from '../kit/vehicles.ts'
import type { CityPlan, Point3 } from './cityPlan.ts'

type CarEngine = Families<'geometry' | 'material' | 'object' | 'math' | 'vehicle'>
// The kit's vehicles take the world they need: the car's own needs added to theirs.
type CarWorld = Pick<Engine.World, 'scene' | 'physics'> & Parameters<typeof vehicles>[0]
type Partition = Awaited<ReturnType<Engine.World['partition']>>

/** The car's paint: a deep red metallic base under a clear varnish that mirrors the sky. */
const PAINT = {
  color: '#7c0a16',
  metalness: 0.6,
  roughness: 0.38,
  clearcoat: 1,
  clearcoatRoughness: 0.03,
}

/**
 * Builds the car at `plan`'s start, at rest on its wheels, in the scene and streamed round.
 * @returns The car — its body and its vehicle, what its pedals and wheel are handed —, where it
 *   rests at its start (`at`, its body's origin) facing `angle`, and how to set it down there on
 *   the road and simulate it (`place`), again to start over.
 */
export function playerCar(
  world: CarWorld,
  engine: CarEngine,
  plan: CityPlan,
  partition: Partition,
) {
  const { at: start, yaw } = plan.spawns.player,
    [x, y, z] = start
  // A ray down from just over the lane meets the road once the physics holds it, and nothing
  // overhead.
  const { car, park } = vehicles(world, engine, { above: y + 3 })
  const built = car()
  const { body } = built
  body.name = 'player car'
  body.material = engine.material.meshPhysical(PAINT)
  // The plan's yaw turns +z onto the lane's way; the car's body faces −z.
  const angle = yaw + PI,
    at: Point3 = [x, y + built.radius - built.wheels[0].position.y, z]
  // At rest at its start, before each placing too: the physics streams the road round the avatar
  // in hand, the car.
  const rest = () => {
    body.position.set(...at)
    body.quaternion.set(0, Math.sin(angle / 2), 0, Math.cos(angle / 2))
  }
  rest()
  world.scene.add(body)
  partition.addSource({ object: body, name: 'car' })
  // The kit names the vehicle it built on the body by the field below.
  const vehicle = built.driver
  let simulated = false
  const place = async () => {
    rest()
    await park(built, [x, z], angle)
    if (simulated) return
    const physics = world.physics
    if (!physics) throw new Error('the car needs the world made with physics')
    physics.add(vehicle)
    simulated = true
  }
  return { body, vehicle, at, angle, place }
}

/** The player's car (`playerCar`). */
export type PlayerCar = ReturnType<typeof playerCar>
