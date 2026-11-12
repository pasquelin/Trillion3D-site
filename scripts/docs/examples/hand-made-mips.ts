import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ddsBc1, type Rgba8 } from './image-files.ts'
import { SceneGltf } from './gltf-scene.ts'
import { fromGeometry, merge, moved } from './mesh.ts'
import { randomStream } from './random.ts'
import { box } from './solids.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { ceilDiv } from '#engine/packages/math/src/scalar/integers.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'

/**
 * `hand-made-mip-levels`: a tiled plaza running to the horizon, cut down its middle by a stone
 * strip. Both halves wear the same picture at full size — cream and terracotta tiles — written as
 * a DirectDraw Surface (DDS) in BC1 blocks. The right half's file stores that one level, and the
 * compiler computes every smaller one. The left half's file stores all ten levels, and the nine
 * smaller ones are painted by hand: each its own colour, its number written in every cell of 32
 * texels. The compiler keeps a file's stored levels as they are and computes only past them
 * (`texture/reduce.rs`, `chain`), so the left half shows, band by band, which level the engine reads.
 */

/** Texels across the picture at full size; the plaza repeats it every `METRES`. */
const SIZE = 512,
  METRES = 4,
  // The plaza: two halves of `HALF` metres across, from `NEAR` behind the start to `FAR` ahead —
  // wide enough that their outer edges, like the far end, lie in the page's haze.
  HALF = 400,
  NEAR = 30,
  FAR = 640,
  STRIP = 0.6

/** Each hand-made level's colour, level 1 to 9: warm near, cool far, as the light of a sunset. */
const LEVEL_COLOURS: readonly (readonly [number, number, number])[] = [
  [242, 193, 78],
  [240, 138, 75],
  [232, 93, 117],
  [192, 75, 158],
  [123, 79, 201],
  [63, 111, 216],
  [47, 166, 201],
  [47, 181, 143],
  [124, 196, 79],
]

/** A picture of `size` texels a side, each the mean of four by four samples of `colour(x, y)`,
 *  `(x, y)` in texels from the top left: shapes drawn with soft edges. */
function drawn(size: number, colour: (x: number, y: number) => readonly number[]): Rgba8 {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0]
      for (let s = 0; s < 16; s++) {
        const value = colour(x + ((s % 4) + 0.5) / 4, y + ((s >> 2) + 0.5) / 4)
        for (let c = 0; c < 3; c++) sum[c] += value[c]
      }
      for (let c = 0; c < 3; c++) data[(y * size + x) * 4 + c] = Math.round(sum[c] / 16)
      data[(y * size + x) * 4 + 3] = 255
    }
  return { width: size, height: size, data }
}

/** The distance from `(px, py)` to the segment from `(ax, ay)` to `(bx, by)`. */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const [dx, dy] = [bx - ax, by - ay]
  const t = clampLowWins(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1)
  return length2(px - ax - t * dx, py - ay - t * dy)
}

/** The seven segments of a digit in a box 0.56 wide and 1 high: top, top right, bottom right,
 *  bottom, bottom left, top left, middle. */
const SEGMENTS = [
  [0.08, 0, 0.48, 0],
  [0.56, 0.06, 0.56, 0.44],
  [0.56, 0.56, 0.56, 0.94],
  [0.08, 1, 0.48, 1],
  [0, 0.56, 0, 0.94],
  [0, 0.06, 0, 0.44],
  [0.08, 0.5, 0.48, 0.5],
]
/** The segments each digit lights. */
const DIGITS = [
  '012345',
  '12',
  '01643',
  '01632',
  '5612',
  '05623',
  '056432',
  '012',
  '0123456',
  '012356',
]

/** Whether `(x, y)`, in a digit's box, lies on digit `digit` drawn with strokes `stroke` wide. */
function onDigit(digit: number, x: number, y: number, stroke: number) {
  for (const segment of DIGITS[digit]) {
    const [ax, ay, bx, by] = SEGMENTS[Number(segment)]
    if (toSegment(x, y, ax, ay, bx, by) < stroke / 2) return true
  }
  return false
}

/** The full-size picture: eight by eight glazed tiles, cream and terracotta in a checker, each a
 *  little different, set in grey grout, a fine speckle in the glaze. */
function tiles(): Rgba8 {
  const random = randomStream(1912),
    tint = Array.from({ length: 64 }, () => random.uniform(0.9, 1.06)),
    cell = SIZE / 8
  const cream = [226, 210, 178],
    terracotta = [176, 92, 58],
    grout = [104, 98, 92]
  return drawn(SIZE, (x, y) => {
    const [i, j] = [Math.floor(x / cell), Math.floor(y / cell)]
    const [u, v] = [x - i * cell, y - j * cell]
    if (Math.min(u, v, cell - u, cell - v) < 2.2) return grout
    const base = (i + j) % 2 ? terracotta : cream,
      speckle = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
    const grain = 1 + 0.05 * (speckle - Math.floor(speckle) - 0.5)
    return base.map((value) => value * tint[(j % 8) * 8 + (i % 8)] * grain)
  })
}

