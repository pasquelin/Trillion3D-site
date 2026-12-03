import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ddsBc1, exr, ktx2Bc7, psd, tga, tiff, type Rgba8, type RgbFloat } from './image-files.ts'
import { SceneGltf, turn } from './gltf-scene.ts'
import { fromGeometry, merge, moved, solid, type Mesh } from './mesh.ts'
import { randomStream, snap } from './random.ts'
import { box } from './solids.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { PI, HALF_PI } from '#engine/packages/math/src/constants.ts'
import { clamp, clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'

/**
 * `pictures-the-compiler-reads`: the front of a café at nightfall, every picture on it in a format
 * the browser cannot open and the compiler reads — each the format a studio would hand over for
 * that kind of picture. The brick wall is a DirectDraw Surface in BC1 blocks, the paving a KTX 2.0
 * in BC7 blocks supercompressed by Zstandard, the ivy a run-length TGA whose alpha cuts its leaves
 * out, the poster a TIFF in deflated strips, the chalkboard a Photoshop document of two layers, and
 * the neon sign an OpenEXR of half floats whose tubes glow up to thirty times white. The files are
 * written byte by byte by `image-files.ts`; every picture is drawn here, in code, and so is the lit
 * shop the window opens on, 1.3 m deep behind its glass, and the lantern of the street lamp.
 */

type Colour = readonly number[]

/** A deterministic hash of two integers and a seed, in [0, 1). */
function hash(i: number, j: number, seed: number) {
  let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(seed, 0x9e3779b9)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth value noise in [0, 1] at `(x, y)`, cells `cell` texels wide, repeating every `period`
 *  cells across and up when given (a picture that tiles), `octaves` finer layers added at half
 *  the strength each. */
function noise(x: number, y: number, cell: number, seed: number, octaves = 3, period = 0) {
  let total = 0,
    weight = 0
  for (let o = 0, amplitude = 1; o < octaves; o++, amplitude /= 2) {
    const size = cell / 2 ** o,
      wrap = period ? period * 2 ** o : 0,
      [u, v] = [x / size, y / size],
      [i, j] = [Math.floor(u), Math.floor(v)],
      [fu, fv] = [u - i, v - j],
      [su, sv] = [fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)],
      at = (a: number, b: number) =>
        hash(
          wrap ? (((i + a) % wrap) + wrap) % wrap : i + a,
          wrap ? (((j + b) % wrap) + wrap) % wrap : j + b,
          seed + o,
        ),
      top = at(0, 0) + (at(1, 0) - at(0, 0)) * su,
      bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * su
    total += amplitude * (top + (bottom - top) * sv)
    weight += amplitude
  }
  return total / weight
}

/** The distance from `(px, py)` to the segment from `a` to `b`. */
function toSegment(
  px: number,
  py: number,
  [ax, ay]: readonly number[],
  [bx, by]: readonly number[],
) {
  const [dx, dy] = [bx - ax, by - ay]
  const t = clampLowWins(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return length2(px - ax - t * dx, py - ay - t * dy)
}

/** The distance from `(px, py)` to the polyline `points`. */
const toLine = (px: number, py: number, points: readonly (readonly number[])[]) =>
  points
    .slice(1)
    .reduce((best, point, k) => Math.min(best, toSegment(px, py, points[k], point)), Infinity)

/** `count + 1` points of the arc round `(cx, cy)` of radius `r` from angle `from` to `to`
 *  (radians, y down). */
const arc = (cx: number, cy: number, r: number, from: number, to: number, count = 24) =>
  Array.from({ length: count + 1 }, (_, k) => {
    const angle = from + ((to - from) * k) / count
    return [cx + r * snap(Math.cos(angle)), cy + r * snap(Math.sin(angle))]
  })

/**
 * A picture painted shape over shape, colours in 0–255 (sRGB as a painter picks them) and a
 * straight alpha in 0–1: each shape's edge is the share of four by four samples inside it.
 */
class Canvas {
  readonly width: number
  readonly height: number
  readonly data: Float64Array
  constructor(width: number, height: number, fill: Colour = [0, 0, 0, 0]) {
    this.width = width
    this.height = height
    this.data = new Float64Array(width * height * 4)
    for (let p = 0; p < width * height; p++)
      for (let c = 0; c < 4; c++) this.data[p * 4 + c] = c === 3 ? (fill[3] ?? 1) : fill[c]
  }
  /** Paints `colour` (a colour, or one at each texel) over what is there, where `inside` holds, in
   *  the texels of `area` `[x0, y0, x1, y1]` (all of them by default), at `opacity`. */
  paint(
    inside: (x: number, y: number) => boolean,
    colour: Colour | ((x: number, y: number) => Colour),
    opacity = 1,
    area: readonly number[] = [0, 0, this.width, this.height],
  ) {
    const [x0, y0] = [Math.max(0, Math.floor(area[0])), Math.max(0, Math.floor(area[1]))],
      [x1, y1] = [
        Math.min(this.width, Math.ceil(area[2])),
        Math.min(this.height, Math.ceil(area[3])),
      ]
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        let hits = 0
        for (let s = 0; s < 16; s++)
          if (inside(x + ((s % 4) + 0.5) / 4, y + ((s >> 2) + 0.5) / 4)) hits++
        if (!hits) continue
        const paint = typeof colour === 'function' ? colour(x + 0.5, y + 0.5) : colour
        this.over(x, y, paint, (hits / 16) * opacity * (paint[3] ?? 1))
      }
  }
  /** Paints every texel with `colour(x, y)`, its alpha its fourth number. */
  shade(colour: (x: number, y: number) => Colour) {
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        const paint = colour(x + 0.5, y + 0.5)
        this.over(x, y, paint, paint[3] ?? 1)
      }
  }
  /** Paints `colour` along `points`, a line `width` wide: each segment's cover measured in its own
   *  bounds, their union the most any of them covers, then composited once — joints are not
   *  painted twice. */
  line(
    points: readonly (readonly number[])[],
    width: number,
    colour: Colour | ((x: number, y: number) => Colour),
    opacity = 1,
  ) {
    const cover = new Float32Array(this.width * this.height)
    const [x0, y0, x1, y1] = around(points, width).map((value, k) =>
      clampLowWins(
        k < 2 ? Math.floor(value) : Math.ceil(value),
        0,
        k % 2 ? this.height : this.width,
      ),
    )
    for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1], points[k]]
      const [sx0, sy0, sx1, sy1] = around([a, b], width)
      for (let y = Math.max(y0, Math.floor(sy0)); y < Math.min(y1, Math.ceil(sy1)); y++)
        for (let x = Math.max(x0, Math.floor(sx0)); x < Math.min(x1, Math.ceil(sx1)); x++) {
          let hits = 0
          for (let s = 0; s < 16; s++)
            if (toSegment(x + ((s % 4) + 0.5) / 4, y + ((s >> 2) + 0.5) / 4, a, b) < width / 2)
              hits++
          cover[y * this.width + x] = Math.max(cover[y * this.width + x], hits / 16)
        }
    }
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const share = cover[y * this.width + x]
        if (!share) continue
        const paint = typeof colour === 'function' ? colour(x + 0.5, y + 0.5) : colour
        this.over(x, y, paint, share * opacity * (paint[3] ?? 1))
      }
  }
  private over(x: number, y: number, colour: Colour, alpha: number) {
    const at = (y * this.width + x) * 4,
      below = this.data[at + 3] * (1 - alpha),
      out = alpha + below
    for (let c = 0; c < 3; c++)
      this.data[at + c] = out ? (colour[c] * alpha + this.data[at + c] * below) / out : colour[c]
    this.data[at + 3] = out
  }
  rgba8(): Rgba8 {
    const data = new Uint8Array(this.width * this.height * 4)
    for (let i = 0; i < data.length; i++)
      data[i] = Math.round(clamp(i % 4 === 3 ? this.data[i] * 255 : this.data[i], 0, 255))
    return { width: this.width, height: this.height, data }
  }
}

