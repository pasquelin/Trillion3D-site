// The chase's sedan, built in memory with the engine's families: every part named and hung at its
// hinge or mount, its size the brief's, every vertex a number and every normal a unit, its three
// liveries by material alone, its wheels where its machine says and the vehicle made of them, its
// centre of mass low and forward; each part's triangles counted.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buffer,
  geometry,
  GRAVITY_PRESETS,
  material,
  math,
  object,
  vehicle,
} from '#engine/packages/sdk-browser/src/index.ts'
import type { Engine, Mesh } from '../kit/engineTypes.ts'
import { vehicles } from '../kit/vehicles.ts'
import {
  hullCentre,
  PART_NAMES,
  SEDAN,
  sedan,
  sedanCar,
  sedanPhysics,
  type PartName,
} from './sedan.ts'
import { CIVILIAN_PALETTE, civilian, PLAYER, POLICE, sedanLooks, SLOTS } from './sedanLooks.ts'

const engine = { buffer, geometry, material, object, vehicle }
const car = sedanCar(engine)
const { body, parts } = car

/** Where `node` stands in the body's frame: its position and its parents', up to the body (no
 *  part above another is turned). */
function placeOf(node: Engine.Object3D) {
  const at = [0, 0, 0]
  for (
    let n: Engine.Object3D | null = node;
    n && n !== body;
    n = n.parent as Engine.Object3D | null
  )
    for (const [k, value] of [n.position.x, n.position.y, n.position.z].entries()) at[k] += value
  return at
}
const near = (got: readonly number[], want: readonly number[], why: string, within = 1e-9) =>
  got.forEach((value, k) =>
    assert.ok(Math.abs(value - want[k]) <= within, `${why}: ${got} for ${want}`),
  )

/** Every mesh under `root`, with the part it belongs to. */
function meshesUnder(root: Engine.Object3D) {
  const found: Mesh[] = []
  root.traverse((node) => {
    if ((node as Mesh).isMesh) found.push(node as Mesh)
  })
  return found
}
/** The box round `meshes` in the body's frame, every vertex placed by its mesh's world matrix. */
function boundsOf(meshes: readonly Mesh[]) {
  body.updateMatrixWorld(true)
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const mesh of meshes) {
    const e = mesh.matrixWorld.elements,
      p = mesh.geometry.getAttribute('position')!.array
    for (let i = 0; i < p.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const value = e[k] * p[i] + e[4 + k] * p[i + 1] + e[8 + k] * p[i + 2] + e[12 + k]
        min[k] = Math.min(min[k], value)
        max[k] = Math.max(max[k], value)
      }
  }
  return { min, max }
}

