import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { TILES } from './district-textures.ts'
import { block, cuboid, materials, rod, rotated, sign, tower } from './district.ts'
import { disc, lathe, merge, moved, pairs, type Mesh } from './mesh.ts'
import { randomStream, type Vec3 } from './random.ts'
import { box, icosphere } from './solids.ts'
import { FLOOR, SHOP, STOREY, wallsOf, type Module } from './coastal-city-plan.ts'

/**
 * `coastal-city`'s buildings (`coastal-city-meshes.ts`): the long district's blocks of flats and
 * towers (`district.ts`), each module dressed as a 1970s street wears them — a cornice, lettered
 * fascias over the shops, striped awnings, fire escapes down the front, a billboard or a timber
 * water tank on the roof —; and the landmarks the camera frames: a skyscraper of three setbacks
 * under a lit crown, a lookout tower on the hills' summit, a fountain in the park, a pleasure pier
 * with its pavilion, benches. Each part is a mesh and a material of the district's look (`Look`),
 * and of the city's own (`extra`).
 */

export type Look = ReturnType<typeof materials>
export type Parts = readonly (readonly [Mesh, number])[]

/** The materials the dressings wear beyond the district's: three awning stripes, and the timber
 *  of a water tank. */
export interface Extra {
  awnings: readonly number[]
  timber: number
}

const X: Vec3 = [1, 0, 0],
  Z: Vec3 = [0, 0, 1]

/** `parts` with one mesh a material. */
function byMaterial(parts: Parts): [Mesh, number][] {
  const meshes = new Map<number, Mesh[]>()
  for (const [mesh, material] of parts) {
    if (!meshes.has(material)) meshes.set(material, [])
    meshes.get(material)!.push(mesh)
  }
  return [...meshes].map(([material, list]) => [merge(list), material])
}

/** `parts` moved by `offset`. */
const shifted = (parts: Parts, offset: Vec3): [Mesh, number][] =>
  parts.map(([mesh, material]) => [moved(mesh, offset), material])

/** A fire escape down a block's +z face, `width` wide at `x`: a platform at every floor with its
 *  railing, and a stair between each two. */
function fireEscape(look: Look, { floors, depth }: Module, x: number): [Mesh, number][] {
  const metal: Mesh[] = [],
    railing: Mesh[] = [],
    face = depth / 2,
    climb = length2(3, FLOOR)
  for (let floor = 0; floor < floors; floor++) {
    const y = SHOP + floor * FLOOR
    metal.push(cuboid([x, y + 0.03, face + 0.65], [4.2, 0.06, 1.2]))
    railing.push(moved(box(4.2, 0.9, 0.02, 1), [x, y + 0.48, face + 1.25]))
    if (floor + 1 < floors)
      metal.push(
        moved(rotated(box(climb, 0.05, 0.7), Z, (floor % 2 ? 1 : -1) * Math.atan2(FLOOR, 3)), [
          x,
          y + FLOOR / 2,
          face + 0.65,
        ]),
      )
  }
  return [
    [merge(metal), look.metal],
    [merge(railing), look.railing],
  ]
}

/** A timber water tank on four legs at `(x, y, z)`, its cone roofed. */
function waterTank(look: Look, extra: Extra, [x, y, z]: Vec3): [Mesh, number][] {
  const legs = [-1, 1].flatMap((u) =>
    [-1, 1].map((v) =>
      rod([x + u * 1.4, y, z + v * 1.4], [x + u * 1.4, y + 3, z + v * 1.4], 0.12, 6),
    ),
  )
  return [
    [merge(legs), look.metal],
    [moved(lathe(pairs([2.2, 0, 2.2, 4]), 16), [x, y + 3, z]), extra.timber],
    [moved(lathe(pairs([2.4, 0, 0, 1.6]), 16), [x, y + 7, z]), look.roof],
  ]
}

/** The dress of a block of flats: its cornice, fascias, awnings, fire escape, billboard and water
 *  tank, as its module asks. */
