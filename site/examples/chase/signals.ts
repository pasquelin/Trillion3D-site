/**
 * The city's traffic signals, made by the page from the plan (`cityPlan.ts`): a head per approach
 * of every signalled intersection, hung where the plan says from the pole the scene cooked, its
 * three lamps lit by the intersection's cycle of phases — each phase's roads green together, then
 * amber, then red everywhere before the next — started `offset` seconds into it at the world's
 * time zero.
 *
 * Every head is the same few parts, so each part is one instanced mesh (`object.instanced`), a
 * placement a head: the housings, the visors, the dark lenses of each colour and the lit lenses of
 * each colour — eight draws for the whole city. A lit lens is drawn by being among the first
 * `count` placements of its colour's mesh: when a lamp changes, the heads showing that colour are
 * written there again as one run, and only then. A small pool of point lights (`LIGHT_POOL`)
 * follows the heads nearest the camera, each in its head's colour, faded out toward the farthest
 * of them, so a light given to another head never pops.
 */
import { length3 } from '#engine/packages/math/src/vector/vector.ts'
import { wrap } from '#engine/packages/math/src/scalar/reals.ts'
import type { Engine, Families, Look } from '../kit/engineTypes.ts'
import { cycleLength, type CityPlan, type Intersection, type Point3 } from './cityPlan.ts'

/** A head's three lamps, top to bottom. */
const LAMPS = ['red', 'amber', 'green'] as const
export type Lamp = (typeof LAMPS)[number]

/** The lamp the head of `road` at an intersection of `phases` and `offset` shows `time` seconds
 *  into the world: green while its phase is green, amber while it is amber, red the rest of the
 *  cycle, the all-red between two phases included. */
export function lampAt(
  { phases, offset }: Pick<Intersection, 'phases' | 'offset'>,
  road: string,
  time: number,
): Lamp {
  const length = cycleLength(phases)
  if (!(length > 0)) return 'red'
  let left = wrap(time + offset, length)
  for (const { roads, green, amber, allRed } of phases) {
    const mine = roads.includes(road)
    if (left < green) return mine ? 'green' : 'red'
    left -= green
    if (left < amber) return mine ? 'amber' : 'red'
    left -= amber + allRed
    if (left < 0) return 'red'
  }
  return 'red'
}

/** A lamp's height on its head, metres from the head's centre. */
const SLOT: Record<Lamp, number> = { red: 0.34, amber: 0, green: -0.34 }
/** How far ahead of the head's centre a dark lens stands, metres; a lit one a hair over it. */
const LENS = 0.16,
  LIT_LENS = 0.165
/** A visor over each lens: how far above it and how far ahead of the head's centre, metres. */
const VISOR = [0.14, 0.26] as const
/** A lit lamp's colour, and its lens's when dark. */
const LIT: Record<Lamp, string> = { red: '#ff2614', amber: '#ffa514', green: '#24ffa0' }
const DARK: Record<Lamp, string> = { red: '#320806', amber: '#33210a', green: '#062a1a' }
/** How bright a lit lens glows, in the material's emissive scale: it must read against a sunlit
 *  facade at the eye's exposure. */
const GLOW = 40
/** The point lights the heads share: how many, what a lit lamp throws ahead of its head
 *  (candelas) and how far it reaches (metres). */
const LIGHT_POOL = 20,
  CANDELAS = 6,
  REACH = 9
/** The farthest a pool light is drawn, and the metres it fades over before it, at most: nearer
 *  where the farthest head given a light stands nearer. */
const DRAWN = 180,
  FADE = 50

type SignalEngine = Families<'geometry' | 'light' | 'material' | 'object'>
type SignalWorld = Pick<Engine.World, 'scene' | 'onFrame' | 'camera'>

/** One head: its intersection and road, where it hangs and the way it faces the traffic. */
interface Head {
  crossing: Intersection
  road: string
  at: Point3
  yaw: number
}