/** The bounds of a stroke of width `width` along `points`. */
const around = (points: readonly (readonly number[])[], width: number) => [
  Math.min(...points.map(([x]) => x)) - width,
  Math.min(...points.map(([, y]) => y)) - width,
  Math.max(...points.map(([x]) => x)) + width,
  Math.max(...points.map(([, y]) => y)) + width,
]

/** A stroke `width` wide along `points`. */
const stroke = (
  canvas: Canvas,
  points: readonly (readonly number[])[],
  width: number,
  colour: Colour | ((x: number, y: number) => Colour),
  opacity = 1,
) => canvas.line(points, width, colour, opacity)

/** The brick wall, 512 texels for 2.4 m: 32 courses of eight long bricks in running bond, each
 *  brick its own red or brown, a few burnt dark, in pale mortar, the clay mottled. Tiles. */
function bricks(): Rgba8 {
  const size = 512,
    course = 16,
    length = 64,
    joint = 3
  const clays = [
    [150, 62, 44],
    [168, 78, 52],
    [132, 56, 42],
    [178, 96, 64],
    [120, 48, 38],
    [96, 40, 34],
  ]
  const canvas = new Canvas(size, size, [176, 168, 156, 1])
  canvas.shade((x, y) => {
    const row = Math.floor(y / course),
      shift = row % 2 ? length / 2 : 0,
      column = Math.floor((x + shift) / length),
      [u, v] = [(x + shift) % length, y % course]
    const grit = noise(x, y, 3, 7, 2, size / 3)
    if (u < joint || v < joint) return [168 + 18 * grit, 160 + 18 * grit, 148 + 16 * grit, 1]
    const pick = hash(column % (size / length), row, 3),
      clay = clays[Math.floor(pick * pick * clays.length)],
      mottle = 0.86 + 0.24 * noise(x, y, 10, 11, 3, size / 10),
      // A brick darkens a little toward its edges, where it was fired hardest.
      edge = Math.min(u - joint, v - joint, length - u, course - v),
      rim = 0.9 + 0.1 * Math.min(1, edge / 4)
    return [clay[0] * mottle * rim, clay[1] * mottle * rim, clay[2] * mottle * rim, 1]
  })
  return canvas.rgba8()
}

/** The paving, 512 texels for 3 m: four by four flags of sandstone in dark joints, each flag
 *  its own shade, worn lighter in its middle, speckled. Tiles. */
function paving(): Rgba8 {
  const size = 512,
    flag = 128,
    joint = 5
  const canvas = new Canvas(size, size, [58, 56, 54, 1])
  canvas.shade((x, y) => {
    const [i, j] = [Math.floor(x / flag), Math.floor(y / flag)],
      [u, v] = [x - i * flag, y - j * flag]
    const edge = Math.min(u, v, flag - u, flag - v)
    if (edge < joint / 2) return [52, 50, 48, 1]
    const shade = 0.82 + 0.26 * hash(i, j, 21),
      speckle = 0.9 + 0.2 * noise(x, y, 2, 23, 2, size / 2),
      cloud = 0.92 + 0.14 * noise(x, y, 40, 25, 3, size / 40),
      worn = 0.9 + 0.1 * Math.min(1, (edge - joint / 2) / 18)
    const value = shade * speckle * cloud * worn
    return [150 * value, 142 * value, 128 * value, 1]
  })
  return canvas.rgba8()
}

/** Ivy climbing a wall, 384 × 544 texels for 3.2 × 4.53 m: woody vines rising and branching, and
 *  three-lobed leaves on them in four greens, each with a pale vein; transparent everywhere else,
 *  its hidden colour a dark green, so the leaves' edges do not darken as the picture is reduced. */
