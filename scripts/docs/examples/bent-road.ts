import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { DEG2RAD, HALF_PI, TAU } from '#engine/packages/math/src/constants.ts'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { SceneGltf, turn, yaw } from './gltf-scene.ts'
import { empty, fromGeometry, merge, moved, type Mesh } from './mesh.ts'
import { randomStream, snap, type Vec3 } from './random.ts'
import { blur, png, raster, valueNoise } from './raster.ts'
import { box } from './solids.ts'

/**
 * The road's one tile, its verge's one piece a side and its rail's one piece, modelled as Unreal
 * models a spline mesh: their length along X, across them along Y (+Y to the left once bent), up
 * along Z. Each is cut along X every half metre, so that a bend has vertices to curve.
 */
const TILE = 4,
  CUTS = 8,
  /** Half the road's width, kerbs included, and how deep its slab reaches under the surface. */
  HALF = 4.5,
  DEPTH = 1.6,
  /** The banking at its steepest, radians, and the turn radius that asks for it: a gentler turn
   *  banks in proportion to its curvature. */
  BANK = 0.2,
  BANK_RADIUS = 14,
  /** A verge's run outward for each metre it falls: an embankment of about 24°. */
  SLOPE = 2.2,
  /** How far a texture of the road and of the grass reaches: the asphalt's one image spans a tile
   *  along by the road across, the grass's `MOWN` metres a side. */
  MOWN = 16

/** A material per name, as the writer lists them. */
type Paints = Record<
  'asphalt' | 'line' | 'kerbRed' | 'kerbWhite' | 'concrete' | 'steel' | 'grass',
  number
>

/** A flat strip of the tile's top, `y0` to `y1` across, `x0` to `x1` along, cut every half metre;
 *  (u, v) run along the tile and across the whole road, so one image spans the asphalt. */
function strip(y0: number, y1: number, x0 = 0, x1 = TILE): Mesh {
  const mesh = empty(),
    steps = Math.max(1, Math.round(((x1 - x0) / TILE) * CUTS))
  for (let s = 0; s <= steps; s++) {
    const x = x0 + ((x1 - x0) * s) / steps
    mesh.positions.push(x, y0, 0, x, y1, 0)
    mesh.normals.push(0, 0, 1, 0, 0, 1)
    mesh.uvs.push(x / TILE, (y0 + HALF) / (2 * HALF), x / TILE, (y1 + HALF) / (2 * HALF))
  }
  for (let s = 0; s < steps; s++) {
    const a = 2 * s
    // Wound to face +Z: (a → a+2) runs along +X, (a → a+1) across +Y.
    mesh.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  return mesh
}

/**
 * A sheet along the tile from the cross-section point `[y0, z0]` to `[y1, z1]`, cut every half
 * metre, facing `normal` (a direction across, `[0, ny, nz]`); (u, v) in units of `MOWN` metres.
 */
function sheet([y0, z0]: readonly number[], [y1, z1]: readonly number[], normal: Vec3): Mesh {
  const mesh = empty(),
    length = length2(normal[1], normal[2]),
    [ny, nz] = [normal[1] / length, normal[2] / length],
    across = length2(y1 - y0, z1 - z0) / MOWN
  for (let s = 0; s <= CUTS; s++) {
    const x = (TILE * s) / CUTS
    mesh.positions.push(x, y0, z0, x, y1, z1)
    mesh.normals.push(0, ny, nz, 0, ny, nz)
    mesh.uvs.push(x / MOWN, 0, x / MOWN, across)
  }
  // The winding whose face points along `normal`: (a → a+2) is +X, (a → a+1) the section.
  const facesNormal = (y1 - y0) * nz - (z1 - z0) * ny > 0
  for (let s = 0; s < CUTS; s++) {
    const a = 2 * s
    if (facesNormal) mesh.indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    else mesh.indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3)
  }
  return mesh
}

/** The road's tile: asphalt between white edge lines, a centre line dashed once a tile, kerbs of red
 *  and white, a metre each, at both edges, and a concrete slab's sides under it. */