/** The heads of `plan`'s signalled intersections, in the plan's order. */
const headsOf = (plan: CityPlan): Head[] =>
  plan.intersections
    .filter(({ signalled }) => signalled)
    .flatMap((crossing) =>
      crossing.heads.map(({ road, head: at, yaw }) => ({ crossing, road, at, yaw })),
    )

/** Writes into `out`, as placement `k`, the matrix — sixteen numbers, column after column — of a
 *  part at `[x, y, z]` on `head`, turned with it; a lens turned a quarter about its x besides, its
 *  axis along the head's front. */
function placePart(
  out: Float32Array,
  k: number,
  { at, yaw }: Head,
  x: number,
  y: number,
  z: number,
  lens: boolean,
) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  // The columns of the head's turn, after the lens's quarter turn where it is one.
  const columns = lens ? [c, 0, -s, s, 0, c, 0, -1, 0] : [c, 0, -s, 0, 1, 0, s, 0, c]
  const o = k * 16
  for (let column = 0; column < 3; column++) {
    for (let row = 0; row < 3; row++) out[o + column * 4 + row] = columns[column * 3 + row]
    out[o + column * 4 + 3] = 0
  }
  out[o + 12] = at[0] + c * x + s * z
  out[o + 13] = at[1] + y
  out[o + 14] = at[2] - s * x + c * z
  out[o + 15] = 1
}

/** The placements of one part on every head — `perHead` of them a head, `place` giving the
 *  `i`-th one's place and whether it is a lens. */
function placements(
  heads: readonly Head[],
  perHead: number,
  place: (i: number) => [number, number, number, boolean],
) {
  const out = new Float32Array(heads.length * perHead * 16)
  heads.forEach((head, h) => {
    for (let i = 0; i < perHead; i++) {
      const [x, y, z, lens] = place(i)
      placePart(out, h * perHead + i, head, x, y, z, lens)
    }
  })
  return out
}

/** One part on every head as one instanced mesh: `shape` in `look` at `placed`, casting no
 *  shadow (a head's is too small to read). */
function instanced(
  { object }: SignalEngine,
  shape: Engine.Geometry,
  look: Look,
  placed: Float32Array,
) {
  const mesh = object.instanced(shape, look, placed.length / 16)
  mesh.setMatrices(placed)
  mesh.castShadow = false
  return mesh
}

/** The parts every head is made of that never change, one instanced mesh each, in the scene: the
 *  housings, the visors and the dark lenses of each colour. */
function headParts(
  engine: SignalEngine,
  world: SignalWorld,
  heads: readonly Head[],
  lens: Engine.Geometry,
) {
  const { geometry, material } = engine,
    body = material.meshStandard({ color: '#1b211e', roughness: 0.55, metalness: 0.35 })
  const parts = [
    instanced(
      engine,
      geometry.box(0.42, 1.12, 0.3),
      body,
      placements(heads, 1, () => [0, 0, 0, false]),
    ),
    instanced(
      engine,
      geometry.box(0.38, 0.03, 0.22),
      body,
      placements(heads, 3, (i) => [0, SLOT[LAMPS[i]] + VISOR[0], VISOR[1], false]),
    ),
    ...LAMPS.map((lamp) =>
      instanced(
        engine,
        lens,
        material.meshStandard({ color: DARK[lamp], roughness: 0.12 }),
        placements(heads, 1, () => [0, SLOT[lamp], LENS, true]),
      ),
    ),
  ]
  for (const mesh of parts) world.scene.add(mesh)
}

/** The lit lenses of each colour, one instanced mesh each, in the scene, drawn none until `show`
 *  writes the heads that show that colour at the front of its placements. */