function ivy(): Rgba8 {
  const [width, height] = [384, 544]
  const canvas = new Canvas(width, height, [38, 64, 30, 0])
  const random = randomStream(4114)
  const greens = [
    [44, 92, 38],
    [58, 112, 46],
    [34, 76, 34],
    [76, 128, 54],
  ]
  const vines: number[][][] = []
  for (let k = 0; k < 9; k++) {
    let [x, y] = [random.uniform(20, width - 20), height + 4]
    let heading = -HALF_PI + random.uniform(-0.3, 0.3)
    const points = [[x, y]]
    const top = random.uniform(40, height * 0.45)
    while (y > top) {
      heading += random.uniform(-0.28, 0.28) + (-HALF_PI - heading) * 0.12
      x += 7 * snap(Math.cos(heading))
      y += 7 * snap(Math.sin(heading))
      points.push([x, y])
    }
    vines.push(points)
    // A side shoot from a third of the way up.
    const from = points[Math.floor(points.length / 3)]
    const side = Math.sign(random.uniform(-1, 1)) || 1
    const shoot = [from]
    let [sx, sy, sh] = [from[0], from[1], -HALF_PI + side * 0.9]
    for (let s = 0; s < 16; s++) {
      sh += random.uniform(-0.2, 0.2) + (-HALF_PI - sh) * 0.06
      sx += 7 * snap(Math.cos(sh))
      sy += 7 * snap(Math.sin(sh))
      shoot.push([sx, sy])
    }
    vines.push(shoot)
  }
  for (const vine of vines) stroke(canvas, vine, 3.2, [74, 58, 40])
  // A leaf every few texels along each vine, alternating sides, turned outward and up.
  for (const vine of vines)
    for (let k = 2; k < vine.length; k += 2) {
      const [x, y] = vine[k],
        side = k % 4 ? 1 : -1,
        size = random.uniform(14, 26),
        angle = -HALF_PI + side * random.uniform(0.6, 1.4),
        [c, s] = [snap(Math.cos(angle)), snap(Math.sin(angle))],
        colour = greens[Math.floor(random.uniform(0, greens.length))],
        light = colour.map((value) => Math.min(255, value * 1.35 + 12))
      // In the leaf's frame: `u` from the stalk to the tip, `w` across, in leaf lengths.
      const local = (px: number, py: number) => {
        const [dx, dy] = [px - x, py - y]
        return [(dx * c + dy * s) / size, (-dx * s + dy * c) / size]
      }
      const leaf = (px: number, py: number) => {
        const [u, w] = local(px, py)
        if (u < 0.06) return false
        return (
          length2(u - 0.62, w) < 0.36 ||
          length2(u - 0.36, w - 0.27) < 0.27 ||
          length2(u - 0.36, w + 0.27) < 0.27
        )
      }
      const area = [x - size, y - size, x + size, y + size]
      canvas.paint(
        leaf,
        (px, py) => {
          const [u, w] = local(px, py)
          if (Math.abs(w) < 0.035 && u < 0.9) return light
          return w > 0 ? colour : colour.map((value) => value * 0.86)
        },
        1,
        area,
      )
    }
  return canvas.rgba8()
}

/** A travel poster, 384 × 512 texels for 1.05 × 1.4 m: a sun setting into the sea behind two
 *  ridges, a sail, a few birds, in a cream border. Flat colours, as a print. */
function poster(): Rgba8 {
  const [width, height] = [384, 512],
    horizon = 330
  const canvas = new Canvas(width, height, [236, 226, 204, 1])
  const sky = [
    [0, [40, 46, 104]],
    [0.55, [196, 82, 110]],
    [1, [252, 170, 96]],
  ] as const
  canvas.paint(
    (x, y) => x > 18 && x < width - 18 && y > 18 && y < horizon,
    (_x, y) => {
      const t = (y - 18) / (horizon - 18)
      const [[t0, a], [t1, b]] = t < sky[1][0] ? [sky[0], sky[1]] : [sky[1], sky[2]]
      const k = (t - t0) / (t1 - t0)
      return a.map((value, c) => value + (b[c] - value) * k)
    },
  )
  canvas.paint((x, y) => length2(x - 192, y - 300) < 74 && y < horizon, [255, 220, 132])
  // The sun's lower half cut by three bands of the sky, as the posters of the 1930s drew it.
  for (const [top, high] of [
    [282, 5],
    [300, 7],
    [318, 9],
  ])
    canvas.paint(
      (x, y) => length2(x - 192, y - 300) < 75 && y > top && y < top + high,
      [236, 120, 104],
    )
  const ridge = (base: number, height: number, seed: number) => (x: number) =>
    base - height * (0.5 + 0.5 * noise(x, 0, 60, seed, 3))
  const far = ridge(318, 90, 31),
    near = ridge(336, 70, 37)
  canvas.paint((x, y) => x > 18 && x < width - 18 && y > far(x) && y < horizon + 2, [120, 64, 104])
  canvas.paint(
    (x, y) => x > 18 && x < width * 0.55 && y > near(x) + (x / width) * 60 && y < horizon + 2,
    [74, 42, 86],
  )
  canvas.paint((x, y) => x > 18 && x < width - 18 && y >= horizon && y < height - 18, [34, 66, 112])
  // The sun's path on the water: short strokes, longer near the horizon.
  for (let row = 0; row < 14; row++) {
    const y = horizon + 8 + row * 9,
      half = 46 - row * 2.6
    for (let k = -2; k <= 2; k++) {
      const x = 192 + k * half * 0.45 + (row % 2) * 6
      canvas.paint(
        (px, py) => Math.abs(py - y) < 1.6 && Math.abs(px - x) < half * 0.18,
        [252, 196, 120],
      )
    }
  }
  // A sail on the water, a hull below it, its reflection.
  canvas.paint(
    (x, y) => y < 420 && y > 352 && x > 268 && x < 268 + ((y - 352) / 68) * 34,
    [244, 232, 210],
  )
  canvas.paint(
    (x, y) => y < 420 && y > 366 && x < 264 && x > 264 - ((y - 366) / 54) * 22,
    [226, 210, 190],
  )
  canvas.paint(
    (x, y) => y > 420 && y < 428 && x > 238 - (y - 420) * -1 && x < 310 - (y - 420),
    [40, 30, 44],
  )
  for (const [x, y, wing] of [
    [96, 120, 10],
    [122, 104, 8],
    [140, 132, 7],
    [300, 96, 9],
  ] as const)
    stroke(
      canvas,
      [
        [x - wing, y - wing * 0.4],
        [x, y],
        [x + wing, y - wing * 0.4],
      ],
      2.4,
      [40, 30, 58],
    )
  canvas.paint(
    (x, y) => x > 18 && x < width - 18 && y > height - 18 - 3 && y < height - 18,
    [180, 160, 130],
  )
  return canvas.rgba8()
}