function roadTile(gltf: SceneGltf, paints: Paints) {
  const asphalt = [
    strip(-4.15, -4.0),
    strip(-3.85, -0.08),
    strip(0.08, 3.85),
    strip(4.0, 4.15),
    strip(-0.08, 0.08, 2, 4),
  ]
  const lines = [strip(-4.0, -3.85), strip(3.85, 4.0), strip(-0.08, 0.08, 0, 2)]
  const kerbs: Mesh[][] = [[], []]
  for (let k = 0; k < TILE; k++)
    for (const [y0, y1] of [
      [-HALF, -4.15],
      [4.15, HALF],
    ])
      kerbs[k % 2].push(strip(y0, y1, k, k + 1))
  const sides = [
    sheet([HALF, 0], [HALF, -DEPTH], [0, 1, 0]),
    sheet([-HALF, 0], [-HALF, -DEPTH], [0, -1, 0]),
  ]
  return gltf.mesh('road tile', [
    [merge(asphalt), paints.asphalt],
    [merge(lines), paints.line],
    [merge(kerbs[0]), paints.kerbRed],
    [merge(kerbs[1]), paints.kerbWhite],
    [merge(sides), paints.concrete],
  ])
}

/** A verge's piece on side `side` (+1 the left, -1 the right): grass falling from the road's edge
 *  one metre down and `SLOPE` metres out, a metre of it under the field. Scaled alike on both axes
 *  across (`startScale`, `endScale`), it falls as high as the edge stands and keeps its slope, so
 *  the normals the compiler turns, which take no scale, stay true. */
function vergePiece(gltf: SceneGltf, paints: Paints, side: 1 | -1) {
  const slope = sheet([0, 0], [side * (SLOPE + 0.4), -1.18], [0, side, SLOPE])
  return gltf.mesh(side > 0 ? 'verge left' : 'verge right', [[slope, paints.grass]])
}

/** A box from `[x, y0, z0]` to `[x + TILE, y1, z1]`, its beam cut along X every half metre. */
const beam = (y0: number, y1: number, z0: number, z1: number) => {
  const parts = Array.from({ length: CUTS }, (_, s) =>
    moved(box(TILE / CUTS, y1 - y0, z1 - z0), [
      ((s + 0.5) * TILE) / CUTS,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
    ]),
  )
  return merge(parts)
}

/** The rail's piece: a steel beam at knee height on two posts, two metres apart, sunk 45 cm into
 *  the ground its reference stands on. */
function railPiece(gltf: SceneGltf, paints: Paints) {
  const posts = [0.5, 2.5].map((x) => moved(box(0.12, 0.12, 1.3), [x, -0.08, 0.2]))
  return gltf.mesh('rail piece', [[merge([beam(-0.02, 0.04, 0.5, 0.82), ...posts]), paints.steel]])
}

/**
 * The circuit, metres seen from above (x east, w north, so a left turn is anticlockwise), as a
 * draughtsman lays one out: straights (`[length]`) and arcs (`[radius, degrees]`, left positive)
 * from `ORIGIN`, heading east — a start straight, a sweeping left, the hairpin, a right-hander, a
 * chicane, the back straight and a long left back to the start. The last straight and the last
 * radius are those that close it.
 */
const PIECES: readonly (readonly number[])[] = [
  [100],
  [34, 90],
  [24],
  [14, 180],
  [4],
  [20, -90],
  [8],
  [24, -32],
  [24, 32],
  [52.5639],
  [20.6468, 180],
]
const ORIGIN = [-57, -36] as const,
  /** Where along the first straight its stretches begin: the start line, away from any banking. */
  START = 40

const lengthOf = (piece: readonly number[]) =>
  piece.length === 1 ? piece[0] : piece[0] * Math.abs(piece[1]) * DEG2RAD

/** The circuit `d` metres from `ORIGIN`: its place `[x, z]` on the ground, its heading `[x, z]`
 *  (unit) and its curvature, positive turning left. */
function along(d: number) {
  let [x, w]: number[] = [...ORIGIN],
    h = 0
  for (const piece of PIECES) {
    const length = lengthOf(piece),
      at = Math.min(d, length)
    if (piece.length === 1) {
      x += Math.cos(h) * at
      w += Math.sin(h) * at
    } else {
      const [radius, degrees] = piece,
        sign = Math.sign(degrees),
        [cx, cw] = [x - Math.sin(h) * radius * sign, w + Math.cos(h) * radius * sign]
      h += (sign * at) / radius
      ;[x, w] = [cx + Math.sin(h) * radius * sign, cw - Math.cos(h) * radius * sign]
    }
    if (d <= length)
      return {
        at: [x, -w] as [number, number],
        heading: [Math.cos(h), -Math.sin(h)] as [number, number],
        curvature: piece.length === 1 ? 0 : Math.sign(piece[1]) / piece[0],
      }
    d -= length
  }
  return {
    at: [x, -w] as [number, number],
    heading: [Math.cos(h), -Math.sin(h)] as [number, number],
    curvature: 0,
  }
}

