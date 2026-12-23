import { TAU } from '#engine/packages/math/src/constants.ts'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import type { Random } from '../kit/random.ts'
import { len, smooth } from './bust.ts'
import { grow, lockOf, roots, wave } from './grow.ts'

/** A number of a bell curve about 0, a unit wide, drawn from `next`. */
const bell = (next: Random) => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(TAU * next())

// THE CARDS: three layers, the inner the widest and the closest to the scalp; each a strip
// along its spine, its width across the hair's surface, narrowing to its tip.
const LAYERS = [
  { count: 1700, offset: 0.003, width: 0.024, length: 0.4 },
  { count: 1450, offset: 0.007, width: 0.02, length: 0.42 },
  { count: 1150, offset: 0.011, width: 0.017, length: 0.44 },
]
const ATLAS = 4

/** The cards, their numbers drawn from `next`: the arrays of their geometry, those of their shadow
 *  stand-in, and how many cards they are. */
export function growCards(next: Random) {
  const gauss = () => bell(next)
  const positions: number[] = [],
    normals: number[] = [],
    tangents: number[] = [],
    uvs: number[] = [],
    tints: number[] = [],
    index: number[] = []
  // The cards' shadow stand-in (see the lights): the inner layer's cards as plain strips.
  const shadowPositions: number[] = [],
    shadowNormals: number[] = [],
    shadowIndex: number[] = []
  let cardCount = 0
  LAYERS.forEach((layer, rank) => {
    for (const { root, normal } of roots(layer.count, rank * 0.7)) {
      const { spine: grown, out } = grow(
        root,
        normal,
        layer.length * (0.88 + 0.24 * next()),
        layer.offset + next() * 0.003,
      )
      // Waves set in the hair: each strand lifted off the head and let back by the height, not
      // at all on the crown and fully from the jaw down. Each lock waves at a phase and a
      // period of its own, each card of it a little out of step, so that the hair waves in
      // locks rather than as one corrugated sheet.
      const phase = (lockOf(root, 1) - 0.5) * 3 + (next() - 0.5) * 0.4,
        lift = 0.006 + 0.003 * next()
      const period = 0.07 * (0.8 + 0.4 * lockOf(root, 2))
      const spine = wave({ spine: grown, out }, { phase, lift, period })
      const swing = 0.001 + next() * 0.002,
        swayPeriod = 0.11 + next() * 0.04,
        twist = gauss() * 0.2
      const column = Math.floor(next() * ATLAS),
        flip = next() < 0.5
      // Each card a shade of its own, as no two locks of hair are quite the same colour.
      const shade = 0.82 + 0.3 * next(),
        warm = 1 + gauss() * 0.04
      const base = positions.length / 3,
        count = spine.length
      for (let s = 0; s < count; s++) {
        const t = s / (count - 1),
          [x, y, z] = spine[s]
        const [ax, ay, az] = spine[Math.min(s + 1, count - 1)],
          [bx, by, bz] = spine[Math.max(s - 1, 0)]
        let tx = ax - bx,
          ty = ay - by,
          tz = az - bz
        let l = len(tx, ty, tz)
        tx /= l
        ty /= l
        tz /= l
        const n = out[s]
        // Across the card: perpendicular to the strand and lying on the hair's surface, turned
        // a little about the strand so that no two cards catch the light alike.
        let cx = ty * n[2] - tz * n[1],
          cy = tz * n[0] - tx * n[2],
          cz = tx * n[1] - ty * n[0]
        l = len(cx, cy, cz) || 1
        cx /= l
        cy /= l
        cz /= l
        let ox = cy * tz - cz * ty,
          oy = cz * tx - cx * tz,
          oz = cx * ty - cy * tx
        const turn = twist * (0.5 + t),
          cos = Math.cos(turn),
          sin = Math.sin(turn)
        ;[cx, cy, cz, ox, oy, oz] = [
          cx * cos + ox * sin,
          cy * cos + oy * sin,
          cz * cos + oz * sin,
          ox * cos - cx * sin,
          oy * cos - cy * sin,
          oz * cos - cz * sin,
        ]
        if (ox * n[0] + oy * n[1] + oz * n[2] < 0) {
          ox = -ox
          oy = -oy
          oz = -oz
        }
        const sway =
          swing *
          smooth(0.06, 0.2, t * layer.length) *
          Math.sin((t * layer.length * 6.28) / swayPeriod + phase * 10)
        const half = (layer.width * (1 - 0.7 * t * t)) / 2
        for (const edge of [-1, 1]) {
          const w = edge * half + sway
          positions.push(x + cx * w, y + cy * w, z + cz * w)
          normals.push(ox, oy, oz)
          // The fibre's direction for the hair model: along the card, toward the root.
          tangents.push(-tx, -ty, -tz, 1)
          const across = edge > 0 !== flip ? 1 : 0
          uvs.push((column + 0.04 + 0.92 * across) / ATLAS, t)
          tints.push(shade * warm, shade, shade / warm)
        }
        if (s < count - 1) {
          const k = base + s * 2
          index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        }
        // The stand-in's strip: every third point of the inner layer's spines, two thirds of
        // the card's width, a millimetre and a half nearer the head than the card it stands
        // for, so that it never shadows that card itself.
        if (rank === 0 && (s % 3 === 0 || s === count - 1)) {
          for (const edge of [-1, 1])
            shadowPositions.push(
              x + cx * half * 0.65 * edge - n[0] * 0.0015,
              y + cy * half * 0.65 * edge - n[1] * 0.0015,
              z + cz * half * 0.65 * edge - n[2] * 0.0015,
            )
          shadowNormals.push(ox, oy, oz, ox, oy, oz)
          const k = shadowPositions.length / 3 - 4
          if (s > 0) shadowIndex.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        }
      }
      cardCount++
    }
  })
  return {
    positions,
    normals,
    tangents,
    uvs,
    tints,
    index,
    standIn: { positions: shadowPositions, normals: shadowNormals, index: shadowIndex },
    count: cardCount,
  }
}