function dress(look: Look, extra: Extra, module: Module, facade: number): [Mesh, number][] {
  const { width, depth, features, dress: asked } = module,
    top = wallsOf(module),
    arcade = features.arcade ? 3 : 0,
    parts: [Mesh, number][] = []
  if (asked.cornice)
    parts.push([
      merge([
        cuboid([0, top - 0.1, 0], [width + 1, 0.6, depth + 1]),
        cuboid([0, top - 0.75, 0], [width + 0.6, 0.25, depth + 0.6]),
      ]),
      facade,
    ])
  for (const out of [-1, 1]) {
    const face = out * (depth / 2 - arcade)
    if (asked.fascia !== undefined)
      parts.push([
        sign(
          TILES.lettering[(asked.fascia + (out > 0 ? 0 : 1)) % 4],
          [width * 0.7, 0.9, 0.12],
          [0, 3.6, face + out * 0.08],
        ),
        look.signs,
      ])
    if (asked.awning !== undefined && !arcade) {
      // Under the fascia, over the shop window's top, sloping out over the sidewalk.
      const [tilt, reach, y] = [0.3, 1.8, 2.95],
        edge = (reach / 2) * (1 + Math.cos(tilt))
      parts.push([
        merge([
          moved(rotated(box(width * 0.8, 0.05, reach), X, out * tilt), [
            0,
            y,
            out * (depth / 2 + reach / 2),
          ]),
          cuboid(
            [0, y - (reach / 2) * Math.sin(tilt) - 0.15, out * (depth / 2 + edge)],
            [width * 0.8, 0.3, 0.03],
          ),
        ]),
        extra.awnings[asked.awning % extra.awnings.length],
      ])
    }
  }
  if (asked.fireEscape) parts.push(...fireEscape(look, module, width / 4))
  if (asked.billboard !== undefined)
    parts.push(
      [
        sign(
          TILES.lettering[asked.billboard % 4],
          [Math.min(12, width * 0.6), 3.6, 0.12],
          [0, top + 4.6, 0],
        ),
        look.signs,
      ],
      [
        merge([
          ...[-1, 1].map((u) => rod([u * 3.5, top, 0], [u * 3.5, top + 2.8, 0], 0.12, 6)),
          cuboid([0, top + 2.8, 0.5], [Math.min(12, width * 0.6), 0.05, 0.8]),
        ]),
        look.metal,
      ],
    )
  if (asked.waterTank) parts.push(...waterTank(look, extra, [-width / 4, top, depth / 5]))
  return parts
}

/** A building module's model: a district block of flats in its dress, or a district tower. */
export function moduleParts(
  look: Look,
  extra: Extra,
  module: Module,
  seed: number,
): [Mesh, number][] {
  if (module.kind === 'tower')
    return byMaterial(tower(look, module.width, module.floors, module.features))
  const facade = look.facades[module.facade],
    { width, depth, floors, features } = module
  return byMaterial([
    ...block(look, randomStream(seed), width, depth, floors, facade, features),
    ...dress(look, extra, module, facade),
  ])
}

/** The crown tower: three setbacks of the district's tower, 40, 30 and 20 m square, under a crown
 *  of lit rings round a spire; some 220 m high. */
export function crownTower(look: Look): [Mesh, number][] {
  const setbacks: [number, number][] = [
    [40, 28],
    [30, 12],
    [20, 8],
  ]
  const parts: [Mesh, number][] = []
  let y = 0
  for (const [width, floors] of setbacks) {
    parts.push(...shifted(tower(look, width, floors), [0, y, 0]))
    y += floors * STOREY
  }
  // Lit rings a quarter of a metre proud of the spire.
  const rings = [
    [2, 7.95],
    [8, 6.75],
    [14, 5.25],
    [20, 3.75],
  ].map(([rise, radius]) =>
    moved(lathe(pairs([radius, 0, radius, 0.8]), 32, { caps: false }), [0, y + rise, 0]),
  )
  parts.push(
    [
      moved(lathe(pairs([8, 0, 7, 6, 5.5, 12, 4, 18, 2.5, 24, 0.5, 44, 0, 48]), 32), [0, y, 0]),
      look.metal,
    ],
    [merge(rings), look.display],
    [moved(icosphere(1), [0, y + 48.5, 0], [0.5, 0.5, 0.5]), look.lamp],
  )
  return byMaterial(parts)
}

/** The lookout on the hills' summit: a concrete shaft 30 m high, a glazed gallery behind a railing,
 *  a disc roof and a mast with a red light. */
