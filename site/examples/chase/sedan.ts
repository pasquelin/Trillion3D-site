/**
 * The chase's sedan: a heavy, long, low four-door of the mid-1970s, of our own design, made at run
 * time from the engine's `geometry` and `buffer` families (`sedanParts.ts` draws it, `sedanShapes.ts`
 * holds its shapes), as the kit's car is; and the machine `vehicle.car` makes of it on Jolt's
 * vehicle constraint, its numbers written here beside the model (`SEDAN`).
 *
 * The body is a mesh, the part the vehicle carries and the physics simulates; every other part
 * hangs from it by name, at its hinge or its mount — the hood at the cowl, the trunk lid under the
 * rear window, each door at its front edge, its window at its foot, each bumper behind its middle,
 * each wheel at its centre as it rests on the ground (the vehicle turns and steers them), each
 * wheel cover at its wheel's outer face (it flies off in a crash), the light bar's mount on the
 * roof. Each part's surfaces are a mesh a slot (`sedanLooks.ts`): a livery is materials alone.
 */
import type { Engine, Families, Look, Mesh } from '../kit/engineTypes.ts'
import { drawSedan, lightBar, WHEEL, type PartPlan } from './sedanParts.ts'
import { PLAYER, sedanLooks, type Livery, type Looks, type Slot } from './sedanLooks.ts'
import type { Sheet, V3 } from './sedanShapes.ts'

type SedanEngine = Families<'geometry' | 'buffer' | 'material' | 'object'>
type Node = Engine.Object3D
/** The machine a sedan is made with: `vehicle.car`'s options but its wheels. */
type Machine = Omit<Engine.VehicleOptions, 'wheels'>

/** The body's origin above the ground the tyres rest on, metres: the middle of its lower body. */
const LIFT = 0.6
/** The body's own name: the part every other hangs from. */
const BODY = 'sedan'

/** A box of the collision hull: its half sizes and its centre, in the body's frame. */
const box = (half: V3, [x, y, z]: V3): Engine.PhysicsPart => ({
  type: 'box',
  halfExtents: half,
  position: [x, y - LIFT, z],
})

/**
 * The sedan as the physics knows it, every length in metres in the body's frame (its origin `lift`
 * over the ground, its nose toward −z), every number a mid-1970s full-size sedan's, rounded:
 *
 * - SIZE: 5.5 m long over the bumpers, 2 m wide, 1.4 m high, a 3 m wheelbase on a 1.6 m track.
 * - MASS, 1,900 kg at the kerb. Its centre of mass is low and forward: 0.55 m over the ground, a
 *   front-engined V8 putting 54 % of the weight on the front wheels.
 * - HULL: boxes round the lower body, the cabin and the bumpers, what collides.
 * - WHEELS: 225/75R15 whitewalls, 0.36 m in radius and 0.228 m wide.
 * - ENGINE, `maxTorque` in N·m whatever the mass: a big-block V8 of the class, about 470 N·m at
 *   2,400 rpm, its torque flat low down and falling past 3,700; idling at 550, its redline 4,600.
 * - GEARBOX, a three-speed automatic, 2.48, 1.48, 1.00, reverse 2.08, on a 2.73 axle; shifting up
 *   at its peak power, 4,000 rpm, and down below where its largest step lands, less a tenth (the
 *   engine's rule, `VehicleSpec` SHIFTS): 4,000 × 1.48 / 2.48 × 0.9 = 2,150 rpm.
 * - SUSPENSION, soft and long: a 1.2 Hz ride (the sports car's is 1.5), damped at 0.3 (ride
 *   comfort's 0.25 to 0.3), on 0.28 m of travel, past its 0.17 m sag; anti-roll bars at 0.4 of
 *   the springs, so that it rolls in a turn.
 * - STEERING: a 13 m kerb-to-kerb circle, a radius of 6.5 m, slow to lock (0.35 s); rear-wheel
 *   drive; brakes that lock the wheels at 0.85, its drums and bias-belted tyres.
 */
export const SEDAN = {
  length: 5.5,
  width: 2,
  height: 1.4,
  wheelbase: WHEEL.rear - WHEEL.front,
  track: 2 * WHEEL.x,
  lift: LIFT,
  mass: 1900,
  centreOfMass: [0, 0.55 - LIFT, -0.32] as V3,
  wheel: { radius: WHEEL.radius, width: WHEEL.width },
  /** Each wheel's centre at rest, front left, front right, rear left, rear right. */
  wheels: [WHEEL.front, WHEEL.rear].flatMap((z) =>
    [-1, 1].map((side): V3 => [side * WHEEL.x, WHEEL.radius - LIFT, z]),
  ),
  hull: [
    box([1, 0.345, 2.62], [0, 0.645, 0]),
    box([0.82, 0.205, 0.9], [0, 1.195, 0.6]),
    box([0.95, 0.1, 0.065], [0, 0.4, -2.685]),
    box([0.95, 0.1, 0.065], [0, 0.42, 2.685]),
  ],
  machine: {
    maxTorque: 470,
    idleRPM: 550,
    maxRPM: 4600,
    torqueCurve: [
      [0, 0.78],
      [0.25, 0.93],
      [2400 / 4600, 1],
      [0.8, 0.9],
      [1, 0.72],
    ],
    gears: [2.48, 1.48, 1],
    reverse: 2.08,
    finalDrive: 2.73,
    shiftUpRPM: 4000,
    shiftDownRPM: 2150,
    suspensionFrequency: 1.2,
    suspensionDamping: 0.3,
    suspensionTravel: 0.28,
    antiRoll: 0.4,
    turnRadius: 6.5,
    steerTime: 0.35,
    brakeGrip: 0.85,
    drive: 'rear',
    wheelRadius: WHEEL.radius,
    wheelWidth: WHEEL.width,
  } satisfies Machine,
  /** Where the chase camera follows from, in the body's frame, and how high over its centre it
   *  looks. */
  eye: [0, 2.5, 9] as V3,
  aim: 0.8,
} as const