test('every part is there by name, hung at its hinge or its mount', () => {
  for (const name of PART_NAMES) assert.equal(parts[name]?.name, name, `the part ${name}`)
  const parentOf = (name: PartName) => (parts[name].parent as Engine.Object3D | null)?.name
  const lift = SEDAN.lift
  // In the body's frame: x across (right +), y up from the body's origin, z along (nose −).
  const pivots: [PartName, number[]][] = [
    ['hood', [0, 0.985 - lift, -0.62]],
    ['trunkLid', [0, 0.99 - lift, 1.84]],
    ['doorFrontLeft', [-1, 0.68 - lift, -0.615]],
    ['doorFrontRight', [1, 0.68 - lift, -0.615]],
    ['doorRearLeft', [-1, 0.68 - lift, 0.481]],
    ['doorRearRight', [1, 0.68 - lift, 0.481]],
    ['mirrorLeft', [-0.995, 1 - lift, -0.48]],
    ['mirrorRight', [0.995, 1 - lift, -0.48]],
    ['bumperFront', [0, 0.4 - lift, -2.62]],
    ['bumperRear', [0, 0.42 - lift, 2.62]],
    ['grille', [0, 0.7 - lift, -2.6]],
    ['headlampLeft', [-0.635, 0.72 - lift, -2.6]],
    ['tailLampRight', [0.66, 0.735 - lift, 2.61]],
    ['steeringWheel', [-0.38, 0.86 - lift, -0.2]],
    ['lightBarMount', [0, 1.4 - lift, 0.5]],
  ]
  for (const [name, want] of pivots) near(placeOf(parts[name]), want, name)
  for (const [k, name] of (
    ['wheelFrontLeft', 'wheelFrontRight', 'wheelRearLeft', 'wheelRearRight'] as const
  ).entries()) {
    near(placeOf(parts[name]), SEDAN.wheels[k], name)
    assert.equal(parentOf(name), 'sedan', `${name} hangs from the body, as a vehicle's wheel must`)
    const cover = parts[name.replace('wheel', 'hubcap') as PartName]
    assert.equal(cover.parent, parts[name], `${cover.name} is on its wheel`)
    // At the wheel's outer face: outward, either side.
    near(
      placeOf(cover),
      [SEDAN.wheels[k][0] * (1 + 0.1 / 0.8), SEDAN.wheels[k][1], SEDAN.wheels[k][2]],
      cover.name,
    )
  }
  for (const [door, pane, mirror] of [
    ['doorFrontLeft', 'windowFrontLeft', 'mirrorLeft'],
    ['doorFrontRight', 'windowFrontRight', 'mirrorRight'],
    ['doorRearLeft', 'windowRearLeft', null],
    ['doorRearRight', 'windowRearRight', null],
  ] as const) {
    assert.equal(parentOf(pane), door, `${pane} slides in ${door}`)
    if (mirror) assert.equal(parentOf(mirror), door, `${mirror} is on ${door}`)
    // A window's pivot is at its foot, on the beltline.
    assert.ok(
      Math.abs(placeOf(parts[pane])[1] - (0.985 - lift)) < 0.02,
      `${pane} hangs at its foot`,
    )
  }
  assert.equal(parentOf('steeringWheel'), 'interior')
  assert.equal(parts.lightBarMount.children.length, 0, 'the mount is empty but on a police car')
  // The hood and the lids hinge at an edge of what they draw.
  const hood = boundsOf(meshesUnder(parts.hood))
  assert.ok(Math.abs(hood.max[2] - -0.62) < 0.03, `the hood ends at its hinge: ${hood.max[2]}`)
  const trunk = boundsOf(meshesUnder(parts.trunkLid))
  assert.ok(
    Math.abs(trunk.min[2] - 1.84) < 0.03,
    `the trunk lid starts at its hinge: ${trunk.min[2]}`,
  )
  const door = boundsOf(
    meshesUnder(parts.doorFrontLeft).filter(
      (mesh) => !mesh.name.startsWith('window') && !mesh.name.startsWith('mirror'),
    ),
  )
  assert.ok(Math.abs(door.min[2] - -0.615) < 0.01, `a door starts at its hinge: ${door.min[2]}`)
})

test('its size is the brief’s: 5.5 m long, 2 m wide, 1.4 m high on a 3 m wheelbase', () => {
  const all = meshesUnder(body)
  const outside = all.filter((mesh) => !mesh.name.startsWith('mirror'))
  const { min, max } = boundsOf(outside)
  const ground = -SEDAN.lift
  assert.ok(Math.abs(max[2] - min[2] - SEDAN.length) < 0.01, `length ${max[2] - min[2]}`)
  assert.ok(Math.abs(max[0] - min[0] - SEDAN.width) < 0.05, `width ${max[0] - min[0]}`)
  assert.ok(Math.abs(max[1] - ground - SEDAN.height) < 0.005, `height ${max[1] - ground}`)
  assert.ok(Math.abs(min[1] - ground) < 1e-6, `the tyres stand on the ground: ${min[1] - ground}`)
  const withMirrors = boundsOf(all)
  assert.ok(withMirrors.max[0] - withMirrors.min[0] < 2.3, 'the mirrors stand out little')
  assert.equal(SEDAN.wheelbase, 3)
  assert.equal(SEDAN.track, 1.6)
  // The ground clearance under the sills and the core.
  const under = boundsOf(all.filter((mesh) => !/^(wheel|hubcap)/.test(mesh.name)))
  assert.ok(under.min[1] - ground > 0.25, `clearance ${under.min[1] - ground}`)
})

