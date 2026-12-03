/**
 * The chase's sedan drawn part by part (`sedan.ts` assembles it): a generic mid-1970s American
 * four-door of our own design, 5.5 m long, 2 m wide, 1.4 m high on a 3 m wheelbase — a long flat
 * hood and trunk, a formal roof under vinyl on thin pillars, slab sides with chrome mouldings and
 * arch lips, wide chrome bumpers with rubber strips, quad round headlamps beside a grille of
 * chrome bars, tail lamps wrapped round the rear corners, whitewall tyres under full chrome wheel
 * covers, and a bench-seat cabin seen through the glass.
 *
 * Every number is in metres in the ground's frame: x across (the car's right +x), y up from the
 * ground the tyres rest on, z along the car, its nose toward −z. Each part is drawn where it stands
 * on the car and named, with its pivot — its hinge or its mount —; `sedan.ts` hangs it there.
 */
import { HALF_PI, PI, TAU } from '#engine/packages/math/src/constants.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import type { Slot } from './sedanLooks.ts'
import {
  lathe,
  outline,
  pointIn,
  roundedBox,
  Sheet,
  slab,
  unit,
  type Arc,
  type Corner,
  type Frame,
  type P2,
  type V3,
} from './sedanShapes.ts'

/** The wheels: tyre radius and width, the half track, the axles along the body (−z ahead). */
export const WHEEL = { radius: 0.36, width: 0.228, x: 0.8, front: -1.7, rear: 1.3 } as const
/** The body's sheet metal ends, the bumpers' faces, the body's half width, the beltline under
 *  the windows, the roof's top. */
const NOSE = -2.6,
  TAIL = 2.6,
  BUMPER = 2.72,
  SIDE = 1,
  BELT = 0.99,
  ROOF = 1.4
/** The wheel arches: their radius about the wheels' axles, their centres a little above them, and
 *  the sill they open down to; the inner wells' radius. */
const ARCH = { radius: 0.45, y: 0.4, sill: 0.3, well: 0.47 }
/** Where the doors meet the body and each other, along z: the front door from the cowl to the
 *  B pillar, the rear door from there to the rear arch's top, the quarter panel behind. */
const DOORS = { front: -0.615, middle: 0.475, rear: 0.481, back: 1.19, quarter: 1.195, cowl: -0.62 }
/** The doors' foot, over the rockers. */
const DOOR_FOOT = 0.37
/** The glasshouse: its foot at the beltline `baseX` either side of the middle, its roof edge
 *  `roofX` at `roofY`; the windscreen from `screenFoot` at the beltline to `screenTop` at the roof
 *  edge, the rear window from `backTop` to `backFoot`. */
const HOUSE = {
  baseX: 0.9,
  roofX: 0.745,
  roofY: 1.36,
  screenFoot: -0.58,
  screenTop: 0.07,
  backTop: 1.29,
  backFoot: 1.79,
}
/** The A pillar's line on the glasshouse's side, `behind` metres back along z from its outer
 *  edge (the windscreen's side), at the height `y`. */
const aPillar = (y: number, behind: number) =>
  HOUSE.screenFoot +
  behind +
  ((y - BELT) / (HOUSE.roofY - BELT)) * (HOUSE.screenTop - HOUSE.screenFoot)
/** The hood's line, from its front edge to its hinge at the cowl. */
const HOOD = { front: 0.93, back: 0.985 }
/** The drawn sizes the body's pieces are rounded at. */
const ROUND = { panel: 0.02, trim: 0.006 }
/** Points per quarter turn of the arches: a 0.45 m arch strays 2 mm from its circle between two. */
const ARCHED = 8

/** The sides, right (+x) then left. */
const SIDES = [1, -1] as const
type Side = (typeof SIDES)[number]

/** What a part may be besides its name, parent and pivot: drawn in its own frame (`local`),
 *  turned by `turn`; the mesh of its own slot `self` rather than a group of its meshes. */
interface PartOptions {
  turn?: V3
  local?: boolean
  self?: Slot
}
/** A part being drawn: its name, the part it hangs from, its pivot in the ground's frame, and what
 *  it is made of, slot by slot. */
export interface PartPlan extends PartOptions {
  name: string
  parent: string | null
  pivot: V3
  sheets: Map<Slot, Sheet>
}

/** The parts of a sedan, in the order they hang: each after the one it hangs from. */
class Drawing {
  readonly parts = new Map<string, PartPlan>()
  part(name: string, parent: string | null, pivot: V3, options: PartOptions = {}) {
    this.parts.set(name, { name, parent, pivot, ...options, sheets: new Map() })
    return name
  }
  draw(name: string, slot: Slot, ...sheets: Sheet[]) {
    const part = this.parts.get(name)
    if (!part) throw new Error(`The sedan has no part ${name}`)
    const sheet = part.sheets.get(slot) ?? new Sheet()
    sheet.add(...sheets)
    part.sheets.set(slot, sheet)
  }
}

// ── Frames the outlines are drawn in.
/** A side's skin: outlines `[z, y]`, depth outward along x from the middle. */
const skin = (side: Side): Frame => ({
  origin: [0, 0, 0],
  u: [0, 0, 1],
  v: [0, 1, 0],
  n: [side, 0, 0],
})
/** Seen from above: outlines `[x, z]`, depth up from the ground. */
const above: Frame = { origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0] }
/** Seen from ahead or behind: outlines `[x, y]`, depth along z toward `end` (−1 ahead). */
const end = (towards: -1 | 1): Frame => ({
  origin: [0, 0, 0],
  u: [1, 0, 0],
  v: [0, 1, 0],
  n: [0, 0, towards],
})
/** A frame on a plane through `origin` rising along `rise` (across it, x), its normal outward. */
const tilted = (origin: V3, u: V3, rise: V3, outward: V3): Frame => ({
  origin,
  u,
  v: unit(rise),
  n: unit(outward),
})

/** The glasshouse's side, leaning in from the beltline to the roof edge: outlines `[z, height up
 *  its slope]` (`upSide`), depth outward. */