/** The seven segments of a digit in a box 0.56 wide and 1 high, and the ones each digit lights. */
const SEGMENTS = [
  [0.08, 0, 0.48, 0],
  [0.56, 0.06, 0.56, 0.44],
  [0.56, 0.56, 0.56, 0.94],
  [0.08, 1, 0.48, 1],
  [0, 0.56, 0, 0.94],
  [0, 0.06, 0, 0.44],
  [0.08, 0.5, 0.48, 0.5],
]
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

/** The chalkboard of the A-frame sign, 384 × 512 texels for 0.6 × 0.8 m, as a Photoshop
 *  document: the slate (its first layer), the chalk (its second, transparent between strokes), and
 *  the two flattened, which Photoshop saves beside the layers. */
function chalkboard() {
  const [width, height] = [384, 512]
  const slate = new Canvas(width, height, [36, 44, 40, 1])
  slate.shade((x, y) => {
    const smudge = noise(x, y, 70, 51, 3),
      wipe = Math.abs(Math.sin((x * 0.6 + y) / 46)) ** 8 * noise(x, y, 120, 53, 2)
    // Posterized to steps of four levels, as a slate's dull grey hardly needs more: Photoshop's
    // run-length code then finds long runs in it.
    const level = (value: number) => 4 * Math.round(value / 4)
    return [
      level(32 + 22 * smudge + 14 * wipe),
      level(40 + 22 * smudge + 14 * wipe),
      level(37 + 20 * smudge + 12 * wipe),
      1,
    ]
  })
  const chalk = new Canvas(width, height, [236, 234, 226, 0])
  // Chalk catches the board's grain: each stroke's cover broken by a fine noise.
  const dusty = (colour: Colour) => (x: number, y: number) => [
    ...colour.slice(0, 3),
    0.55 + 0.45 * noise(x, y, 2.2, 57, 2),
  ]
  const white = dusty([240, 238, 230]),
    pink = dusty([240, 172, 190]),
    yellow = dusty([246, 222, 142]),
    blue = dusty([166, 204, 240])
  // A wavy frame.
  const frame = Array.from({ length: 121 }, (_, k) => {
    const t = k / 120,
      along = t * 2 * (width + height - 120),
      wave = 3 * snap(Math.sin(t * 90))
    const [w, h] = [width - 60, height - 60]
    if (along < w) return [30 + along, 30 + wave]
    if (along < w + h) return [30 + w + wave, 30 + along - w]
    if (along < 2 * w + h) return [30 + w - (along - w - h), 30 + h + wave]
    return [30 + wave, 30 + h - (along - 2 * w - h)]
  })
  stroke(chalk, frame, 3, blue)
  // A cup of coffee and its steam.
  const cup = [
    [128, 120],
    [134, 176],
    [152, 200],
    [222, 200],
    [240, 176],
    [246, 120],
    [128, 120],
  ]
  stroke(chalk, cup, 6, white)
  stroke(chalk, arc(250, 150, 20, -HALF_PI, HALF_PI, 16), 6, white)
  stroke(
    chalk,
    [
      [106, 212],
      [140, 220],
      [234, 220],
      [268, 212],
    ],
    6,
    white,
  )
  for (const x0 of [160, 187, 214]) {
    const steam = Array.from({ length: 16 }, (_, k) => [
      x0 + 7 * snap(Math.sin(k * 0.8)),
      108 - k * 4.2,
    ])
    stroke(chalk, steam, 4, pink)
  }
  // A dotted line, then a croissant and a slice of cake, each with its price.
  for (let x = 60; x < width - 60; x += 16)
    stroke(
      chalk,
      [
        [x, 262],
        [x + 6, 262],
      ],
      4,
      yellow,
    )
  // The croissant: a crescent, its outer edge and its inner one meeting at two tips, three folds
  // across it.
  const crescent = [
    ...arc(132, 392, 54, PI * 1.08, PI * 1.92, 20),
    ...arc(132, 384, 30, PI * 1.85, PI * 1.15, 14),
  ]
  stroke(chalk, [...crescent, crescent[0]], 4.5, yellow)
  for (const angle of [1.32, 1.5, 1.68])
    stroke(
      chalk,
      [
        arc(132, 384, 31, PI * angle, PI * angle, 1)[0],
        arc(132, 392, 53, PI * angle, PI * angle, 1)[0],
      ],
      3.5,
      yellow,
    )
  stroke(
    chalk,
    [
      [96, 440],
      [168, 410],
      [168, 468],
      [96, 468],
      [96, 440],
    ],
    5,
    pink,
  )
  stroke(
    chalk,
    [
      [96, 452],
      [168, 452],
    ],
    3,
    white,
  )
  // Prices in plain digits, as a hand writes them: 2.40 and 3.80.
  const digits = (x0: number, y0: number, value: string) => {
    let x = x0
    for (const char of value) {
      if (char === '.') {
        chalk.paint((px, py) => length2(px - x + 4, py - y0 - 36) < 3.2, white)
        x += 8
        continue
      }
      for (const segment of DIGITS[Number(char)]) {
        const [ax, ay, bx, by] = SEGMENTS[Number(segment)]
        stroke(
          chalk,
          [
            [x + ax * 36, y0 + ay * 38],
            [x + bx * 36, y0 + by * 38],
          ],
          4.5,
          white,
        )
      }
      x += 30
    }
  }
  digits(222, 342, '2.40')
  digits(222, 424, '3.80')
  const composite = new Canvas(width, height, [0, 0, 0, 1])
  for (const layer of [slate, chalk])
    composite.shade((x, y) => {
      const at = (Math.floor(y) * width + Math.floor(x)) * 4
      return [layer.data[at], layer.data[at + 1], layer.data[at + 2], layer.data[at + 3]]
    })
  return {
    composite: composite.rgba8(),
    layers: [
      { name: 'Slate', image: slate.rgba8() },
      { name: 'Chalk', image: chalk.rgba8() },
    ],
  }
}