test('every vertex is a number and every normal a unit; every triangle indexes its own', (t) => {
  const counts = new Map<string, number>()
  let total = 0
  for (const mesh of meshesUnder(body)) {
    const g = mesh.geometry
    for (const name of ['position', 'normal', 'uv'])
      for (const value of g.getAttribute(name)!.array)
        assert.ok(Number.isFinite(value), `${mesh.name}: a ${name} of ${value}`)
    const n = g.getAttribute('normal')!.array
    for (let i = 0; i < n.length; i += 3) {
      const length = Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2)
      assert.ok(Math.abs(length - 1) < 1e-5, `${mesh.name}: a normal of length ${length}`)
    }
    const index = g.getIndex()!.array,
      vertices = g.getAttribute('position')!.count
    assert.ok(index.length > 0 && index.length % 3 === 0, `${mesh.name} has triangles`)
    for (const corner of index) assert.ok(corner < vertices, `${mesh.name}: index ${corner}`)
    const part = mesh.name.split('.')[0],
      triangles = index.length / 3
    counts.set(part, (counts.get(part) ?? 0) + triangles)
    total += triangles
  }
  for (const [part, triangles] of counts) t.diagnostic(`${part}: ${triangles} triangles`)
  t.diagnostic(`the sedan: ${total} triangles in ${meshesUnder(body).length} meshes`)
  assert.ok(total < 80_000, `${total} triangles`)
})

test('three liveries over one shape, by material alone', () => {
  const looks = sedanLooks(engine)
  const built = sedan(engine, PLAYER, looks)
  const shapes = meshesUnder(built.body).map((mesh) => mesh.geometry)
  const wears = () => {
    const worn = built.looks()
    for (const [slot, meshes] of built.slots)
      for (const mesh of meshes)
        assert.equal(mesh.material, worn[slot], `${mesh.name} wears its ${slot}`)
    return worn
  }
  for (const slot of SLOTS.filter((slot) => !slot.startsWith('beacon')))
    assert.ok(built.slots.get(slot)?.length, `the sedan has ${slot}`)
  const player = wears()
  assert.equal(player.paint.clearcoat, 1, 'the player’s paint is under a clear coat')
  assert.ok(player.paint.metalness > 0.3, 'and metallic')
  assert.notEqual(player.vinyl, player.paint, 'under a vinyl top')
  for (const lamp of [player.headlamp, player.tailLamp, player.indicator]) {
    assert.equal(lamp.emissiveIntensity, 0, 'a lens is dark till lit')
    assert.notEqual(lamp.emissive.getHex(), 0, 'and has its glow ready')
  }

  const police = built.dress(POLICE)
  wears()
  const bar = built.parts.lightBarMount.children[0] as Engine.Object3D
  assert.equal(bar?.name, 'lightBar', 'a police car carries its light bar')
  const barMeshes = meshesUnder(bar)
  assert.ok(barMeshes.some((mesh) => mesh.material === police.beaconRed))
  assert.ok(barMeshes.some((mesh) => mesh.material === police.beaconBlue))
  assert.ok(police.paint.color.getHex() < 0x202020, 'black')
  assert.ok(police.panel.color.getHex() > 0xd0d0d0, 'its doors white')
  assert.equal(police.vinyl, police.panel, 'its roof painted as its doors')

  for (const [k, colours] of CIVILIAN_PALETTE.entries()) {
    const worn = built.dress(civilian(k))
    wears()
    assert.equal(
      worn.paint.color.getHexString(),
      material.meshStandard({ color: colours.paint.colour }).color.getHexString(),
    )
    assert.equal(built.parts.lightBarMount.children.length, 0, 'no light bar on the traffic')
  }
  assert.deepEqual(civilian(CIVILIAN_PALETTE.length + 2), civilian(2), 'the palette goes round')
  assert.deepEqual(
    meshesUnder(built.body).map((mesh) => mesh.geometry),
    shapes,
    'the shape is the same in every livery',
  )
  // Two cars of one world share their paint, never their lamps: each lights its own.
  const other = sedan(engine, PLAYER, looks)
  assert.equal(other.looks().paint, built.dress(PLAYER).paint)
  assert.notEqual(other.looks().headlamp, built.looks().headlamp)
})