const houseSide = (side: Side) =>
  tilted(
    [side * HOUSE.baseX, BELT, 0],
    [0, 0, 1],
    [side * (HOUSE.roofX - HOUSE.baseX), HOUSE.roofY - BELT, 0],
    [side * (HOUSE.roofY - BELT), HOUSE.baseX - HOUSE.roofX, 0],
  )
/** The windscreen's plane, and the rear window's: outlines `[x, along the slope]`, depth outward. */
const screen = tilted(
  [0, BELT, HOUSE.screenFoot],
  [1, 0, 0],
  [0, HOUSE.roofY - BELT, HOUSE.screenTop - HOUSE.screenFoot],
  [0, HOUSE.screenTop - HOUSE.screenFoot, BELT - HOUSE.roofY],
)
const back = tilted(
  [0, BELT, HOUSE.backFoot],
  [1, 0, 0],
  [0, HOUSE.roofY - BELT, HOUSE.backTop - HOUSE.backFoot],
  [0, HOUSE.backFoot - HOUSE.backTop, HOUSE.roofY - BELT],
)
/** How far up a tilted frame's slope the height `y` is. */
const up = (frame: Frame) => (y: number) => (y - BELT) / frame.v[1]
const upSide = up(houseSide(1)),
  upScreen = up(screen),
  upBack = up(back)
/** The slopes' lengths from the beltline to the roof edge. */
const SCREEN_RISE = upScreen(HOUSE.roofY),
  BACK_RISE = upBack(HOUSE.roofY)
/** `[z, y]` corners in the glasshouse side's frame. */
const onSide = (corners: readonly Corner[]): Corner[] =>
  corners.map(([z, y, r]) => [z, upSide(y), r])
/** Corners mirrored across the middle, for the other side of a face seen from ahead or above. */
const mirrored = (corners: readonly Corner[], side: Side): Corner[] =>
  corners.map(([u, v, r]) => [side * u, v, r])

/** A rectangle's corners, rounded at `radius`. */
const rectangle = (u0: number, v0: number, u1: number, v1: number, radius = 0): Corner[] => [
  [u0, v0, radius],
  [u1, v0, radius],
  [u1, v1, radius],
  [u0, v1, radius],
]
/** A strip along `a → b` of `width` toward the left of its way, as four corners. */
const strip = ([au, av]: P2, [bu, bv]: P2, width: number): Corner[] => {
  const length = length2(bu - au, bv - av),
    [nu, nv] = [(-(bv - av) / length) * width, ((bu - au) / length) * width]
  return [
    [au, av],
    [bu, bv],
    [bu + nu, bv + nv],
    [au + nu, av + nv],
  ]
}

// ── The wheel arches.
/** The angle on an arch of `radius` about `[z, ARCH.y]` where it meets the height `y`, ahead of
 *  its axle or behind, radians from +z toward +y. */
const archAt = (y: number, ahead: boolean, radius = ARCH.radius) => {
  const angle = Math.asin((y - ARCH.y) / radius)
  return ahead ? PI - angle : angle
}
/** The angle over the arch about `[axle, ARCH.y]` at which it meets `z`. */
const archOver = (axle: number, z: number) => Math.acos((z - axle) / ARCH.radius)
const archOf = (axle: number, from: number, to: number, radius = ARCH.radius): Arc => ({
  centre: [axle, ARCH.y],
  radius,
  from,
  to,
})
/** A chrome lip round an arch, between two angles of it, sunk into the panel's rounded edge. */
const lip = (axle: number, from: number, to: number) =>
  outline(
    [archOf(axle, from, to, ARCH.radius + 0.022), archOf(axle, to, from, ARCH.radius + 0.002)],
    ARCHED,
  )

/** The rings a crowned panel's faces are filled with, so that its crown bends them. */
const CROWNED = 8
/** A crown across a panel `half` wide: lifted `height` in its middle, none at its edges. */
const crown = (sheet: Sheet, half: number, height: number) =>
  sheet.warp(
    1,
    ([x]) => height * (1 - (x / half) ** 2),
    ([x]) => [(-2 * height * x) / half ** 2, 0, 0],
  )

/** The middle of the body under the hood, the cabin floor and the trunk, between the wheel wells:
 *  what the wells show and what is under the car. */
function core() {
  const profile = outline([
    [NOSE + 0.02, 0.3, 0.03],
    [NOSE + 0.02, 0.86, 0.03],
    [DOORS.cowl - 0.04, 0.9, 0.02],
    [DOORS.cowl - 0.04, 0.38],
    [HOUSE.backFoot, 0.38],
    [HOUSE.backFoot, 0.92, 0.02],
    [TAIL - 0.04, 0.92, 0.03],
    [TAIL - 0.04, 0.32, 0.03],
  ])
  return slab(profile, skin(1), -0.52, 0.52)
}

/** The body shell's pieces under the beltline, one side: the front fender and the rear quarter
 *  panel with their arches, the rocker under the doors, the jambs behind the shut lines, the
 *  wheel wells, and the chrome along the side. */
