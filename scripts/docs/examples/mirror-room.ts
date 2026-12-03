import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { SceneGltf } from './gltf-scene.ts'
import { fromGeometry, merge, moved, type Mesh } from './mesh.ts'
import { box, icosphere, torusKnot } from './solids.ts'

/** The room's inside: 10 m square, 4 m high, its floor at zero and its middle at the origin. */
const HALF = 5
const HEIGHT = 4
/** The walls' thickness. */
const WALL = 0.3

/** An axis box from its lower corner to its upper one, its (u, v) in metres. */
const slab = (
  [x0, y0, z0]: readonly [number, number, number],
  [x1, y1, z1]: readonly [number, number, number],
): Mesh => moved(box(x1 - x0, y1 - y0, z1 - z0, 1), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2])

/**
 * `reflections-from-the-scene`: a gallery closed on every side round a mirror ball. Each wall has a
 * colour of its own — teal at the back, Pompeian red on the left, ochre on the right — and the wall
 * behind the camera's usual place (+Z) is white plaster hung with three large canvases, blue,
 * yellow and green: what the ball shows of that wall no image of the screen ever holds, so only the
 * rays traced through the scene can bring it back. The floor is dark polished stone, the ceiling
 * white under dark beams; plaster forms stand on plinths near the walls, a tall flat mirror
 * hangs on the teal wall, and beside it a slatted lantern stripes the white wall. The page lights it.
 */