const round = (values: readonly number[]) =>
  values.map((value) => Math.round(snap(value) * 1e6) / 1e6)

/** The asphalt's image: a tile's length along u, the road's width across v — grain, a darker band
 *  of rubber where the cars run, dust toward the kerbs. */
function asphaltImage() {
  const size = 512,
    random = randomStream(23),
    grain = valueNoise(size, 96, 3, random),
    patches = valueNoise(size, 6, 3, random),
    image = raster(size, [0, 0, 0])
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // `y` runs across the road, from its right edge: metres from its centre.
      const across = Math.abs(((y + 0.5) / size) * 2 * HALF - HALF),
        rubber = 1 - 0.28 * Math.exp(-((across / 1.6) ** 4)),
        dust = 1 + 0.16 * Math.max(0, (across - 2.9) / 1.2),
        k = y * size + x,
        tone = 66 * rubber * dust * (0.86 + 0.28 * grain[k]) * (0.93 + 0.14 * patches[k]),
        stone = random.next() < 0.012 ? 1.5 : 1
      image.data.set([tone * stone, tone * stone, tone * stone * 1.04], k * 3)
    }
  return image
}

/** The grass's image, `MOWN` metres a side: stripes a mower left, light and dark, and clumps. */
function grassImage() {
  const size = 256,
    random = randomStream(29),
    clumps = valueNoise(size, 16, 4, random),
    image = raster(size, [0, 0, 0])
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = y * size + x,
        stripe = x < size / 2 ? 1.07 : 0.93,
        shade = stripe * (0.84 + 0.32 * clumps[k])
      image.data.set([74 * shade, 101 * shade, 58 * shade], k * 3)
    }
  return blur(image, 0.8)
}

/**
 * `a-road-bent-by-the-compiler`: a race circuit of about 410 metres on a mown field — a start
 * straight, a sweeping left, a hairpin of 14 m, a right-hander, a chicane, the back straight and a
 * long left —, its road a hundred copies of one straight tile 4 m long, its rail a hundred copies
 * of one straight piece, and where the road stands above the field a verge of one straight piece a
 * side: each node naming the curve the compiler bends its copy along as it cooks the scene
 * (`extras.splineMesh`, the fields of Unreal's spline mesh component). The road's: the two ends
 * and tangents of a cubic Hermite stretch of the circuit — its height that of the banking's lift,
 * its tangents rising with it —, and its banking in the turns (`startRoll`, `endRoll`), leaning
 * into each, its centre lifted so its lower edge stays on the grass. A verge's: the same stretch,
 * moved out to the road's raised edge (`startOffset`, `endOffset`) and scaled to its height
 * (`startScale`, `endScale`). The rail's: moved out past the verge and down to the field. The
 * cluster pages and the colliders are built of the bent copies: the car's wheels find the banking.
 * Empty nodes, `line0`…, mark the centre line for the page's driver; a chequered strip marks the
 * start; pines stand round the field and in the infield. One more road tile, unbent, lies on the
 * grass inside the hairpin.
 */