/** Hand-made level `level` (1 to 9), `size` texels a side: its colour in a checker of cells of 32
 *  texels (or the whole picture, smaller), the level's number in every cell, dark on the light
 *  colours and light on the dark ones. Below 8 texels, the colour alone. Drawn at the same number
 *  of texels in every level, the numbers show at about the same size on screen in every band: a
 *  texel of the level the GPU reads covers about a pixel. At level 1 a cell is one tile. */
function handMade(level: number, size: number): Rgba8 {
  const colour = LEVEL_COLOURS[level - 1],
    cell = Math.min(32, size),
    light = colour.map((value) => Math.min(255, value * 1.12 + 10)),
    luminance = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2],
    ink = luminance > 140 ? [52, 28, 40] : [255, 246, 232]
  return drawn(size, (x, y) => {
    if (size < 8) return colour
    const [i, j] = [Math.floor(x / cell), Math.floor(y / cell)]
    // The digit is 0.7 of the cell high, centred, its strokes an eighth of its height.
    const high = cell * 0.7,
      [left, top] = [(cell - high * 0.56) / 2, (cell - high) / 2]
    const [dx, dy] = [(x - i * cell - left) / high, (y - j * cell - top) / high]
    if (onDigit(level, dx, dy, 0.16)) return ink
    return (i + j) % 2 ? light : colour
  })
}

export async function writeHandMadeMips(directory: string) {
  const full = tiles()
  const levels = [full]
  for (let level = 1, size = SIZE / 2; size >= 1; level++, size /= 2)
    levels.push(handMade(level, size))
  await writeFile(resolve(directory, 'tiles-hand-made.dds'), ddsBc1(levels))
  await writeFile(resolve(directory, 'tiles.dds'), ddsBc1([full]))

  const gltf = new SceneGltf(),
    handMadeTiles = gltf.material('tiles, hand-made levels', [1, 1, 1], {
      roughness: 0.7,
      texture: 'tiles-hand-made.dds',
    }),
    computedTiles = gltf.material('tiles, computed levels', [1, 1, 1], {
      roughness: 0.7,
      texture: 'tiles.dds',
    }),
    stone = gltf.material('dark stone strip', [0.11, 0.105, 0.1], { roughness: 0.35 }),
    pale = gltf.material('pale stone', [0.82, 0.78, 0.7], { roughness: 0.6 })
  // Each half a slab 10 cm thick whose top lies at y = 0, its texture coordinates in metres over
  // `METRES`, so one picture spans four metres on both halves. `geometry.box` runs a top face's v
  // toward −z, away from the eye of every view: the picture's first row would lie nearest the eye
  // and every number would read upside down (a 2 as a 5). v runs toward +z instead, counted down
  // from a whole number of pictures, so the pictures stand upright to an eye looking down −z.
  const length = NEAR + FAR,
    middle = (NEAR - FAR) / 2,
    repeats = ceilDiv(length, METRES),
    half = (side: number) => {
      const slab = box(HALF, 0.1, length, 1 / METRES)
      slab.uvs = slab.uvs.map((value, i) => (i % 2 ? repeats - value : value))
      return moved(slab, [side * (HALF / 2 + STRIP / 2), -0.05, middle])
    }
  // The strip between them, a hand's width proud of the tiles, and a stone post every ten metres
  // along it: marks of distance as the plaza recedes, one mesh placed at every mark.
  const post = merge([
    fromGeometry(geometry.cylinder(0.15, 0.18, 1, 32)),
    moved(fromGeometry(geometry.sphere(0.16, 32, 16)), [0, 0.5, 0]),
  ])
  const marks = Array.from({ length: Math.floor((FAR - 20) / 10) + 3 }, (_, k) => 10 - k * 10)
  const children = [
    gltf.mesh('left half, hand-made levels', [[half(-1), handMadeTiles]]),
    gltf.mesh('right half, computed levels', [[half(1), computedTiles]]),
    gltf.mesh('strip', [[moved(box(STRIP, 0.12, length, 1), [0, -0.04, middle]), stone]]),
  ].map((mesh) => gltf.node({ mesh }))
  children.push(
    gltf.instances(
      'posts',
      gltf.mesh('post', [[post, pale]]),
      marks.flatMap((z) => [0, 0.52, z]),
      marks.flatMap(() => [0, 0, 0, 1]),
      marks.flatMap(() => [1, 1, 1]),
    ),
  )
  gltf.node({ name: 'plaza', children }, true)
  await gltf.write(directory, 'plaza')
}