function lowerSide(drawing: Drawing, shell: string, side: Side) {
  const frame = skin(side)
  const front = archOf(WHEEL.front, archAt(ARCH.sill, false), archAt(ARCH.sill, true))
  const fender = outline(
    [
      [NOSE, 0.36, 0.03],
      [NOSE, HOOD.front, 0.06],
      [DOORS.cowl, HOOD.back, ROUND.panel],
      [DOORS.cowl, ARCH.sill, ROUND.panel],
      front,
    ],
    ARCHED,
  )
  const quarterTop = archOver(WHEEL.rear, DOORS.quarter)
  const quarter = outline(
    [
      [DOORS.quarter, BELT],
      [TAIL, 0.975, 0.04],
      [TAIL, 0.38, 0.03],
      archOf(WHEEL.rear, archAt(ARCH.sill, false), quarterTop),
    ],
    ARCHED,
  )
  drawing.draw(
    shell,
    'paint',
    slab(fender, frame, 0.86, SIDE, [0, ROUND.panel]),
    slab(quarter, frame, 0.86, SIDE, [0, ROUND.panel]),
    // The rocker under the doors, tucked a little in from the skin.
    slab(outline(rectangle(-1.25, 0.27, 0.85, DOOR_FOOT, 0.012)), frame, 0.84, 0.985, [0, 0.012]),
    // The jambs behind the shut lines, so that no gap shows into the car.
    ...[DOORS.cowl, (DOORS.middle + DOORS.rear) / 2].map((z) =>
      slab(outline(rectangle(z - 0.025, DOOR_FOOT, z + 0.025, 0.98)), frame, 0.82, 0.875),
    ),
    slab(
      outline(rectangle(DOORS.back - 0.025, 0.83, DOORS.quarter + 0.025, 0.98)),
      frame,
      0.82,
      0.875,
    ),
  )
  // The chrome: a moulding along the side at mid-door, broken by the arches; a lip round each
  // arch; a strip along the rocker.
  const moulding = (z0: number, z1: number) =>
    slab(outline(rectangle(z0, 0.6, z1, 0.63, 0.012)), frame, 0.99, SIDE + 0.012, [0, 0.008], 2)
  const clear = Math.sqrt(ARCH.radius ** 2 - (0.615 - ARCH.y) ** 2) + 0.02
  drawing.draw(
    shell,
    'chrome',
    moulding(NOSE + 0.04, WHEEL.front - clear),
    moulding(WHEEL.front + clear, DOORS.cowl - 0.012),
    moulding(WHEEL.rear + clear, TAIL - 0.04),
    slab(
      lip(WHEEL.front, archAt(ARCH.sill, false), archAt(ARCH.sill, true)),
      frame,
      0.985,
      SIDE + 0.008,
      [0, ROUND.trim],
      2,
    ),
    slab(
      lip(WHEEL.rear, archAt(ARCH.sill, false), quarterTop),
      frame,
      0.985,
      SIDE + 0.008,
      [0, ROUND.trim],
      2,
    ),
    slab(
      outline(rectangle(-1.24, 0.3, 0.84, 0.325, 0.008)),
      frame,
      0.975,
      0.997,
      [0, ROUND.trim],
      2,
    ),
  )
  // The wheel wells: an arch of dark sheet over each wheel, from the core out to the skin, and the
  // wall inside it that closes the car's middle from the arch.
  for (const axle of [WHEEL.front, WHEEL.rear]) {
    const from = archAt(0.27, false, ARCH.well)
    drawing.draw(
      shell,
      'underbody',
      slab(outline([archOf(axle, from, PI - from, ARCH.well)], ARCHED), frame, 0.48, 0.52),
      lathe(
        [
          [ARCH.well, 0.92],
          [ARCH.well, 0.5],
        ],
        { origin: [0, ARCH.y, axle], axis: [side, 0, 0], from: [0, 0, 1], toward: [0, 1, 0] },
        18,
        from,
        PI - 2 * from,
      ),
    )
  }
}

/** The body shell under the hood and the trunk lid, ahead and behind: the front's dark panel the
 *  grille and lamps stand on, the valance, the cowl under the windscreen, the rear deck and panel,
 *  the floors that close the underside, and the bulkhead behind the dash. */
function ends(drawing: Drawing, shell: string) {
  drawing.draw(
    shell,
    'trim',
    slab(outline(rectangle(-0.86, 0.4, 0.86, 0.905, 0.02)), end(-1), -NOSE - 0.1, -NOSE, [0, 0.01]),
    slab(outline(rectangle(-0.89, DOORS.cowl - 0.005, 0.89, -0.56, 0.02)), above, 0.955, 0.978, [
      0,
      ROUND.trim,
    ]),
  )
  drawing.draw(
    shell,
    'paint',
    slab(
      outline(rectangle(-0.86, 0.3, 0.86, 0.4, 0.02)),
      end(-1),
      -NOSE - 0.14,
      -NOSE + 0.02,
      [0, 0.015],
    ),
    slab(outline(rectangle(-0.89, 1.76, 0.89, 1.845, 0.02)), above, 0.955, 0.988, [0, 0.008]),
    slab(outline(rectangle(-0.875, 0.4, 0.875, 0.955, 0.02)), end(1), TAIL - 0.1, TAIL, [0, 0.015]),
  )
  drawing.draw(
    shell,
    'underbody',
    slab(outline(rectangle(-0.88, -1.24, 0.88, 0.84)), above, 0.27, 0.38),
    slab(outline(rectangle(-0.88, NOSE + 0.04, 0.88, -2.16)), above, 0.32, 0.4),
    slab(outline(rectangle(-0.88, 1.76, 0.88, TAIL - 0.06)), above, 0.36, 0.42),
    slab(outline(rectangle(-0.86, 0.38, 0.86, 0.97)), end(1), DOORS.cowl - 0.04, DOORS.cowl + 0.02),
  )
}

/** The glasshouse: the pillars, the roof rails and the formal C pillars under the vinyl, the
 *  roof, the chrome round the glass and along the drip rails, the wipers. */