export async function writeBentRoad(directory: string) {
  await mkdir(resolve(directory, 'textures'), { recursive: true })
  await writeFile(resolve(directory, 'textures/asphalt.png'), png(asphaltImage()))
  await writeFile(resolve(directory, 'textures/grass.png'), png(grassImage()))
  const gltf = new SceneGltf()
  const paints: Paints = {
    asphalt: gltf.material('asphalt', [1, 1, 1], {
      roughness: 0.88,
      texture: 'textures/asphalt.png',
    }),
    line: gltf.material('road paint', [0.82, 0.82, 0.78], { roughness: 0.6 }),
    kerbRed: gltf.material('kerb red', [0.6, 0.06, 0.04], { roughness: 0.7 }),
    kerbWhite: gltf.material('kerb white', [0.86, 0.86, 0.84], { roughness: 0.7 }),
    concrete: gltf.material('concrete', [0.42, 0.41, 0.39], { roughness: 0.92 }),
    steel: gltf.material('galvanised steel', [0.62, 0.64, 0.66], { roughness: 0.35, metallic: 1 }),
    grass: gltf.material('grass', [1, 1, 1], { roughness: 0.95, texture: 'textures/grass.png' }),
  }
  const bark = gltf.material('bark', [0.18, 0.11, 0.06], { roughness: 0.9 }),
    needles = gltf.material('pine needles', [0.03, 0.11, 0.05], { roughness: 0.85 }),
    black = gltf.material('chequer black', [0.03, 0.03, 0.03], { roughness: 0.6 })
  const tile = roadTile(gltf, paints),
    rail = railPiece(gltf, paints),
    verges = { left: vergePiece(gltf, paints, 1), right: vergePiece(gltf, paints, -1) }
  const children: number[] = []

  // The circuit in stretches of about a tile, from the start line on. Each sample's banking comes
  // from how sharply the road turns over its stretch — leaning into the turn, a positive roll to
  // the left —, eased over its neighbours so a turn banks in and out over some twenty metres.
  const total = PIECES.reduce((sum, piece) => sum + lengthOf(piece), 0),
    count = Math.round(total / TILE),
    step = total / count
  const out = Array.from({ length: count }, (_, k) => along((START + k * step) % total))
  const bends = out.map((_, k) => {
    let curvature = 0
    for (let s = 0; s <= 8; s++)
      curvature += along((START + (k - 0.5 + s / 8) * step + total) % total).curvature / 9
    return BANK * clampLowWins(curvature * BANK_RADIUS, -1, 1)
  })
  const ease = [1, 2, 3, 2, 1]
  const banks = bends.map(
    (_, k) =>
      ease.reduce((sum, weight, i) => sum + weight * bends[(k + i - 2 + count) % count], 0) / 9,
  )
  if (Math.abs(banks[0]) > 1e-9) throw new Error('the start line must lie on a straight, unbanked')
  // The road's centre line, lifted so its lower edge meets the grass; the height of its two edges.
  const lift = (k: number) => 0.06 + HALF * Math.sin(Math.abs(banks[k % count]))
  const edge = (k: number, side: 1 | -1) => lift(k) - side * HALF * Math.sin(banks[k % count])
  const centre = (k: number): Vec3 => {
    const { at } = out[k % count]
    return [at[0], lift(k), at[1]]
  }
  // The curve's slope at each sample, a stretch long: along the heading, and up as the lift
  // changes between its neighbours, so a banking transition rises evenly.
  const tangent = (k: number): Vec3 => {
    const [x, z] = out[k % count].heading
    return [x * step, (lift(k + 1) - lift(k - 1 + count)) / 2, z * step]
  }
  // A verge falls from an edge to `fall` below it, a little under the field; the rail stands past
  // the right verge's foot, on the field.
  const fall = (k: number, side: 1 | -1) => edge(k, side) + 0.05
  for (let k = 0; k < count; k++) {
    const curve = {
      startPos: round(centre(k)),
      startTangent: round(tangent(k)),
      endPos: round(centre(k + 1)),
      endTangent: round(tangent(k + 1)),
      splineUpDir: [0, 1, 0],
    }
    const [r0, r1] = [banks[k], banks[(k + 1) % count]]
    // A roll is read as a list of one number (`read.rs`, `number`): a plain number is refused.
    children.push(
      gltf.node({
        name: `road${k}`,
        mesh: tile,
        extras: { splineMesh: { ...curve, startRoll: round([r0]), endRoll: round([r1]) } },
      }),
    )
    // A verge on each side the road stands above the field, upright (no roll): an offset is laid
    // across the curve's frame before any roll, `[left, up]`, here to the banked road's edge.
    for (const side of [1, -1] as const) {
      if (Math.max(edge(k, side), edge(k + 1, side)) < 0.15) continue
      const at = (r: number) => round([side * HALF * Math.cos(r), -side * HALF * Math.sin(r)])
      children.push(
        gltf.node({
          name: `verge${side > 0 ? 'Left' : 'Right'}${k}`,
          mesh: side > 0 ? verges.left : verges.right,
          extras: {
            splineMesh: {
              ...curve,
              startOffset: at(r0),
              endOffset: at(r1),
              startScale: round([fall(k, side), fall(k, side)]),
              endScale: round([fall(k + 1, side), fall(k + 1, side)]),
            },
          },
        }),
      )
    }
    // The rail on the circuit's outer side, its right: out past the right verge's foot and down to
    // the field, its posts upright.
    const railAt = (j: number, r: number) =>
      round([-(HALF * Math.cos(r) + SLOPE * fall(j, -1) + 0.5), -lift(j)])
    children.push(
      gltf.node({
        name: `rail${k}`,
        mesh: rail,
        extras: {
          splineMesh: { ...curve, startOffset: railAt(k, r0), endOffset: railAt(k + 1, r1) },
        },
      }),
    )
    children.push(gltf.node({ name: `line${k}`, translation: round(centre(k)) }))
  }

  // The start: a chequered strip across the road at the first sample, on the start straight.
  const [sx, sy, sz] = centre(0),
    [hx, hz] = out[0].heading
  const squares: Mesh[][] = [[], []]
  for (let i = 0; i < 18; i++)
    for (let j = 0; j < 2; j++)
      squares[(i + j) % 2].push(
        moved(box(0.5, 0.012, 0.5), [-HALF + i * 0.5 + 0.25, 0.006, j * 0.5 + 0.25]),
      )
  children.push(
    gltf.node({
      name: 'start line',
      mesh: gltf.mesh('start line', [
        [merge(squares[0]), paints.kerbWhite],
        [merge(squares[1]), black],
      ]),
      translation: round([sx, sy, sz]),
      rotation: turn([0, 1, 0], Math.atan2(-hx, -hz)),
    }),
  )

  // The field, mown, out to where the haze hides its edge: a plane whose (u, v) run in `MOWN`
  // metres, so its image repeats over it.
  const FIELD = 4000,
    field = empty()
  for (const [x, z] of [
    [-FIELD, -FIELD],
    [FIELD, -FIELD],
    [-FIELD, FIELD],
    [FIELD, FIELD],
  ]) {
    field.positions.push(x, 0, z)
    field.normals.push(0, 1, 0)
    field.uvs.push(x / MOWN, z / MOWN)
  }
  field.indices.push(0, 2, 1, 1, 2, 3)
  children.push(gltf.node({ name: 'field', mesh: gltf.mesh('field', [[field, paints.grass]]) }))

  // Pines: a cone of needles on a trunk, in a ring round the circuit and a few in the infield.
  const pine = gltf.mesh('pine', [
    [moved(fromGeometry(geometry.cylinder(0.25, 0.35, 2.4, 10)), [0, 1.2, 0]), bark],
    [
      merge([
        moved(fromGeometry(geometry.cone(2.6, 6, 14)), [0, 4.8, 0]),
        moved(fromGeometry(geometry.cone(1.9, 4.5, 14)), [0, 7.4, 0]),
      ]),
      needles,
    ],
  ])
  const random = randomStream(17),
    translations: number[] = [],
    rotations: number[] = [],
    scales: number[] = []
  for (let k = 0; k < 170; k++) {
    const angle = random.uniform(0, TAU),
      far = random.uniform(130, 250)
    const [x, z] = [Math.cos(angle) * far * 1.15, Math.sin(angle) * far * 0.8]
    const size = random.uniform(0.75, 1.35)
    translations.push(...round([x, 0, z]))
    rotations.push(...turn([0, 1, 0], random.uniform(0, TAU)))
    scales.push(...round([size, size * random.uniform(0.85, 1.2), size]))
  }
  // And a row in the infield, between the start straight and the back straight.
  for (const [x, z] of [
    [-38, 20],
    [-27, 16],
    [-12, 21],
    [2, 17],
    [16, 21],
    [27, 16],
  ]) {
    const size = random.uniform(0.7, 1.05)
    translations.push(...round([x, 0, z]))
    rotations.push(...turn([0, 1, 0], random.uniform(0, TAU)))
    scales.push(...round([size, size, size]))
  }
  children.push(gltf.instances('pines', pine, translations, rotations, scales))

  // The tile as modelled, unbent, on the grass inside the hairpin, lying as the road beside it
  // runs: its Z, the reference's up, turned to the scene's Y.
  children.push(
    gltf.node({
      name: 'tile as modelled',
      translation: [63, 0.04, -13],
      rotation: yaw(HALF_PI),
      children: [
        gltf.node({
          mesh: tile,
          translation: [-TILE / 2, 0, 0],
          rotation: turn([1, 0, 0], -HALF_PI),
        }),
      ],
    }),
  )

  gltf.node({ name: 'circuit', children }, true)
  await gltf.write(directory, 'circuit')
}
