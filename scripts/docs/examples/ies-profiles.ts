import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DEG2RAD } from '#engine/packages/math/src/constants.ts'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'

/**
 * `a-lamp-with-a-profile`: the four IES photometric files its downlights wear, each written here
 * as a function of the angle, no measurement (IESNA LM-63-2002, type C, absolute candela). The
 * vertical angle runs from the lamp's aim (0°, the nadir of a downlight) to straight behind it
 * (180°); the horizontal angle round the aim, for the batwing alone — every other lamp is the same
 * all round and names the one plane of 0°. The four are drawn to give comparable light: some
 * 450 to 600 lumens each, a narrow beam's peak candela thus far above a wide one's. Run once, the
 * files committed:
 *   node scripts/docs/examples/ies-profiles.ts
 */

const range = (to: number, step: number) =>
  Array.from({ length: Math.round(to / step) + 1 }, (_, k) => k * step)
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const gauss = (x: number, width: number) => Math.exp(-(x * x) / (2 * width * width))
const cos = (degrees: number) => Math.max(0, Math.cos(degrees * DEG2RAD))
const sin = (degrees: number) => Math.sin(degrees * DEG2RAD)
/** A shield's cut-off: whole below `from` degrees, nothing past `to`. */
const shield = (theta: number, from: number, to: number) => 1 - smoothstep(from, to, theta)

export interface IesLamp {
  file: string
  name: string
  /** The greatest candela. */
  peak: number
  /** The vertical angles' step, degrees. */
  vStep: number
  /** The horizontal angles, degrees: `[0]` for a lamp the same all round. */
  horizontal: number[]
  /** The share of the peak toward vertical angle `theta` (from the aim) and horizontal `phi`. */
  shape: (theta: number, phi: number) => number
}

export const IES_LAMPS: IesLamp[] = [
  {
    // A 12° beam (its half-peak width), a faint field round it, nothing past 50°.
    file: 'narrow-spot.ies',
    name: 'Narrow spot, 12 degree beam',
    peak: 9000,
    vStep: 0.5,
    horizontal: [0],
    shape: (t) => (gauss(t, 5.1) + 0.012 * gauss(t, 11) + 0.003 * cos(t)) * shield(t, 44, 50),
  },
  {
    // An even flood, its shield cutting it sharp at 44°.
    file: 'wide-wash.ies',
    name: 'Wide wash, an even flood cut sharp at 44 degrees',
    peak: 360,
    vStep: 0.5,
    horizontal: [0],
    shape: (t) => cos(t) ** 0.35 * shield(t, 42, 44.5),
  },
  {
    // Half a lamp, mirrored across its plane of 0° and 180°: the two wings lie in the plane of 90°.
    file: 'batwing.ies',
    name: 'Batwing, two wings of light thrown sideways at 36 degrees, little straight down',
    peak: 720,
    vStep: 1,
    horizontal: range(180, 5),
    shape: (t, p) => (0.1 * cos(t) + 0.9 * sin(p) ** 4 * gauss(t - 36, 7)) * shield(t, 56, 62),
  },
  {
    // A reflector of stepped facets: a hot core, then three broad striations, each fainter than
    // the one inside it, over a soft field, and the reflector's rim cutting all of it at 33°.
    file: 'faceted-reflector.ies',
    name: 'Faceted reflector, a hot core in three striations',
    peak: 2400,
    vStep: 0.5,
    horizontal: [0],
    shape: (t) =>
      (gauss(t, 3.6) +
        0.2 * gauss(t, 17) +
        0.34 * gauss(t - 11, 2.2) +
        0.22 * gauss(t - 19.5, 2.6) +
        0.13 * gauss(t - 27, 3)) *
      shield(t, 31, 33.5),
  },
]

const text = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1))
const lines = (values: number[]) => {
  const rows: string[] = []
  for (let k = 0; k < values.length; k += 10)
    rows.push(
      values
        .slice(k, k + 10)
        .map(text)
        .join(' '),
    )
  return rows.join('\n')
}

/** The text of `lamp`'s file. */
export function iesText(lamp: IesLamp) {
  const vertical = range(180, lamp.vStep)
  // The candela of every vertical angle of each horizontal angle in turn, as the format lays them.
  const raw = lamp.horizontal.flatMap((phi) => vertical.map((theta) => lamp.shape(theta, phi)))
  const most = Math.max(...raw)
  if (!(most > 0)) throw new Error(`${lamp.file}: no light`)
  const candela = raw.map((v) => Math.round((v / most) * lamp.peak * 10) / 10)
  return [
    'IESNA:LM-63-2002',
    '[TEST] written in code for the Trillion3D examples, no measurement',
    '[MANUFAC] Trillion3D examples',
    `[LUMCAT] ${lamp.file.replace('.ies', '')}`,
    `[LUMINAIRE] ${lamp.name}`,
    '[ISSUEDATE] 2026-11-12',
    '[OTHER] CC0 1.0',
    'TILT=NONE',
    // one lamp, absolute photometry (-1 lumens), multiplier 1, the grid, type C, metres, a 10 cm opening
    `1 -1 1 ${vertical.length} ${lamp.horizontal.length} 1 2 0.1 0.1 0`,
    // ballast factor, future use, input watts
    '1 1 12',
    lines(vertical),
    lines(lamp.horizontal),
    lines(candela),
    '',
  ].join('\n')
}

/** Writes the four files into `directory`. */
export function writeIesProfiles(directory: string) {
  mkdirSync(directory, { recursive: true })
  for (const lamp of IES_LAMPS) writeFileSync(resolve(directory, lamp.file), iesText(lamp))
}

if (import.meta.main)
  writeIesProfiles(
    resolve(import.meta.dirname, '../../../site/assets/examples/a-lamp-with-a-profile'),
  )