/** The neon sign, 512 × 256 texels of light for 2.8 × 1.4 m: tubes bent into a frame, a cup and
 *  its steam, a moon and a star, each a core of glowing gas up to thirty times white and a soft
 *  halo it throws on the black board behind. Linear light, far above 1: what OpenEXR is for. */
function neon(): RgbFloat {
  const [width, height] = [512, 256]
  const rounded = (x0: number, y0: number, x1: number, y1: number, r: number) => [
    ...arc(x1 - r, y0 + r, r, -HALF_PI, 0, 6),
    ...arc(x1 - r, y1 - r, r, 0, HALF_PI, 6),
    ...arc(x0 + r, y1 - r, r, HALF_PI, PI, 6),
    ...arc(x0 + r, y0 + r, r, PI, PI * 1.5, 6),
    [x1 - r, y0],
  ]
  const star = Array.from({ length: 11 }, (_, k) => {
    const r = k % 2 ? 9 : 22,
      angle = -HALF_PI + (k * PI) / 5
    return [452 + r * snap(Math.cos(angle)), 74 + r * snap(Math.sin(angle))]
  })
  const outer = arc(388, 136, 56, PI * 0.32, PI * 1.68, 28),
    moon = [...outer, ...arc(437, 136, 51, PI * 1.378, PI * 0.622, 20).slice(1), outer[0]]
  const steam = (x0: number) =>
    Array.from({ length: 14 }, (_, k) => [x0 + 8 * snap(Math.sin(k * 0.75 + x0)), 96 - k * 4.4])
  // Each tube: its path and the colour of its gas, linear.
  const tubes: { points: number[][]; colour: Colour }[] = [
    { points: rounded(14, 14, width - 14, height - 14, 26), colour: [0.12, 0.3, 1] },
    {
      points: [
        [122, 112],
        [130, 172],
        [154, 202],
        [226, 202],
        [250, 172],
        [258, 112],
        [122, 112],
      ],
      colour: [1, 0.12, 0.42],
    },
    { points: arc(262, 146, 22, -HALF_PI, HALF_PI, 14), colour: [1, 0.12, 0.42] },
    {
      points: [
        [96, 218],
        [134, 226],
        [246, 226],
        [284, 218],
      ],
      colour: [1, 0.12, 0.42],
    },
    { points: steam(158), colour: [0.1, 0.85, 1] },
    { points: steam(188), colour: [0.1, 0.85, 1] },
    { points: steam(218), colour: [0.1, 0.85, 1] },
    // The moon: an arc open to the right, closed by a flatter one through its two ends.
    { points: moon, colour: [1, 0.7, 0.12] },
    { points: [...star, star[0]], colour: [1, 0.7, 0.12] },
  ]
  const data = new Float32Array(width * height * 3)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const light = [0.004, 0.004, 0.005]
      for (const { points, colour } of tubes) {
        const d = toLine(x + 0.5, y + 0.5, points)
        // Past 24 texels a tube adds less than a three-hundredth: nothing, so the dark board is
        // one exact value the file's deflate packs to almost nothing.
        if (d > 24) continue
        // The core: the gas itself, so bright it reads white at its centre; the halo: its light
        // on the board, a hundredth as strong.
        const core = 30 * Math.exp(-((d / 1.7) ** 2)),
          halo = 0.32 * Math.exp(-((d / 11) ** 2))
        for (let c = 0; c < 3; c++) light[c] += (core + halo) * colour[c] + core * 0.12
      }
      data.set(light, (y * width + x) * 3)
    }
  return { width, height, data }
}

/** A flat card `width` × `height` facing +z, centred on the origin, its picture upright: u from
 *  left to right, v from the picture's top row down, as glTF reads an image. */
function card(width: number, height: number): Mesh {
  const [w, h] = [width / 2, height / 2]
  return {
    positions: [-w, -h, 0, w, -h, 0, w, h, 0, -w, h, 0],
    normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    uvs: [0, 1, 1, 1, 1, 0, 0, 0],
    indices: [0, 1, 2, 0, 2, 3],
  }
}

/** A box from corner `min` to corner `max`, its texture coordinates its position over `metres`
 *  on every face — across x and down y on a front, across z and down y on a side, x and z on a top
 *  —: the pieces of one wall cut round an opening carry one bond across their joins. */