function glasshouse(drawing: Drawing, shell: string) {
  const deep = -0.06,
    roundOut: [number, number] = [0, 0.012]
  // The A pillar is 8 cm wide along z.
  const aInner = (y: number) => aPillar(y, 0.08)
  for (const side of SIDES) {
    const frame = houseSide(side)
    drawing.draw(
      shell,
      'paint',
      slab(
        outline(
          onSide([
            [HOUSE.screenFoot, BELT],
            [HOUSE.screenTop, HOUSE.roofY],
            [aInner(HOUSE.roofY), HOUSE.roofY],
            [aInner(BELT), BELT],
          ]),
        ),
        frame,
        deep,
        0,
        roundOut,
      ),
    )
    drawing.draw(
      shell,
      'trim',
      slab(outline(onSide(rectangle(0.4, BELT, 0.48, 1.325))), frame, deep, 0, roundOut),
    )
    drawing.draw(
      shell,
      'vinyl',
      slab(
        outline(
          onSide([
            [aInner(1.325), 1.325],
            [1.12, 1.325],
            [1.12, HOUSE.roofY],
            [aInner(HOUSE.roofY), HOUSE.roofY],
          ]),
        ),
        frame,
        deep,
        0,
        roundOut,
      ),
      slab(
        outline(
          onSide([
            [1.12, BELT],
            [HOUSE.backFoot, BELT],
            [HOUSE.backTop, HOUSE.roofY],
            [1.12, HOUSE.roofY],
          ]),
        ),
        frame,
        deep,
        0,
        roundOut,
      ),
      // The C pillar's face beside the rear window, in the rear window's plane.
      slab(
        outline(
          mirrored(
            [
              [0.62, 0],
              [HOUSE.baseX, 0],
              [HOUSE.roofX, BACK_RISE],
              [0.555, BACK_RISE],
            ],
            side,
          ),
        ),
        back,
        -0.05,
        0,
        [0, 0.01],
      ),
    )
    drawing.draw(
      shell,
      'chrome',
      // The drip rail over the side windows, the reveals beside the windscreen and the rear window.
      slab(
        outline(onSide(rectangle(aInner(1.322) + 0.003, 1.322, 1.12, 1.334))),
        frame,
        -0.004,
        0.01,
        [0, 0.005],
        2,
      ),
      slab(
        outline(mirrored(strip([HOUSE.baseX, 0], [HOUSE.roofX, SCREEN_RISE], 0.025), side)),
        screen,
        -0.004,
        0.006,
        [0, 0.004],
        2,
      ),
      slab(
        outline(mirrored(strip([0.555, BACK_RISE], [0.62, 0], 0.02), side)),
        back,
        -0.008,
        0.004,
        [0, 0.004],
        2,
      ),
    )
  }
  drawing.draw(
    shell,
    'chrome',
    slab(outline(rectangle(-0.88, -0.008, 0.88, 0.018)), screen, -0.004, 0.006, [0, 0.004], 2),
    slab(
      outline(rectangle(-HOUSE.roofX, SCREEN_RISE - 0.022, HOUSE.roofX, SCREEN_RISE)),
      screen,
      -0.004,
      0.006,
      [0, 0.004],
      2,
    ),
    slab(outline(rectangle(-0.62, -0.006, 0.62, 0.016)), back, -0.008, 0.004, [0, 0.004], 2),
    slab(
      outline(rectangle(-0.555, BACK_RISE - 0.02, 0.555, BACK_RISE)),
      back,
      -0.008,
      0.004,
      [0, 0.004],
      2,
    ),
  )
  // The roof, crowned, its rim rounded over the rails and the glass.
  const roof = slab(
    outline(rectangle(-0.765, 0.05, 0.765, 1.31, 0.07)),
    above,
    1.33,
    ROOF - 0.012,
    [0, 0.03],
    3,
    CROWNED,
  )
  drawing.draw(shell, 'vinyl', crown(roof, 0.765, 0.012))
  // The wipers, parked on the foot of the windscreen.
  drawing.draw(
    shell,
    'trim',
    ...[
      [-0.72, -0.18],
      [-0.02, 0.52],
    ].map(([u0, u1]) =>
      slab(outline(rectangle(u0, 0.03, u1, 0.045, 0.006)), screen, 0, 0.012, [0, 0.004], 2),
    ),
  )
}

/** The hood, hinged at the cowl, and the trunk lid, hinged under the rear window: each a crowned
 *  panel, its top rim rounded. */
function lids(drawing: Drawing, root: string) {
  const hoodLength = length2(DOORS.cowl - NOSE, HOOD.back - HOOD.front)
  const hoodFrame = tilted(
    [0, HOOD.front, NOSE],
    [1, 0, 0],
    [0, HOOD.back - HOOD.front, DOORS.cowl - NOSE],
    [0, DOORS.cowl - NOSE, HOOD.front - HOOD.back],
  )
  const hood = drawing.part('hood', root, [0, HOOD.back, DOORS.cowl])
  const hoodSheet = slab(
    outline([
      [-0.875, 0, 0.05],
      [0.875, 0, 0.05],
      [0.875, hoodLength, 0.025],
      [-0.875, hoodLength, 0.025],
    ]),
    hoodFrame,
    -0.045,
    0,
    [0, ROUND.panel],
    3,
    CROWNED,
  )
  drawing.draw(hood, 'paint', crown(hoodSheet, 0.875, 0.018))
  const trunkFront = 1.84,
    trunkBack = 0.975,
    trunkLength = length2(TAIL - trunkFront, trunkBack - BELT)
  const trunkFrame = tilted(
    [0, BELT, trunkFront],
    [1, 0, 0],
    [0, trunkBack - BELT, TAIL - trunkFront],
    [0, TAIL - trunkFront, BELT - trunkBack],
  )
  const trunk = drawing.part('trunkLid', root, [0, BELT, trunkFront])
  const trunkSheet = slab(
    outline([
      [-0.875, 0, 0.025],
      [0.875, 0, 0.025],
      [0.875, trunkLength, 0.06],
      [-0.875, trunkLength, 0.06],
    ]),
    trunkFrame,
    -0.045,
    0,
    [0, ROUND.panel],
    3,
    CROWNED,
  )
  drawing.draw(trunk, 'paint', crown(trunkSheet, 0.875, 0.012))
}

/** The four doors, hinged at their front edges: the skin (the doors' panel: a police car's white),
 *  the trim inside, the chrome on the sill and along the side, the handle; the side windows in
 *  them, and the wing mirrors on the front two. */