test('its wheels are where its machine says, and the vehicle is made of them', () => {
  const { driver, wheels } = car
  assert.equal(driver.body, body)
  assert.deepEqual(driver.wheels, wheels)
  for (const [k, wheel] of wheels.entries()) {
    near([wheel.position.x, wheel.position.y, wheel.position.z], SEDAN.wheels[k], wheel.name)
    assert.equal(wheel.parent, body)
  }
  // The front pair steers: ahead of the middle of the wheelbase.
  assert.ok(wheels[0].position.z < 0 && wheels[2].position.z > 0)
  assert.equal(driver.spec.wheelRadius, SEDAN.wheel.radius)
  assert.equal(driver.spec.drive, 'rear')
  assert.equal(driver.spec.maxTorque, 470)
  assert.deepEqual(driver.spec.gears, [2.48, 1.48, 1])
  // Its suspension is soft and long: its travel past the sag its ride asks.
  const sag = GRAVITY_PRESETS.earth / (2 * Math.PI * driver.spec.suspensionFrequency) ** 2
  assert.ok(
    driver.spec.suspensionTravel > sag + 0.08,
    `travel ${driver.spec.suspensionTravel} over a sag of ${sag}`,
  )
  // Each tyre is as big as the machine says.
  for (const wheel of wheels) {
    // The wheel is its tyre.
    const tyre = boundsOf([wheel])
    assert.ok(
      Math.abs(tyre.max[1] - tyre.min[1] - 2 * SEDAN.wheel.radius) < 1e-4,
      'the tyre’s diameter',
    )
    assert.ok(Math.abs(tyre.max[0] - tyre.min[0] - SEDAN.wheel.width) < 1e-4, 'the tyre’s width')
  }
  // A torque per kilogram beside the sedan's own torque is two engines: refused.
  assert.throws(() => sedanCar(engine, PLAYER, { torquePerKg: 0.3 }), RangeError)
})

test('the kit parks it as its own car, and its own physics goes on after', async () => {
  // A ground the page knows: no ray is cast, so the world is never asked.
  const kit = vehicles({} as never, { geometry, material, math, object, vehicle }, { above: 10 })
  const parked = sedanCar(engine)
  await kit.park(parked, [3, -4], 0, 2)
  const { position } = parked.body
  near(
    [position.x, position.y, position.z],
    [3, 2 + SEDAN.lift + 0.3, -4],
    'parked 0.3 m up',
    1e-12,
  )
  parked.body.physics = parked.physics
  assert.ok(parked.body.physics, 'its body simulated with its centre of mass')
})

test('its mass sits low and forward, on its hull', () => {
  const physics = sedanPhysics()
  assert.equal(physics.mass, SEDAN.mass)
  const centre = hullCentre(SEDAN.hull),
    offset = physics.centerOfMassOffset!
  const com = centre.map((value, k) => value + offset[k])
  near(com, SEDAN.centreOfMass, 'the centre of mass', 1e-12)
  const ground = -SEDAN.lift,
    middle = (SEDAN.wheels[0][2] + SEDAN.wheels[2][2]) / 2
  assert.ok(com[1] - ground < 0.6, `low: ${com[1] - ground} m over the ground`)
  assert.ok(com[2] < middle, 'forward of the middle of the wheelbase')
  const front = (SEDAN.wheels[2][2] - com[2]) / SEDAN.wheelbase
  assert.ok(front > 0.52 && front < 0.56, `${front} of the weight on the front wheels`)
  // The hull holds the drawn body: no box past the bumpers, the roof or the sides.
  for (const part of SEDAN.hull) {
    assert.equal(part.type, 'box')
    const [hx, hy, hz] = part.halfExtents,
      [x, y, z] = part.position!
    assert.ok(Math.abs(x) + hx <= SEDAN.width / 2 + 1e-9)
    assert.ok(Math.abs(z) + hz <= SEDAN.length / 2 + 1e-9)
    assert.ok(y + hy <= SEDAN.height + ground + 1e-9)
  }
})