function mapped(min: readonly number[], max: readonly number[], metres: number): Mesh {
  const size = [0, 1, 2].map((k) => max[k] - min[k])
  const mesh = moved(fromGeometry(geometry.box(size[0], size[1], size[2])), [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ])
  mesh.uvs = []
  for (let v = 0; v < mesh.positions.length / 3; v++) {
    const [x, y, z] = mesh.positions.slice(v * 3, v * 3 + 3),
      [nx, , nz] = mesh.normals.slice(v * 3, v * 3 + 3).map(Math.abs)
    const [u, w] = nz > 0.5 ? [x, -y] : nx > 0.5 ? [z, -y] : [x, z]
    mesh.uvs.push(u / metres, w / metres)
  }
  return mesh
}

/** A square pyramid, its base `half` from its centre each way and on y = 0, its apex `height`
 *  above: each face its own three corners, so it shades flat, as a roof of four sheets does. */
function pyramid(half: number, height: number): Mesh {
  const base = [
    [-half, 0, half],
    [half, 0, half],
    [half, 0, -half],
    [-half, 0, -half],
  ]
  const positions: number[] = []
  for (let k = 0; k < 4; k++) positions.push(...base[k], ...base[(k + 1) % 4], 0, height, 0)
  positions.push(...base[0], ...base[3], ...base[2], ...base[1])
  const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 12, 14, 15]
  return solid(positions, indices)
}

/** Each material's parts as one mesh: one primitive a material, not one a part. */
function byMaterial(parts: readonly (readonly [Mesh, number])[]) {
  const groups = new Map<number, Mesh[]>()
  for (const [mesh, material] of parts)
    groups.set(material, [...(groups.get(material) ?? []), mesh])
  return [...groups].map(([material, meshes]) => [merge(meshes), material] as const)
}