function doors(drawing: Drawing, root: string) {
  const backArch = archOver(WHEEL.rear, DOORS.back)
  const shapes = {
    Front: {
      from: DOORS.front,
      to: DOORS.middle,
      skin: outline(rectangle(DOORS.front, DOOR_FOOT, DOORS.middle, 0.985, ROUND.panel)),
      window: [
        [aPillar(0.985, 0.06), 0.985],
        [0.41, 0.985],
        [0.41, 1.335],
        [aPillar(1.335, 0.06), 1.335],
      ] as Corner[],
      moulding: [DOORS.front + 0.012, DOORS.middle - 0.012],
      handle: 0.33,
    },
    Rear: {
      from: DOORS.rear,
      to: DOORS.back,
      skin: outline(
        [
          [DOORS.rear, DOOR_FOOT, ROUND.panel],
          archOf(WHEEL.rear, archAt(DOOR_FOOT, true), backArch),
          [DOORS.back, 0.985, ROUND.panel],
          [DOORS.rear, 0.985, ROUND.panel],
        ],
        ARCHED,
      ),
      window: rectangle(0.47, 0.985, 1.13, 1.335),
      moulding: [
        DOORS.rear + 0.012,
        WHEEL.rear - Math.sqrt(ARCH.radius ** 2 - (0.615 - ARCH.y) ** 2) - 0.02,
      ],
      handle: 1.05,
    },
  }
  for (const side of SIDES) {
    const frame = skin(side),
      hand = side > 0 ? 'Right' : 'Left'
    for (const [place, shape] of Object.entries(shapes)) {
      const door = drawing.part(`door${place}${hand}`, root, [side * SIDE, 0.68, shape.from])
      drawing.draw(door, 'panel', slab(shape.skin, frame, 0.88, SIDE, [0, 0.018]))
      drawing.draw(door, 'interior', slab(shape.skin, frame, 0.845, 0.88))
      const [m0, m1] = shape.moulding
      drawing.draw(
        door,
        'chrome',
        // The window sill's chrome, along the glass's foot; the door's top painted outside it.
        slab(
          outline(rectangle(shape.from + 0.01, 0.972, shape.to - 0.01, 0.993, 0.008)),
          frame,
          HOUSE.baseX - 0.015,
          HOUSE.baseX + 0.025,
          [0, ROUND.trim],
          2,
        ),
        slab(
          outline(rectangle(m0, 0.6, m1, 0.63, 0.012)),
          frame,
          0.99,
          SIDE + 0.012,
          [0, 0.008],
          2,
        ),
        slab(
          outline(rectangle(shape.handle - 0.07, 0.855, shape.handle + 0.07, 0.885, 0.012)),
          frame,
          0.99,
          SIDE + 0.016,
          [0, 0.008],
          2,
        ),
      )
      if (place === 'Rear')
        drawing.draw(
          door,
          'chrome',
          slab(
            lip(WHEEL.rear, archAt(DOOR_FOOT, true), backArch),
            frame,
            0.985,
            SIDE + 0.008,
            [0, ROUND.trim],
            2,
          ),
        )
      // The window, at its foot's middle, where it would slide down into the door.
      const opening = outline(onSide(shape.window))
      const middle = (shape.window[0][0] + shape.window[1][0]) / 2
      const pane = drawing.part(
        `window${place}${hand}`,
        door,
        pointIn(houseSide(side), [middle, upSide(0.985)], -0.027),
      )
      drawing.draw(pane, 'glass', slab(opening, houseSide(side), -0.03, -0.024))
      if (place === 'Front') mirror(drawing, door, side, hand)
    }
  }
}

/** A wing mirror on its door, at its mount: a chrome foot, an arm, a round head facing back. */
function mirror(drawing: Drawing, door: string, side: Side, hand: string) {
  const mount: V3 = [side * 0.995, 1, -0.48]
  const part = drawing.part(`mirror${hand}`, door, mount)
  drawing.draw(
    part,
    'chrome',
    roundedBox([0.05, 0.03, 0.09], [side * 1.0, 1.0, -0.48], 0.012),
    roundedBox([0.06, 0.02, 0.028], [side * 1.04, 1.025, -0.47], 0.008),
    lathe(
      [
        [0, -0.035],
        [0.035, -0.03],
        [0.055, -0.016],
        [0.062, 0],
        [0.062, 0.006],
        [0.056, 0.008],
        [0, 0.008],
      ],
      { origin: [side * 1.07, 1.05, -0.47], axis: [0, 0, 1], from: [1, 0, 0], toward: [0, 1, 0] },
      20,
    ),
  )
}

/** The bumpers: a wide chrome bar wrapped round the corners, its top and bottom rounded, a black
 *  rubber strip along its face and two rubber guards, a blank plate between them; the front one
 *  carries the parking lamps. Each hangs from its mount behind its middle. */
function bumpers(drawing: Drawing, root: string) {
  for (const [name, towards, y0] of [
    ['bumperFront', -1, 0.3],
    ['bumperRear', 1, 0.32],
  ] as const) {
    const face = towards * BUMPER,
      mount = towards * (TAIL + 0.02),
      y1 = y0 + 0.2
    const bumper = drawing.part(name, root, [0, y0 + 0.1, mount])
    const plan = outline(
      [
        [-0.995, towards * 2.42],
        [-SIDE, face, 0.2],
        [SIDE, face, 0.2],
        [0.995, towards * 2.42],
        [0.9, towards * 2.42],
        [0.9, towards * TAIL, 0.08],
        [-0.9, towards * TAIL, 0.08],
        [-0.9, towards * 2.42],
      ].map(([x, z, r]) => [x, z, r] as Corner),
    )
    drawing.draw(bumper, 'chrome', slab(plan, above, y0, y1, [0.04, 0.04]))
    const strip = outline(
      rectangle(-0.78, face - towards * 0.005, 0.78, face + towards * 0.012, 0.008),
    )
    drawing.draw(
      bumper,
      'trim',
      slab(strip, above, y0 + 0.085, y0 + 0.125, [0.008, 0.008], 2),
      ...[-0.3, 0.3].map((x) => roundedBox([0.065, 0.22, 0.06], [x, y0 + 0.1, face], 0.02)),
    )
    drawing.draw(
      bumper,
      'plate',
      roundedBox([0.3, 0.15, 0.008], [0, y0 + 0.105, face + towards * 0.017], 0.006),
    )
    if (towards < 0)
      drawing.draw(
        bumper,
        'indicator',
        ...[-0.6, 0.6].map((x) =>
          roundedBox([0.16, 0.045, 0.014], [x, y0 + 0.045, face - 0.002], 0.006),
        ),
      )
  }
}