/** The hull's own centre of mass, of an even density: its boxes' centres weighed by their volumes. */
export function hullCentre(parts: readonly Engine.PhysicsPart[]): V3 {
  let volume = 0
  const sum = [0, 0, 0]
  for (const part of parts) {
    if (part.type !== 'box') throw new Error('The sedan’s hull is boxes')
    const [hx, hy, hz] = part.halfExtents,
      size = 8 * hx * hy * hz,
      at = part.position ?? [0, 0, 0]
    volume += size
    for (let k = 0; k < 3; k++) sum[k] += at[k] * size
  }
  return [sum[0] / volume, sum[1] / volume, sum[2] / volume]
}

/** The body's physics: its mass on its hull, the centre of mass moved off the hull's own to where
 *  the sedan's is, low and forward. Set it on `body.physics` where the car stands. */
export function sedanPhysics(): Engine.PhysicsBodyOptions {
  const [x, y, z] = hullCentre(SEDAN.hull),
    [cx, cy, cz] = SEDAN.centreOfMass
  return {
    mass: SEDAN.mass,
    shape: { type: 'compound', parts: SEDAN.hull },
    centerOfMassOffset: [cx - x, cy - y, cz - z],
  }
}

/** A sheet as the engine's geometry, its numbers 32-bit. */
const geometryOf = ({ geometry, buffer }: SedanEngine, sheet: Sheet) =>
  geometry.createBuffer({
    position: buffer.float32(new Float32Array(sheet.positions), 3),
    normal: buffer.float32(new Float32Array(sheet.normals), 3),
    uv: buffer.float32(new Float32Array(sheet.uvs), 2),
    index: buffer.uint32(new Uint32Array(sheet.indices)),
  })

/** Each slot's meshes. */
type Slotted = Map<Slot, Mesh[]>

/** The meshes of `sheets`, one a slot, each named `<part>.<slot>`, into `slotted`; moved by `offset`
 *  into the frame of the node they hang from. Glass casts no shadow: the cabin is lit through it. */
function meshesOf(
  engine: SedanEngine,
  name: string,
  sheets: Iterable<[Slot, Sheet]>,
  slotted: Slotted,
  offset: V3,
) {
  const meshes: Mesh[] = []
  for (const [slot, sheet] of sheets) {
    const mesh = engine.object.mesh(geometryOf(engine, sheet.translate(...offset)))
    mesh.name = `${name}.${slot}`
    mesh.castShadow = slot !== 'glass'
    const worn = slotted.get(slot) ?? []
    worn.push(mesh)
    slotted.set(slot, worn)
    meshes.push(mesh)
  }
  return meshes
}

/** The nodes of a drawing: each part at its pivot from its parent's, its meshes in it. A part of
 *  its own slot (`self`: the body, its core; a wheel, its tyre) is that slot's mesh, every other a
 *  group. */
function assemble(engine: SedanEngine, parts: ReadonlyMap<string, PartPlan>, slotted: Slotted) {
  const nodes = new Map<string, Node>()
  for (const { name, parent, pivot, turn, local, self, sheets } of parts.values()) {
    const back: V3 = local ? [0, 0, 0] : [-pivot[0], -pivot[1], -pivot[2]]
    const meshes: Node[] = meshesOf(engine, name, sheets, slotted, back)
    const own = meshes.findIndex((mesh) => mesh.name === `${name}.${self}`)
    const node = own < 0 ? engine.object.group() : meshes.splice(own, 1)[0]
    node.name = name
    const hangs = parent === null ? null : parts.get(parent)
    for (const mesh of meshes) node.add(mesh)
    if (hangs) {
      node.position.set(
        pivot[0] - hangs.pivot[0],
        pivot[1] - hangs.pivot[1],
        pivot[2] - hangs.pivot[2],
      )
      if (turn) node.rotation.set(...turn)
      nodes.get(hangs.name)!.add(node)
    }
    nodes.set(name, node)
  }
  return nodes
}