export async function writeCafeFront(directory: string) {
  const save = (name: string, bytes: Uint8Array) => writeFile(resolve(directory, name), bytes)
  const chalk = chalkboard()
  await Promise.all([
    save('brick.dds', ddsBc1([bricks()])),
    save('paving.ktx2', ktx2Bc7(paving())),
    save('ivy.tga', tga(ivy())),
    save('poster.tif', tiff(poster())),
    save('chalkboard.psd', psd(chalk.composite, chalk.layers)),
    save('neon.exr', exr(neon())),
  ])

  const gltf = new SceneGltf()
  const brick = gltf.material('brick', [1, 1, 1], { roughness: 0.85, texture: 'brick.dds' }),
    paved = gltf.material('paving', [1, 1, 1], { roughness: 0.8, texture: 'paving.ktx2' }),
    leaves = gltf.material('ivy', [1, 1, 1], { roughness: 0.55, texture: 'ivy.tga', cutout: 0.5 }),
    print = gltf.material('poster', [1, 1, 1], { roughness: 0.45, texture: 'poster.tif' }),
    slate = gltf.material('chalkboard', [1, 1, 1], { roughness: 0.9, texture: 'chalkboard.psd' }),
    sign = gltf.material('neon sign', [0.02, 0.02, 0.025], {
      roughness: 0.35,
      emissive: [1, 1, 1],
    }),
    paint = gltf.material('green paint', [0.06, 0.16, 0.12], { roughness: 0.4 }),
    wood = gltf.material('dark wood', [0.16, 0.09, 0.05], { roughness: 0.55 }),
    glow = gltf.material('lit window', [0, 0, 0], { emissive: [0.5, 0.24, 0.07] }),
    // Light through cloth: a curtain glows less than the glass beside it, and redder.
    curtain = gltf.material('lit curtain', [0, 0, 0], { emissive: [0.2, 0.075, 0.03] }),
    fold = gltf.material('lit curtain, its folds', [0, 0, 0], { emissive: [0.11, 0.04, 0.018] }),
    dark = gltf.material('dark window', [0.02, 0.025, 0.035], { roughness: 0.08 }),
    kerb = gltf.material('kerb stone', [0.42, 0.41, 0.39], { roughness: 0.8 }),
    asphalt = gltf.material('asphalt', [0.05, 0.05, 0.055], { roughness: 0.9 }),
    iron = gltf.material('black iron', [0.03, 0.03, 0.035], { roughness: 0.45, metallic: 0.6 }),
    // The lamps' glass glows and lets their light through: smooth and transmitting, it casts no
    // shadow, so the lantern's light shines out of it.
    lamp = gltf.material('lamp glass', [1, 0.95, 0.85], {
      roughness: 0.1,
      emissive: [1, 0.78, 0.46],
      transmission: 0.6,
    }),
    bulb = gltf.material('bulb', [0, 0, 0], { emissive: [1, 0.78, 0.46] }),
    frame = gltf.material('black frame', [0.02, 0.02, 0.02], { roughness: 0.4 }),
    stone = gltf.material('pale stone', [0.62, 0.58, 0.52], { roughness: 0.7 }),
    // The shop's inside: warm plaster, an oak floor, a stone counter top, a steel machine, cups.
    plaster = gltf.material('plaster', [0.72, 0.6, 0.46], { roughness: 0.85 }),
    oak = gltf.material('oak floor', [0.3, 0.18, 0.1], { roughness: 0.6 }),
    marble = gltf.material('counter top', [0.78, 0.76, 0.72], { roughness: 0.25 }),
    steel = gltf.material('steel', [0.8, 0.8, 0.78], { roughness: 0.25, metallic: 1 }),
    china = gltf.material('china', [0.86, 0.84, 0.8], { roughness: 0.3 }),
    amber = gltf.material('amber jar', [0.5, 0.24, 0.06], { roughness: 0.15 }),
    brass = gltf.material('brass', [0.85, 0.65, 0.3], { roughness: 0.3, metallic: 1 }),
    // The shop window's pane: clear glass, smooth, letting nine tenths of what lies behind it
    // through (`KHR_materials_transmission`) and reflecting the street at a slant.
    glass = gltf.material('shop glass', [0.82, 0.86, 0.86], { roughness: 0.04, transmission: 0.9 })
  // The neon's picture is its light: an emissive texture, which `material()` does not write.
  const images = (gltf.document.images ??= []),
    textures = (gltf.document.textures ??= [])
  images.push({ uri: 'neon.exr' })
  textures.push({ sampler: 0, source: images.length - 1 })
  Object.assign(gltf.document.materials[sign], { emissiveTexture: { index: textures.length - 1 } })

  const parts: (readonly [Mesh, number])[] = []
  const at = (mesh: Mesh, offset: readonly [number, number, number], material: number) =>
    parts.push([moved(mesh, offset), material])
  // The ground: paving 28 m wide and 6 m deep before the front, the kerb, the road.
  const WIDE = 28
  at(box(WIDE, 0.15, 6, 1 / 3), [0, -0.075, 3], paved)
  at(box(WIDE, 0.2, 0.24), [0, -0.08, 6.12], kerb)
  at(box(WIDE, 0.1, 10), [0, -0.23, 11.24], asphalt)
  // The front: a brick wall 8 m high, 40 cm thick, under a stone cornice, cut round the shop
  // window's opening (x −4.2 to −1, y 0.65 to 2.85) in four pieces whose bricks run on across
  // their joins, the opening's reveals bricked too.
  const [left, right, sill, head] = [-4.2, -1, 0.65, 2.85]
  for (const [min, max] of [
    [
      [-WIDE / 2, -0.15, -0.4],
      [left, 7.85, 0],
    ],
    [
      [right, -0.15, -0.4],
      [WIDE / 2, 7.85, 0],
    ],
    [
      [left, -0.15, -0.4],
      [right, sill, 0],
    ],
    [
      [left, head, -0.4],
      [right, 7.85, 0],
    ],
  ])
    parts.push([mapped(min, max, 2.4), brick])
  at(box(WIDE, 0.36, 0.56), [0, 7.9, 0.08], stone)
  // The shop window, a shopfront in green paint: a frame round the opening, a panel under it, a
  // stone sill, and in the opening the pane, a little back from the face, held by two mullions
  // and a transom.
  at(box(3.5, 0.15, 0.1), [-2.6, 2.925, 0.05], paint)
  for (const x of [-4.275, -0.925]) at(box(0.15, 2.5, 0.1), [x, 1.75, 0.05], paint)
  at(box(3.5, 0.5, 0.06), [-2.6, 0.25, 0.03], paint)
  at(box(3.6, 0.12, 0.5), [-2.6, 0.59, 0.05], stone)
  for (const x of [-3.67, -1.53]) at(box(0.06, 2.2, 0.08), [x, 1.75, -0.06], paint)
  at(box(3.2, 0.06, 0.08), [-2.6, 2.6, -0.06], paint)
  const glazing: (readonly [Mesh, number])[] = [
    [moved(box(3.2, 2.2, 0.012), [-2.6, 1.75, -0.06]), glass],
  ]
  // Behind it the shop, 3.8 m wide and a metre deep past the wall: plaster walls and ceiling, an
  // oak floor, a counter against the back wall with a coffee machine on it, two shelves of cups
  // and jars above, and three pendant lamps hanging over the counter.
  const [inLeft, inRight, back, ceiling] = [-4.5, -0.7, -1.4, 3.15]
  at(box(3.8, 0.05, 1), [-2.6, -0.025, -0.9], oak)
  at(box(3.8, 0.05, 1), [-2.6, ceiling + 0.025, -0.9], plaster)
  at(box(3.8, ceiling, 0.05), [-2.6, ceiling / 2, back - 0.025], plaster)
  for (const x of [inLeft - 0.025, inRight + 0.025])
    at(box(0.05, ceiling, 1), [x, ceiling / 2, -0.9], plaster)
  at(box(3, 0.95, 0.42), [-2.6, 0.475, back + 0.22], wood)
  at(box(3.1, 0.05, 0.48), [-2.6, 0.975, back + 0.24], marble)
  at(box(0.55, 0.42, 0.36), [-3.4, 1.21, back + 0.22], steel)
  at(box(0.5, 0.03, 0.12), [-3.4, 1.015, back + 0.44], frame)
  for (const x of [-3.52, -3.28])
    at(fromGeometry(geometry.cylinder(0.035, 0.035, 0.08, 16)), [x, 1.14, back + 0.42], steel)
  for (const y of [1.75, 2.25]) {
    at(box(2.4, 0.04, 0.22), [-2.3, y, back + 0.11], wood)
    for (let k = 0; k < 11; k++) {
      const x = -3.4 + k * 0.22,
        jar = (k + (y > 2 ? 1 : 0)) % 3 === 0
      if (jar)
        at(
          fromGeometry(geometry.cylinder(0.055, 0.055, 0.16, 16)),
          [x, y + 0.1, back + 0.11],
          amber,
        )
      else
        at(
          fromGeometry(geometry.cylinder(0.04, 0.032, 0.08, 16)),
          [x, y + 0.06, back + 0.11],
          china,
        )
    }
  }
  for (const x of [-3.5, -2.6, -1.7]) {
    at(box(0.012, 0.75, 0.012), [x, ceiling - 0.375, -0.8], frame)
    at(fromGeometry(geometry.cone(0.17, 0.16, 24)), [x, 2.36, -0.8], frame)
    at(fromGeometry(geometry.sphere(0.05, 16, 8)), [x, 2.27, -0.8], bulb)
  }
  // The café's door, a lit pane in it behind a half curtain on a brass rod; another door, dark,
  // at the street's far left.
  for (const [x, lit] of [
    [1.25, true],
    [-10.6, false],
  ] as const) {
    at(box(1.3, 2.5, 0.1), [x, 1.25, 0.05], paint)
    at(box(1.06, 2.3, 0.06), [x, 1.15, 0.09], wood)
    if (!lit) {
      at(box(0.76, 1.0, 0.02), [x, 1.62, 0.125], dark)
      continue
    }
    at(box(0.76, 0.5, 0.02), [x, 1.87, 0.125], glow)
    at(box(0.03, 0.5, 0.03), [x, 1.87, 0.135], wood)
    for (let k = 0; k < 8; k++)
      at(box(0.095, 0.5, 0.022), [x - 0.3325 + k * 0.095, 1.37, 0.127], k % 2 ? fold : curtain)
    at(box(0.82, 0.016, 0.016), [x, 1.63, 0.145], brass)
  }
  // The shop next door, closed: a dark window in its frame.
  at(box(3.3, 2.4, 0.1), [8.6, 1.7, 0.05], paint)
  at(box(3.0, 2.1, 0.02), [8.6, 1.7, 0.105], dark)
  // The neon sign over the window: a black board 2.8 × 1.4 m, its picture its light.
  at(box(2.95, 1.55, 0.08), [-2.6, 3.95, 0.04], frame)
  at(card(2.8, 1.4), [-2.6, 3.95, 0.085], sign)
  // Ivy, the one picture twice: on the wall left of the window, and right of the closed shop.
  at(card(3.2, 4.53), [-6.1, 2.265, 0.06], leaves)
  at(card(3.2, 4.53), [12, 2.265, 0.06], leaves)
  // A poster right of the door, in a black frame.
  at(box(1.15, 1.5, 0.04), [3.4, 1.75, 0.02], frame)
  at(card(1.05, 1.4), [3.4, 1.75, 0.045], print)
  // The upper floor: nine windows in a cross of glazing bars, three of them lit — the light in the
  // gap between two drawn curtains, the curtains glowing dimmer under a valance.
  const upper = [-11.2, -8.3, -5.4, -2.6, 0.4, 3.4, 6.3, 9.2, 12.1]
  upper.forEach((x, k) => {
    at(box(1.3, 1.8, 0.1), [x, 5.8, 0.05], paint)
    at(box(1.5, 0.12, 0.2), [x, 4.83, 0.1], stone)
    at(box(0.04, 1.6, 0.03), [x, 5.8, 0.13], paint)
    at(box(1.1, 0.04, 0.03), [x, 6.05, 0.13], paint)
    if (![1, 3, 7].includes(k)) {
      at(box(1.1, 1.6, 0.02), [x, 5.8, 0.105], dark)
      return
    }
    at(box(1.1, 1.6, 0.02), [x, 5.8, 0.105], glow)
    for (const side of [-1, 1]) {
      at(box(0.2, 1.42, 0.024), [x + side * 0.45, 5.71, 0.11], curtain)
      at(box(0.14, 1.42, 0.024), [x + side * 0.28, 5.71, 0.11], fold)
    }
    at(box(1.1, 0.18, 0.026), [x, 6.51, 0.112], fold)
  })
  // A street lamp at the kerb: an iron post and, on it, a lantern — four corner posts between two
  // rings of bars, a pyramid roof and a finial, its glass inset between them; the page's lamp
  // shines from inside it.
  at(fromGeometry(geometry.cylinder(0.06, 0.09, 3.6, 24)), [2.3, 1.8, 5.6], iron)
  at(fromGeometry(geometry.cylinder(0.05, 0.09, 0.1, 24)), [2.3, 3.62, 5.6], iron)
  const LANTERN = [2.3, 3.88, 5.6] as const
  const around = (offset: readonly [number, number, number], mesh: Mesh, material: number) =>
    at(mesh, [LANTERN[0] + offset[0], LANTERN[1] + offset[1], LANTERN[2] + offset[2]], material)
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) around([sx * 0.165, 0, sz * 0.165], box(0.035, 0.5, 0.035), iron)
  for (const y of [-0.24, 0.24]) {
    for (const s of [-1, 1]) {
      around([0, y, s * 0.165], box(0.4, 0.03, 0.035), iron)
      around([s * 0.165, y, 0], box(0.035, 0.03, 0.4), iron)
    }
  }
  around([0, 0.255, 0], pyramid(0.22, 0.2), iron)
  around([0, 0.47, 0], fromGeometry(geometry.sphere(0.035, 12, 8)), iron)
  glazing.push([moved(box(0.3, 0.46, 0.3), LANTERN), lamp])
  const front = gltf.mesh('front', byMaterial(parts))
  const children = [gltf.node({ mesh: front }), gltf.node({ mesh: gltf.mesh('glazing', glazing) })]

  // The A-frame sign on the pavement: two boards 0.98 m long leaning together, their top edges
  // meeting, the chalkboard on each outer face. A board tilted back by `lean` about its middle has
  // its top edge 0.49 sin(lean) behind it: each is set that far out, front and back.
  const board = gltf.mesh('A-frame board', [
    [box(0.68, 0.98, 0.03), wood],
    [moved(card(0.6, 0.8), [0, 0.02, 0.016]), slate],
  ])
  const lean = 0.24,
    [rise, out] = [0.49 * snap(Math.cos(lean)), 0.49 * snap(Math.sin(lean))],
    tilt = turn([1, 0, 0], -lean)
  const boards = [
    gltf.node({ mesh: board, translation: [0, rise, out], rotation: tilt }),
    gltf.node({
      mesh: board,
      translation: [0, rise, -out],
      rotation: multiply(turn([0, 1, 0], PI), tilt),
    }),
  ]
  children.push(
    gltf.node({
      name: 'A-frame',
      translation: [0.1, 0, 1.7],
      rotation: turn([0, 1, 0], -0.32),
      children: boards,
    }),
  )
  gltf.node({ name: 'cafe front', children }, true)
  await gltf.write(directory, 'cafe')
}

/** The quaternion product `a · b`: `b`'s turn, then `a`'s. */
function multiply(a: readonly number[], b: readonly number[]) {
  const [ax, ay, az, aw] = a,
    [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ].map((value) => Math.round(snap(value) * 1e6) / 1e6)
}