/** The front: a grille of chrome bars in a chrome surround, and either side a chrome housing of two
 *  round headlamps, each lens in its bezel. The lenses are the headlamps' material, dark till lit. */
function front(drawing: Drawing, root: string) {
  const face = -NOSE,
    bars = (corners: Corner[], from: number, to: number, round = 0.008) =>
      slab(outline(corners), end(-1), face + from, face + to, [0, round], 2)
  const grille = drawing.part('grille', root, [0, 0.7, NOSE])
  drawing.draw(
    grille,
    'chrome',
    bars(rectangle(-0.405, 0.845, 0.405, 0.875, 0.012), -0.005, 0.035),
    bars(rectangle(-0.405, 0.525, 0.405, 0.555, 0.012), -0.005, 0.035),
    bars(rectangle(-0.405, 0.525, -0.375, 0.875, 0.012), -0.005, 0.035),
    bars(rectangle(0.375, 0.525, 0.405, 0.875, 0.012), -0.005, 0.035),
    ...Array.from({ length: 17 }, (_, k) =>
      bars(rectangle(-0.366 + k * 0.045, 0.555, -0.354 + k * 0.045, 0.845), 0, 0.025, 0.003),
    ),
    ...[0.648, 0.74].map((y) => bars(rectangle(-0.375, y, 0.375, y + 0.012), 0, 0.015, 0.003)),
  )
  for (const side of SIDES) {
    const hand = side > 0 ? 'Right' : 'Left'
    const lamps = drawing.part(`headlamp${hand}`, root, [side * 0.635, 0.72, NOSE])
    const housing = (corners: Corner[], to = 0.032) => bars(mirrored(corners, side), -0.005, to)
    drawing.draw(
      lamps,
      'chrome',
      housing(rectangle(0.44, 0.795, 0.83, 0.82, 0.01)),
      housing(rectangle(0.44, 0.62, 0.83, 0.645, 0.01)),
      housing(rectangle(0.44, 0.62, 0.465, 0.82, 0.01)),
      housing(rectangle(0.805, 0.62, 0.83, 0.82, 0.01)),
      housing(rectangle(0.628, 0.645, 0.642, 0.795), 0.025),
    )
    for (const x of [0.535, 0.735]) {
      const axis = {
        origin: [side * x, 0.72, NOSE - 0.012] as V3,
        axis: [0, 0, -1] as V3,
        from: [1, 0, 0] as V3,
        toward: [0, 1, 0] as V3,
      }
      drawing.draw(
        lamps,
        'headlamp',
        lathe(
          [
            [0.073, 0],
            [0.073, 0.004],
            [0.062, 0.012],
            [0.04, 0.019],
            [0, 0.022],
          ],
          axis,
          24,
        ),
      )
      drawing.draw(
        lamps,
        'chrome',
        lathe(
          [
            [0.072, 0],
            [0.086, 0],
            [0.088, 0.008],
            [0.083, 0.015],
            [0.075, 0.012],
            [0.072, 0],
          ],
          axis,
          24,
        ),
      )
    }
    // A small amber marker on the fender's side, ahead of the arch.
    drawing.draw(
      lamps,
      'indicator',
      slab(
        outline(rectangle(-2.47, 0.66, -2.35, 0.7, 0.01)),
        skin(side),
        SIDE - 0.004,
        SIDE + 0.008,
        [0, 0.004],
        2,
      ),
    )
  }
}

/** The tail lamps: a red lens each side wrapped round the rear corner onto the side, on a chrome
 *  bezel, two chrome ribs across it. */
function rear(drawing: Drawing, root: string) {
  // A band round the corner: its outer and inner faces off the rear panel (`behind`) and off the
  // side (`aside`), from `start` across to the corner and forward along the side to `wrap`.
  const band = (behind: P2, aside: P2, start: number, wrap: number, rounded: number): Corner[] => [
    [start, TAIL + behind[0]],
    [SIDE + aside[0], TAIL + behind[0], rounded],
    [SIDE + aside[0], wrap],
    [SIDE + aside[1], wrap],
    [SIDE + aside[1], TAIL + behind[1], 0.03],
    [start, TAIL + behind[1]],
  ]
  for (const side of SIDES) {
    const hand = side > 0 ? 'Right' : 'Left'
    const lamp = drawing.part(`tailLamp${hand}`, root, [side * 0.66, 0.735, TAIL + 0.01])
    const plan = (corners: Corner[]) => outline(mirrored(corners, side))
    drawing.draw(
      lamp,
      'tailLamp',
      slab(
        plan(band([0.022, -0.004], [0.01, -0.01], 0.32, 2.44, 0.05)),
        above,
        0.625,
        0.845,
        [0.006, 0.006],
        2,
      ),
    )
    drawing.draw(
      lamp,
      'chrome',
      slab(
        plan(band([0.016, -0.01], [0.006, -0.014], 0.31, 2.43, 0.045)),
        above,
        0.615,
        0.855,
        [0.005, 0.005],
        2,
      ),
      ...[0.7, 0.77].map((y) =>
        slab(
          plan(band([0.026, -0.002], [0.014, -0.008], 0.33, 2.45, 0.053)),
          above,
          y,
          y + 0.008,
          [0.003, 0.003],
          1,
        ),
      ),
    )
  }
}

/** The windscreen and the rear window: thin glass in their planes, their edges under the pillars,
 *  the roof and the chrome; each hangs from its middle. */