/** Every part of the sedan, by name. */
export const PART_NAMES = [
  BODY,
  'bodyShell',
  'hood',
  'trunkLid',
  'doorFrontLeft',
  'doorRearLeft',
  'doorFrontRight',
  'doorRearRight',
  'windowFrontLeft',
  'windowRearLeft',
  'windowFrontRight',
  'windowRearRight',
  'mirrorLeft',
  'mirrorRight',
  'bumperFront',
  'bumperRear',
  'grille',
  'headlampLeft',
  'headlampRight',
  'tailLampLeft',
  'tailLampRight',
  'windscreen',
  'rearWindow',
  'interior',
  'steeringWheel',
  'wheelFrontLeft',
  'wheelFrontRight',
  'wheelRearLeft',
  'wheelRearRight',
  'hubcapFrontLeft',
  'hubcapFrontRight',
  'hubcapRearLeft',
  'hubcapRearRight',
  'lightBarMount',
] as const
export type PartName = (typeof PART_NAMES)[number]

/**
 * A sedan in `livery`, its body at the origin, at rest on the ground `SEDAN.lift` below it.
 * @param engine - The families it is made with.
 * @param livery - Its colours: the player's (`PLAYER`), a police car's (`POLICE`), the traffic's
 *   (`civilian(k)`).
 * @param looks - The materials of the world's sedans (`sedanLooks`), shared by every car made with
 *   them; left out, its own.
 * @returns Its body (the mesh a vehicle carries), its parts by name, its wheels (front left, front
 *   right, rear left, rear right) and their covers, each slot's meshes, and `dress`, which puts it
 *   in another livery — a police one adds the light bar to its mount, another takes it away.
 */
export function sedan(engine: SedanEngine, livery: Livery = PLAYER, looks = sedanLooks(engine)) {
  const { drawing, wheels } = drawSedan(BODY, LIFT)
  const slotted: Slotted = new Map()
  const nodes = assemble(engine, drawing.parts, slotted)
  const parts = Object.fromEntries(PART_NAMES.map((name) => [name, nodes.get(name)!])) as Record<
    PartName,
    Node
  >
  const body = parts[BODY] as Mesh
  // The light bar, made at the first police livery, hangs from its mount while the car is one.
  let bar: { node: Node; slotted: Slotted } | null = null
  const barOf = () => {
    if (bar) return bar
    const node = engine.object.group()
    node.name = 'lightBar'
    const barSlots: Slotted = new Map()
    for (const [slot, sheet] of lightBar())
      for (const mesh of meshesOf(engine, 'lightBar', [[slot, sheet]], barSlots, [0, 0, 0]))
        node.add(mesh)
    bar = { node, slotted: barSlots }
    return bar
  }
  const paint = (meshes: Slotted, worn: Looks) => {
    for (const [slot, list] of meshes) {
      const look: Look | undefined = worn[slot]
      if (!look) throw new Error(`The livery has no ${slot}`)
      for (const mesh of list) mesh.material = look
    }
  }
  let worn: Looks
  const dress = (next: Livery) => {
    worn = looks(next)
    paint(slotted, worn)
    const mount = parts.lightBarMount
    if (next.kind === 'police') {
      const { node, slotted: barSlots } = barOf()
      paint(barSlots, worn)
      if (node.parent !== mount) mount.add(node)
    } else if (bar && bar.node.parent === mount) mount.remove(bar.node)
    return worn
  }
  dress(livery)
  return {
    body,
    parts,
    wheels: wheels.map((name) => nodes.get(name) as Mesh),
    hubcaps: wheels.map((name) => nodes.get(name.replace('wheel', 'hubcap'))!),
    slots: slotted as ReadonlyMap<Slot, readonly Mesh[]>,
    /** The materials it wears now: its lamps' lenses, for a night lot to light. */
    looks: () => worn,
    dress,
  }
}

/**
 * A sedan on wheels: `sedan`, and the vehicle `vehicle.car` makes of its body and wheels with the
 * sedan's machine (`SEDAN.machine`, `options` over it — a `torquePerKg` is refused beside its
 * `maxTorque`, as a `maxSteerAngle` beside its `turnRadius`). What the kit's `vehicles` builds,
 * in its shape — `hull`, `mass`, `radius`, `eye`, `aim`, `driver` —, so that its `park`, `right`
 * and `chase` take it; and `physics`, the body's own with its centre of mass, to set on the body
 * once it is parked (the kit's `park` sets the hull and mass alone).
 */
export function sedanCar(
  engine: SedanEngine & Families<'vehicle'>,
  livery: Livery = PLAYER,
  options: Machine = {},
  looks = sedanLooks(engine),
) {
  const built = sedan(engine, livery, looks)
  const driver = engine.vehicle.car(built.body, {
    ...SEDAN.machine,
    ...options,
    wheels: built.wheels,
  })
  return {
    ...built,
    hull: [...SEDAN.hull],
    mass: SEDAN.mass,
    radius: SEDAN.wheel.radius,
    eye: [...SEDAN.eye] as [number, number, number],
    aim: SEDAN.aim,
    driver,
    physics: sedanPhysics(),
  }
}