export function lookout(look: Look): [Mesh, number][] {
  const concrete = look.facades[2]
  return byMaterial([
    [lathe(pairs([3.2, 0, 2.4, 4, 1.7, 26, 1.7, 30]), 24), concrete],
    [moved(lathe(pairs([6, 0, 6, 1.5]), 32), [0, 30, 0]), concrete],
    [moved(lathe(pairs([5.4, 0, 5.4, 2.6]), 32, { caps: false }), [0, 31.5, 0]), look.shop],
    [
      moved(lathe(pairs([6, 0, 6, 1.1]), 48, { caps: false, repeat: [36, 1.1] }), [0, 31.5, 0]),
      look.railing,
    ],
    [moved(lathe(pairs([6.4, 0, 6.4, 0.5, 0, 1.3]), 32), [0, 34.1, 0]), look.roof],
    [rod([0, 35.4, 0], [0, 50, 0], 0.12, 6), look.metal],
    [moved(icosphere(1), [0, 50.3, 0], [0.4, 0.4, 0.4]), look.lamp],
  ])
}

/** The park's fountain: a stone basin 12 m across, its water, a column of two bowls. */
export function fountain(look: Look, stone: number): [Mesh, number][] {
  return byMaterial([
    [
      lathe(
        // The basin; the column and its lower bowl; the column above and its upper bowl.
        pairs(
          [6, 0, 6, 0.7, 5.6, 0.7, 5.6, 0.25],
          [0.9, 0.25, 0.8, 2, 1.8, 2.2, 1.8, 2.4],
          [0.4, 2.5, 0.3, 3.6, 0.9, 3.8, 0, 3.9],
        ),
        32,
      ),
      stone,
    ],
    [disc(5.6, 0.6, 32), look.water],
  ])
}

/** A park bench: two slatted planks, a back, two iron legs. */
export function bench(look: Look, extra: Extra): [Mesh, number][] {
  return [
    [
      merge([
        cuboid([0, 0.45, 0.1], [1.8, 0.05, 0.2]),
        cuboid([0, 0.45, -0.15], [1.8, 0.05, 0.2]),
        cuboid([0, 0.78, -0.3], [1.8, 0.25, 0.04]),
      ]),
      extra.timber,
    ],
    [merge([-0.75, 0.75].map((x) => cuboid([x, 0.4, -0.05], [0.06, 0.8, 0.55]))), look.metal],
  ]
}

/** The pleasure pier: a timber deck `length` metres along +z and 10 wide, its top at the foot, on
 *  posts down past the seabed, railed on both sides, a round pavilion under a dome at its end. */
export function pleasurePier(look: Look, extra: Extra, length: number): [Mesh, number][] {
  const posts: Mesh[] = []
  for (let z = 4; z < length; z += 8)
    for (const x of [-4.4, 0, 4.4])
      posts.push(moved(lathe(pairs([0.3, -12, 0.3, -0.4]), 8), [x, 0, z]))
  const end = length + 6
  return byMaterial([
    [cuboid([0, -0.2, length / 2], [10, 0.4, length]), extra.timber],
    [cuboid([0, -0.2, end], [18, 0.4, 14]), extra.timber],
    [merge(posts), look.metal],
    [
      merge(
        [-1, 1].map((side) => moved(box(0.02, 1.1, length, 1), [side * 4.95, 0.55, length / 2])),
      ),
      look.railing,
    ],
    [moved(lathe(pairs([8, 0, 8, 5]), 32), [0, 0, end]), look.facades[1]],
    [moved(lathe(pairs([8.05, 1.2, 8.05, 3.6]), 32, { caps: false }), [0, 0, end]), look.shop],
    [
      moved(lathe(pairs([8.6, 0, 8.2, 2, 7.2, 4, 5.4, 5.8, 3, 7, 0, 7.6]), 32), [0, 5, end]),
      look.facades[4],
    ],
    [rod([0, 12.4, end], [0, 15, end], 0.08, 6), look.metal],
  ])
}

/** A suspension bridge's tower on a road along x: two legs from the seabed `foot` to `rise` metres
 *  over the deck at `deck`, `apart` metres across the road, joined by a beam under the deck and
 *  three over it; and the height of its saddles. */
export function bridgeTower(foot: number, deck: number, apart: number, rise: number) {
  const top = deck + rise,
    legs = [-1, 1].map((side) =>
      cuboid([0, (foot + top) / 2, (side * apart) / 2], [3.2, top - foot, 2.4]),
    )
  const beams = [deck - 2, deck + 22, deck + 44, top - 1].map((y) =>
    cuboid([0, y, 0], [2.4, 2, apart]),
  )
  return { mesh: merge([...legs, ...beams]), top }
}