// THE STRANDS ON A CARD, painted here: four variants side by side, each nine clumps of sixteen
// hairs a pixel wide, ending at uneven lengths and fading over the last 15% of their length,
// a little darker at the root. The alpha is the hairs' coverage, which the cutout cuts; the
// colour is grey, which the material tints.
export function paintCards(next: Random) {
  const gauss = () => bell(next)
  const W = 128,
    H = 1024
  const picture = document.createElement('canvas')
  picture.width = W * ATLAS
  picture.height = H
  const paint = picture.getContext('2d')!,
    image = paint.createImageData(W * ATLAS, H)
  const alpha = new Float32Array(W * ATLAS * H),
    shade = new Float32Array(W * ATLAS * H),
    weight = new Float32Array(W * ATLAS * H)
  for (let column = 0; column < ATLAS; column++)
    for (let clump = 0; clump < 9; clump++) {
      // A clump: sixteen hairs that gather toward its middle at their tips.
      const centre = column * W + 8 + ((clump + 0.5) / 9) * (W - 16) + gauss() * 3,
        gather = 0.4 + 0.4 * next()
      for (let hair = 0; hair < 16; hair++) {
        const from = gauss() * 6,
          end = 0.45 + 0.55 * Math.sqrt(next()),
          lean = (next() - 0.5) * 5,
          wobble = 0.3 + next() * 0.8,
          turns = 2 + next() * 4,
          phase = next() * 6.28
        const bright = 0.84 + 0.18 * next()
        for (let row = Math.floor(next() * 0.02 * H); row < end * H; row++) {
          const t = row / H,
            x =
              centre +
              from * (1 - gather * t) +
              lean * t +
              wobble * Math.sin(t * turns * 6.28 + phase)
          const half = 0.5 * Math.min(1, (end - t) * 25),
            fade = Math.min(1, (end - t) / (0.15 * end))
          for (let px = Math.floor(x - 2); px <= Math.ceil(x + 2); px++) {
            if (px < column * W || px >= (column + 1) * W) continue
            const cover = clampLowWins(half + 0.5 - Math.abs(px + 0.5 - x), 0, 1) * fade
            if (!cover) continue
            const o = row * W * ATLAS + px
            alpha[o] = 1 - (1 - alpha[o]) * (1 - cover)
            shade[o] += cover * bright * (0.8 + 0.2 * Math.min(1, t * 6))
            weight[o] += cover
          }
        }
      }
    }
  for (let o = 0; o < alpha.length; o++) {
    const grey = weight[o] ? (255 * shade[o]) / weight[o] : 200
    image.data.set([grey, grey, grey, 255 * Math.min(1, alpha[o] * 1.6)], o * 4)
  }
  paint.putImageData(image, 0, 0)
  return picture
}