function glass(drawing: Drawing, root: string) {
  const middle = (frame: Frame, rise: number) => pointIn(frame, [0, rise / 2], -0.005)
  const windscreen = drawing.part('windscreen', root, middle(screen, SCREEN_RISE))
  drawing.draw(
    windscreen,
    'glass',
    slab(
      outline([
        [-0.905, -0.03],
        [0.905, -0.03],
        [0.741, SCREEN_RISE + 0.012],
        [-0.741, SCREEN_RISE + 0.012],
      ]),
      screen,
      -0.008,
      -0.002,
    ),
  )
  const rearWindow = drawing.part('rearWindow', root, middle(back, BACK_RISE))
  drawing.draw(
    rearWindow,
    'glass',
    slab(
      outline([
        [-0.64, -0.02],
        [0.64, -0.02],
        [0.575, BACK_RISE + 0.01],
        [-0.575, BACK_RISE + 0.01],
      ]),
      back,
      -0.012,
      -0.006,
    ),
  )
}

/** The cabin seen through the glass: two bench seats, the dash, the carpet, the headliner, the
 *  parcel shelf, the mirror; and the steering wheel on its column, in a part of its own turned to
 *  face the driver, its local z the column's axis, so that turning it about z steers it. */
function cabin(drawing: Drawing, root: string, lift: number) {
  const cabin = drawing.part('interior', root, [0, lift, 0])
  const across = (corners: Corner[], half: number, round = 0.04) =>
    slab(outline(corners), skin(1), -half, half, [round, round], 2)
  drawing.draw(
    cabin,
    'interior',
    roundedBox([1.62, 0.13, 0.52], [0, 0.52, 0.28], 0.05),
    across(
      [
        [0.5, 0.55, 0.05],
        [0.63, 0.55, 0.05],
        [0.7, 1.1, 0.05],
        [0.57, 1.1, 0.05],
      ],
      0.81,
    ),
    // The rear bench between the wheel wells, its back full width over them.
    roundedBox([0.94, 0.13, 0.5], [0, 0.52, 1.18], 0.05),
    across(
      [
        [1.4, 0.55, 0.05],
        [1.47, 0.55, 0.03],
        [1.495, 0.86, 0.03],
        [1.43, 0.86, 0.03],
      ],
      0.47,
    ),
    across(
      [
        [1.47, 0.84, 0.05],
        [1.6, 0.84, 0.05],
        [1.66, 1.0, 0.05],
        [1.51, 1.0, 0.05],
      ],
      0.81,
    ),
    slab(outline(rectangle(-0.72, 0.1, 0.72, 1.26, 0.04)), above, 1.3, 1.33, [0.01, 0]),
  )
  drawing.draw(
    cabin,
    'cabin',
    across(
      [
        [-0.64, 0.62, 0.03],
        [-0.64, 0.975, 0.03],
        [-0.42, 0.985, 0.03],
        [-0.3, 0.93, 0.03],
        [-0.3, 0.8, 0.03],
        [-0.4, 0.62, 0.03],
      ],
      0.86,
      0.02,
    ),
    slab(
      outline(rectangle(-0.84, DOORS.cowl + 0.02, 0.84, HOUSE.backFoot - 0.04)),
      above,
      0.38,
      0.4,
    ),
    slab(outline(rectangle(-0.84, 1.55, 0.84, 1.78)), above, 0.955, 0.985),
    roundedBox([0.24, 0.06, 0.03], [0, 1.27, 0.01], 0.012),
    // The rear wheel wells' tops, seen from the cabin: their wells' arches from the cabin side.
    ...([-1, 1] as const).map((side) =>
      lathe(
        [
          [ARCH.well + 0.006, 0.52],
          [ARCH.well + 0.006, 0.845],
        ],
        { origin: [0, ARCH.y, WHEEL.rear], axis: [side, 0, 0], from: [0, 0, 1], toward: [0, 1, 0] },
        16,
        0,
        PI,
      ),
    ),
  )
  // The column, 24° off the horizontal, rises toward the driver, who sits on the left.
  const tilt = Math.atan2(0.45, 1)
  const wheel = drawing.part('steeringWheel', cabin, [-0.38, 0.86, -0.2], {
    turn: [-tilt, 0, 0],
    local: true,
  })
  const axis = {
    origin: [0, 0, 0] as V3,
    axis: [0, 0, 1] as V3,
    from: [1, 0, 0] as V3,
    toward: [0, 1, 0] as V3,
  }
  const ring = Array.from({ length: 11 }, (_, k): P2 => {
    const angle = (k / 10) * TAU
    return [0.19 + 0.014 * Math.cos(angle), 0.014 * Math.sin(angle)]
  })
  drawing.draw(
    wheel,
    'cabin',
    lathe(ring, axis, 32),
    lathe(
      [
        [0.045, -0.02],
        [0.05, 0],
        [0.04, 0.02],
        [0, 0.025],
      ],
      axis,
      16,
    ),
    lathe(
      [
        [0.025, -0.4],
        [0.025, -0.02],
      ],
      axis,
      12,
    ),
    ...[0, PI, PI + HALF_PI].map((angle) => {
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      return slab(
        outline(rectangle(0.04, -0.012, 0.18, 0.012, 0.006)),
        { origin: [0, 0, 0], u: [c, s, 0], v: [-s, c, 0], n: [0, 0, 1] },
        -0.008,
        0.006,
        [0.004, 0.004],
        1,
      )
    }),
  )
}

/** The tyre's section, `[radius, across]`, counterclockwise: the inner bead, the inner wall, the
 *  tread and its three grooves, the outer wall, the bead seat back to the start. */
const TYRE: P2[] = (() => {
  const { radius: R, width } = WHEEL,
    half = width / 2
  const wall: P2[] = [
    [0.205, 0.094],
    [0.235, 0.108],
    [0.285, half],
    [0.322, 0.11],
    [0.345, 0.098],
    [R - 0.004, 0.082],
    [R, 0.066],
  ]
  const grooves = [-0.04, 0, 0.04].flatMap((h): P2[] => [
    [R, h - 0.0045],
    [R - 0.009, h - 0.0045],
    [R - 0.009, h + 0.0045],
    [R, h + 0.0045],
  ])
  const inner = wall.map(([r, h]): P2 => [r, -h])
  return [...inner, ...grooves, ...[...wall].reverse(), inner[0]]
})()

