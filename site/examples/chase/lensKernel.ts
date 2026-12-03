/**
 * The picture of how the film's lens spreads one point of light, which the engine's convolution
 * bloom takes as its kernel (`bloom.convolution.kernel`): a sharp centre, a soft haze round it,
 * the diffraction spikes of a six-bladed aperture — red reaching farther than blue, as longer
 * waves diffract wider — and the long blue streak of an anamorphic lens. Spread over the image by
 * the engine, it is what throws a star and a streak across the low sun and its glints on the
 * water. Linear light, its brightest texel its centre: the energy the centre keeps is what stays
 * in place, the rest is spread.
 */
import { TAU } from '#engine/packages/math/src/constants.ts'
import { length2 } from '#engine/packages/math/src/vector/vector.ts'
import { ease } from '../kit/opening.ts'

/** The kernel's texels a side. */
const SIZE = 256
/** How far each channel reaches, red first: longer waves diffract wider. */
const REACH = [1, 0.88, 0.76]
/** The aperture's blades, matching the film's cameras (`bladeCount`): six spikes. */
const BLADES = 6
/** The streak's colour and its strength against the centre. */
const STREAK = [0.35, 0.6, 1],
  STREAK_STRENGTH = 0.00016,
  STREAK_LENGTH = 120

/** Fades everything out over the kernel's outer edge, so the glow ends without a seam. */
const edge = (distance: number, middle: number) => ease.smooth((1 - distance / middle) / 0.3)

/** The haze and the spikes of one channel at `(dx, dy)` texels from the centre. */
function scatter(dx: number, dy: number, reach: number, spikes: readonly number[][]) {
  const r = length2(dx, dy) / reach
  let value = 0.004 / (1 + (r / 1.5) ** 2) ** 1.5 + 0.00006 / (1 + (r / 40) ** 2) ** 1.4
  for (const [cos, sin] of spikes) {
    const along = dx * cos + dy * sin,
      across = dy * cos - dx * sin
    if (along > 0 && Math.abs(across) < 4)
      value += (0.0016 * Math.exp(-((across / 0.75) ** 2))) / (1 + along / (14 * reach)) ** 2
  }
  return value
}

/** The kernel, `width × height` texels of red, green, blue and alpha, row by row. */
export function lensKernel() {
  const middle = SIZE / 2,
    pixels = new Float32Array(SIZE * SIZE * 4)
  const spikes = Array.from({ length: BLADES }, (_, k) => (k / BLADES) * TAU + 0.26).map((way) => [
    Math.cos(way),
    Math.sin(way),
  ])
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const dx = x + 0.5 - middle,
        dy = middle - (y + 0.5),
        at = (y * SIZE + x) * 4,
        fade = edge(length2(dx, dy), middle)
      // The streak runs along the rows next to the middle one.
      const streak =
        Math.abs(dy) < 4
          ? (STREAK_STRENGTH * Math.exp(-((dy / 0.8) ** 2))) /
            (1 + Math.abs(dx) / STREAK_LENGTH) ** 1.6
          : 0
      for (let channel = 0; channel < 3; channel++)
        pixels[at + channel] =
          (scatter(dx, dy, REACH[channel], spikes) + streak * STREAK[channel]) * fade
      pixels[at + 3] = 1
    }
  // The centre: the light a perfect lens keeps where it fell. Summed, the kernel stays white —
  // the centre outweighs the rest — so the convolution tints nothing.
  const centre = (middle * SIZE + middle) * 4
  pixels.fill(10, centre, centre + 3)
  return { width: SIZE, height: SIZE, pixels }
}