function litLenses(
  engine: SignalEngine,
  world: SignalWorld,
  heads: readonly Head[],
  lens: Engine.Geometry,
) {
  const looks = LAMPS.map((lamp) =>
    engine.material.meshStandard({
      color: '#000000',
      emissive: LIT[lamp],
      emissiveIntensity: GLOW,
    }),
  )
  return LAMPS.map((lamp, k) => {
    const placed = placements(heads, 1, () => [0, SLOT[lamp], LIT_LENS, true]),
      mesh = instanced(engine, lens, looks[k], placed),
      run = new Float32Array(placed.length)
    mesh.count = 0
    world.scene.add(mesh)
    /** The heads showing `lamp` among `shown`, written at the front of its mesh and drawn. */
    const show = (shown: readonly (Lamp | null)[]) => {
      let drawn = 0
      shown.forEach((each, h) => {
        if (each === lamp) run.set(placed.subarray(h * 16, h * 16 + 16), 16 * drawn++)
      })
      mesh.setMatrices(run.subarray(0, drawn * 16))
      mesh.count = drawn
    }
    return { lamp, show }
  })
}

/** The point lights the heads nearest the camera share, `LIGHT_POOL` of them, each where its
 *  head's lit lamp throws it and of its colour; drawn out to the farthest of those heads at most,
 *  and faded toward it. */
function lightPool({ light }: SignalEngine, world: SignalWorld, heads: readonly Head[]) {
  const lights = Array.from({ length: Math.min(LIGHT_POOL, heads.length) }, () => {
    const glow = light.point({
      color: LIT.red,
      intensity: CANDELAS,
      intensityUnits: 'candelas',
      distance: REACH,
      castShadow: false,
    })
    world.scene.add(glow)
    return { glow, head: -1, lamp: null as Lamp | null }
  })
  const order = heads.map((_, h) => h),
    away = new Float64Array(heads.length)
  return (shown: readonly (Lamp | null)[]) => {
    const { x, y, z } = world.camera.position
    heads.forEach(({ at }, h) => (away[h] = length3(at[0] - x, at[1] - y, at[2] - z)))
    order.sort((a, b) => away[a] - away[b])
    // The first head left without a light, in whole metres: written only when it moves by one.
    const edge = Math.ceil(
      Math.min(DRAWN, order.length > lights.length ? away[order[lights.length]] : DRAWN),
    )
    lights.forEach((pooled, k) => {
      const h = order[k],
        { at, yaw } = heads[h],
        lamp = shown[h] ?? 'red'
      if (pooled.head !== h)
        pooled.glow.position.set(
          at[0] + 0.4 * Math.sin(yaw),
          at[1] - 0.2,
          at[2] + 0.4 * Math.cos(yaw),
        )
      if (pooled.head !== h || pooled.lamp !== lamp) pooled.glow.color.set(LIT[lamp])
      ;[pooled.head, pooled.lamp] = [h, lamp]
      if (pooled.glow.maxDrawDistance !== edge) {
        pooled.glow.maxDrawDistance = edge
        pooled.glow.maxDistanceFadeRange = Math.min(FADE, edge / 2)
      }
    })
  }
}

/**
 * Makes every signal head of `plan` and runs them on the world's clock: paused with it, each
 * colour's lit lenses written again only on the frame one of its lamps changes; the pool of lights
 * follows the camera every frame.
 * @returns How many heads stand, and the lamp each shows now, in the plan's order.
 */
export function trafficSignals(world: SignalWorld, engine: SignalEngine, plan: CityPlan) {
  const heads = headsOf(plan),
    lens = engine.geometry.cylinder(0.12, 0.12, 0.05, 28)
  headParts(engine, world, heads, lens)
  const shown: (Lamp | null)[] = heads.map(() => null),
    lit = litLenses(engine, world, heads, lens),
    follow = lightPool(engine, world, heads),
    changed = new Set<Lamp>()
  const update = (time: number) => {
    heads.forEach(({ crossing, road }, h) => {
      const lamp = lampAt(crossing, road, time),
        was = shown[h]
      if (lamp === was) return
      if (was) changed.add(was)
      changed.add(lamp)
      shown[h] = lamp
    })
    for (const { lamp, show } of lit) if (changed.has(lamp)) show(shown)
    changed.clear()
    follow(shown)
  }
  update(0)
  world.onFrame(({ time }) => update(time))
  return {
    count: heads.length,
    shown: () => [...shown],
  }
}