export async function writeMirrorRoom(directory: string) {
  const gltf = new SceneGltf()
  const stone = gltf.material('polished stone', [0.05, 0.05, 0.055], { roughness: 0.1 }),
    plaster = gltf.material('white plaster', [0.8, 0.78, 0.74], { roughness: 0.9 }),
    teal = gltf.material('deep teal', [0.05, 0.24, 0.29], { roughness: 0.85 }),
    red = gltf.material('pompeian red', [0.58, 0.09, 0.05], { roughness: 0.85 }),
    ochre = gltf.material('ochre', [0.72, 0.46, 0.12], { roughness: 0.85 }),
    beam = gltf.material('dark beams', [0.14, 0.09, 0.06], { roughness: 0.7 }),
    plinth = gltf.material('plinth stone', [0.45, 0.43, 0.4], { roughness: 0.75 }),
    cast = gltf.material('plaster forms', [0.9, 0.89, 0.86], { roughness: 0.8 }),
    chrome = gltf.material('chrome', [0.95, 0.95, 0.95], { roughness: 0.02, metallic: 1 }),
    canvases = [
      gltf.material('blue canvas', [0.08, 0.18, 0.62], { roughness: 0.9 }),
      gltf.material('yellow canvas', [0.86, 0.68, 0.08], { roughness: 0.9 }),
      gltf.material('green canvas', [0.08, 0.42, 0.18], { roughness: 0.9 }),
    ]
  const part = (piece: Mesh, material: number) => [piece, material] as const
  const [h, y, w] = [HALF, HEIGHT, WALL]

  const walls = gltf.mesh('walls', [
    part(slab([-h - w, 0, -h - w], [h + w, y, -h]), teal),
    part(slab([-h - w, 0, -h], [-h, y, h]), red),
    part(slab([h, 0, -h], [h + w, y, h]), ochre),
    part(slab([-h - w, 0, h], [h + w, y, h + w]), plaster),
    part(slab([-h - w, y, -h - w], [h + w, y + 0.2, h + w]), plaster),
  ])
  const floor = gltf.mesh('floor', [part(slab([-h - w, -0.2, -h - w], [h + w, 0, h + w]), stone)])
  // Beams across the ceiling every two metres, a skirting round the floor.
  const trim = gltf.mesh('trim', [
    part(
      merge([-3.75, -1.25, 1.25, 3.75].map((z) => slab([-h, y - 0.3, z - 0.12], [h, y, z + 0.12]))),
      beam,
    ),
    part(
      merge([
        slab([-h, 0, -h], [h, 0.12, -h + 0.03]),
        slab([-h, 0, h - 0.03], [h, 0.12, h]),
        slab([-h, 0, -h], [-h + 0.03, 0.12, h]),
        slab([h - 0.03, 0, -h], [h, 0.12, h]),
      ]),
      beam,
    ),
  ])
  // The three canvases on the wall behind the camera, 4 cm deep, hung flat on the plaster.
  const hung = gltf.mesh(
    'canvases',
    [-3, 0, 3].map((x, k) => part(slab([x - 1, 1, h - 0.04], [x + 1, 3, h]), canvases[k])),
  )
  // The mirror ball on a low drum, and the plaster forms on their plinths near the walls.
  const ball = gltf.mesh('ball', [
    part(moved(fromGeometry(geometry.cylinder(0.4, 0.45, 0.5, 64)), [0, 0.25, 0]), plinth),
    part(
      moved(
        icosphere(5, () => 0.6),
        [0, 1.1, 0],
      ),
      chrome,
    ),
  ])
  const forms = gltf.mesh('forms', [
    part(
      merge([
        slab([-4, 0, -4], [-3.2, 0.9, -3.2]),
        slab([3.2, 0, -4], [4, 0.7, -3.2]),
        slab([-4, 0, 2.8], [-3.4, 0.5, 3.4]),
      ]),
      plinth,
    ),
    part(
      merge([
        // The knot spans ±0.26 m in height: centred at 1.15 m it rests on its plinth (0.9 m), sunk a centimetre.
        moved(torusKnot([2, 3], 0.32, 0.1, [192, 24]), [-3.6, 1.15, -3.6]),
        moved(
          icosphere(4, () => 0.38),
          [3.6, 1.08, -3.6],
        ),
        moved(fromGeometry(geometry.cylinder(0.12, 0.2, 1.8, 48)), [-3.7, 1.4, 3.1]),
      ]),
      cast,
    ),
  ])
  // A tall flat mirror on the teal wall, right of the ball, in a dark frame: a second mirror,
  // whose whole picture is the room behind the camera.
  const mirror = gltf.mesh('mirror', [
    part(
      merge([
        slab([0.9, 0.55, -h], [2.9, 0.65, -h + 0.08]),
        slab([0.9, 3.15, -h], [2.9, 3.25, -h + 0.08]),
        slab([0.9, 0.55, -h], [1, 3.25, -h + 0.08]),
        slab([2.8, 0.55, -h], [2.9, 3.25, -h + 0.08]),
      ]),
      beam,
    ),
    part(slab([1, 0.65, -h], [2.8, 3.15, -h + 0.05]), chrome),
  ])
  // A lantern on the teal wall, high up right of the mirror: a dark box open towards the white wall, its opening barred by
  // 26 upright slats a centimetre wide with a centimetre and a half between them. The page sets a spot inside it (at
  // 3.35, 3.48, -4.6) whose cone passes wholly through the slats: it throws upright stripes about 20 cm dark and 30 cm
  // lit across the white wall and its canvases, too fine for the coarse distance field the cards' shadows are traced through.
  const [x0, x1, y0, y1, z0, z1] = [3, 3.7, 3.15, 3.8, -h, -4.1]
  const lantern = gltf.mesh('lantern', [
    part(
      merge([
        slab([x0, y0, z0], [x1, y0 + 0.02, z1]),
        slab([x0, y1 - 0.02, z0], [x1, y1, z1]),
        slab([x0, y0, z0], [x0 + 0.02, y1, z1]),
        slab([x1 - 0.02, y0, z0], [x1, y1, z1]),
        slab([x0, y0, z0], [x1, y1, z0 + 0.02]),
        ...Array.from({ length: 26 }, (_, k) => {
          const x = x0 + 0.03 + k * 0.025
          return slab([x - 0.005, y0 + 0.02, z1 - 0.02], [x + 0.005, y1 - 0.02, z1])
        }),
      ]),
      beam,
    ),
  ])
  const children = [walls, floor, trim, hung, ball, forms, mirror, lantern].map((mesh, k) =>
    gltf.node({
      name: ['walls', 'floor', 'trim', 'canvases', 'ball', 'forms', 'mirror', 'lantern'][k],
      mesh,
    }),
  )
  gltf.node({ name: 'gallery', children }, true)
  await gltf.write(directory, 'gallery')
}