/** The wheels: each a tyre with a whitewall on its outer side, the steel rim's lip, and the full
 *  chrome wheel cover, in a part of its own hung at the wheel's outer face — it flies off in a
 *  crash. The wheel, its tyre, hangs from the body at its centre as it rests on the ground. */
function wheels(drawing: Drawing, root: string) {
  const names: string[] = []
  for (const [axle, place] of [
    [WHEEL.front, 'Front'],
    [WHEEL.rear, 'Rear'],
  ] as const)
    for (const side of [-1, 1] as const) {
      const hand = side > 0 ? 'Right' : 'Left'
      const centre: V3 = [side * WHEEL.x, WHEEL.radius, axle]
      const axis = {
        origin: centre,
        axis: [side, 0, 0] as V3,
        from: [0, 0, 1] as V3,
        toward: [0, 1, 0] as V3,
      }
      // The wheel is its tyre, as the kit's is: a mesh the vehicle turns.
      const wheel = drawing.part(`wheel${place}${hand}`, root, centre, { self: 'rubber' })
      names.push(wheel)
      drawing.draw(wheel, 'rubber', lathe(TYRE, axis, 36))
      drawing.draw(
        wheel,
        'whitewall',
        lathe(
          [
            [0.298, 0.1141],
            [0.285, 0.1155],
            [0.26, 0.1125],
            [0.238, 0.1098],
          ],
          axis,
          36,
        ),
      )
      drawing.draw(
        wheel,
        'rim',
        lathe(
          [
            [0.206, 0.07],
            [0.212, 0.092],
            [0.208, 0.099],
            [0.198, 0.097],
            [0.19, 0.088],
            [0.17, 0.07],
            [0, 0.05],
          ],
          axis,
          36,
        ),
        lathe(
          [
            [0, -0.02],
            [0.206, -0.07],
          ],
          axis,
          24,
        ),
      )
      const face = 0.1
      const hubcap = drawing.part(`hubcap${place}${hand}`, wheel, [
        centre[0] + side * face,
        centre[1],
        centre[2],
      ])
      drawing.draw(
        hubcap,
        'chrome',
        // Its back, closed: a cover off its wheel is a whole thing.
        lathe(
          [
            [0, 0.09],
            [0.192, 0.088],
          ],
          axis,
          24,
        ),
        lathe(
          [
            [0.192, 0.088],
            [0.194, 0.094],
            [0.188, 0.102],
            [0.17, 0.106],
            [0.15, 0.104],
            [0.13, 0.108],
            [0.095, 0.113],
            [0.07, 0.116],
            [0.066, 0.124],
            [0.058, 0.13],
            [0.03, 0.134],
            [0, 0.135],
          ],
          axis,
          36,
        ),
        // Ten fins round the dish, the turbine look of the period.
        ...Array.from({ length: 10 }, (_, k) => {
          const angle = (k / 10) * TAU,
            [c, s] = [Math.cos(angle), Math.sin(angle)]
          const out: V3 = [0, s, c],
            round: V3 = [0, c, -s]
          const origin: V3 = [
            centre[0] + side * 0.106,
            centre[1] + s * 0.125,
            centre[2] + c * 0.125,
          ]
          return slab(
            outline(rectangle(-0.028, -0.008, 0.028, 0.008)),
            { origin, u: out, v: round, n: [side, 0, 0] },
            0,
            0.006,
            [0, 0.003],
            1,
          )
        }),
      )
      drawing.draw(
        hubcap,
        'trim',
        lathe(
          [
            [0.162, 0.1068],
            [0.146, 0.1068],
          ],
          axis,
          36,
        ),
      )
    }
  return names
}

/** The police light bar, drawn about its mount on the roof: a black base, a red lens on the left
 *  and a blue on the right (the light bar's materials, dark till lit), a chrome housing between
 *  them, chrome feet. */
export function lightBar() {
  const sheets: [Slot, Sheet][] = [
    ['trim', roundedBox([1.22, 0.05, 0.26], [0, 0.035, 0], 0.015)],
    ['beaconRed', roundedBox([0.56, 0.12, 0.22], [-0.31, 0.11, 0], 0.05, 3)],
    ['beaconBlue', roundedBox([0.56, 0.12, 0.22], [0.31, 0.11, 0], 0.05, 3)],
    ['chrome', roundedBox([0.08, 0.1, 0.2], [0, 0.1, 0], 0.015)],
    ['chrome', roundedBox([0.04, 0.03, 0.3], [-0.58, 0.012, 0], 0.01)],
    ['chrome', roundedBox([0.04, 0.03, 0.3], [0.58, 0.012, 0], 0.01)],
  ]
  return sheets
}

/** Where the light bar's mount stands on the roof: on its crown, over the B pillars. */
const LIGHT_BAR_MOUNT: V3 = [0, ROOF, 0.5]

/**
 * The sedan drawn: the body (`root`, the core its wells show, the part a vehicle carries) and
 * every part hung from it, in the ground's frame. The body's own origin stands `lift` above the
 * ground.
 * @returns The drawing and the wheels' parts, front left, front right, rear left, rear right.
 */
export function drawSedan(root: string, lift: number) {
  const drawing = new Drawing()
  drawing.part(root, null, [0, lift, 0], { self: 'underbody' })
  drawing.draw(root, 'underbody', core())
  const shell = drawing.part('bodyShell', root, [0, lift, 0])
  for (const side of SIDES) lowerSide(drawing, shell, side)
  ends(drawing, shell)
  glasshouse(drawing, shell)
  lids(drawing, root)
  doors(drawing, root)
  bumpers(drawing, root)
  front(drawing, root)
  rear(drawing, root)
  glass(drawing, root)
  cabin(drawing, root, lift)
  const wheelParts = wheels(drawing, root)
  drawing.part('lightBarMount', root, LIGHT_BAR_MOUNT)
  return { drawing, wheels: wheelParts }
}
