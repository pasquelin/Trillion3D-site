/**
 * What the chase's sedan (`sedan.ts`) is drawn in: one material a slot — the body's paint, the
 * doors' panels, the vinyl roof, the chrome, the glass, each lamp's lens —, and three liveries over
 * the one shape, by material alone: the player's deep metallic green under a clear coat and a black
 * vinyl top, the police car's black body with white doors and roof (and its light bar), and the
 * traffic's period colours, one picked a car. Every lamp's lens is dark and ready to glow: its
 * emissive colour is set, its intensity 0, its own to each car, so that one car's lamps light alone.
 */
import { wrap } from '#engine/packages/math/src/scalar/reals.ts'
import type { Families, Look } from '../kit/engineTypes.ts'

/** Every surface of the sedan, each drawn in its own material. */
export const SLOTS = [
  'paint',
  'panel',
  'vinyl',
  'chrome',
  'trim',
  'underbody',
  'rubber',
  'whitewall',
  'rim',
  'glass',
  'interior',
  'cabin',
  'headlamp',
  'tailLamp',
  'indicator',
  'plate',
  'beaconRed',
  'beaconBlue',
] as const
export type Slot = (typeof SLOTS)[number]
/** The light bar's two lenses: a police car's alone. */
type Beacon = 'beaconRed' | 'beaconBlue'
/** A livery's materials, slot by slot. */
export type Looks = Record<Exclude<Slot, Beacon>, Look> & Partial<Record<Beacon, Look>>

/** A paint: its colour, and whether it is a metallic one, its flakes under the clear coat. */
export interface Paint {
  colour: string
  metallic: boolean
}

/** A livery: the body's paint and the doors' where they differ, the roof's vinyl (`null`, a roof
 *  painted as the doors are), the upholstery, and whether it carries the police light bar. */
export interface Livery {
  kind: 'player' | 'police' | 'civilian'
  paint: Paint
  doors?: Paint
  vinyl: string | null
  interior: string
}

/** The player's car: a deep green metallic under a clear coat, a black vinyl top, tan inside. */
export const PLAYER: Livery = {
  kind: 'player',
  paint: { colour: '#0f3324', metallic: true },
  vinyl: '#141414',
  interior: '#8a6a45',
}

/** A police car: black, its doors and roof white, dark grey inside, its light bar on the roof. */
export const POLICE: Livery = {
  kind: 'police',
  paint: { colour: '#0a0b0d', metallic: false },
  doors: { colour: '#ecebe6', metallic: false },
  vinyl: null,
  interior: '#2a2c30',
}

/** The traffic's colours, as the mid-1970s painted family sedans: the earth tones, the metallic
 *  blues and browns, a white, each with the roof and the upholstery it was ordered with. */
export const CIVILIAN_PALETTE: readonly Omit<Livery, 'kind'>[] = [
  { paint: { colour: '#c9a227', metallic: false }, vinyl: '#ece4cf', interior: '#6b4a2b' },
  { paint: { colour: '#5a6b2e', metallic: false }, vinyl: '#1a1a18', interior: '#3b4a2c' },
  { paint: { colour: '#b4521e', metallic: false }, vinyl: null, interior: '#5a3a22' },
  { paint: { colour: '#e9e1c8', metallic: false }, vinyl: '#4a3424', interior: '#7a5636' },
  { paint: { colour: '#6f93b5', metallic: true }, vinyl: '#ece9e2', interior: '#2c3d5c' },
  { paint: { colour: '#5a3a22', metallic: true }, vinyl: '#c4ab84', interior: '#a5835a' },
  { paint: { colour: '#a9adb0', metallic: true }, vinyl: '#151515', interior: '#1d1c1b' },
  { paint: { colour: '#2e4d7a', metallic: true }, vinyl: null, interior: '#2c3d5c' },
  { paint: { colour: '#efefea', metallic: false }, vinyl: '#6a1c1c', interior: '#6a1c1c' },
  { paint: { colour: '#5c1520', metallic: true }, vinyl: '#ece9e2', interior: '#e4d8c0' },
]

/** The `k`-th colour of the traffic, round the palette. */
export const civilian = (k: number): Livery => ({
  kind: 'civilian',
  ...CIVILIAN_PALETTE[wrap(Math.round(k), CIVILIAN_PALETTE.length)],
})

/**
 * The materials of the sedans of one world. The ones every car shares — chrome, trim, tyres,
 * glass — are made once; a paint, a vinyl or an upholstery once a colour; each car's lamps its own.
 * @returns The looks of a livery.
 */
export function sedanLooks({ material }: Families<'material'>) {
  const standard = (color: string, roughness: number, metalness = 0) =>
    material.meshStandard({ color, roughness, metalness })
  const shared = {
    chrome: standard('#dfe3e8', 0.07, 1),
    trim: standard('#141516', 0.55, 0.1),
    underbody: standard('#0c0c0d', 0.9),
    rubber: standard('#161617', 0.9),
    whitewall: standard('#ebe8e0', 0.75),
    rim: standard('#2b2d30', 0.45, 0.6),
    // The dash, the carpet and the steering wheel: the cabin's dark plastics and pile.
    cabin: standard('#1b1a19', 0.8),
    plate: standard('#e6dec6', 0.55),
    // Thin tinted glass: the city's sky in it, the cabin seen through.
    glass: material.meshPhysical({
      color: '#e2ebe6',
      roughness: 0.02,
      metalness: 0,
      transmission: 0.92,
      ior: 1.52,
      thickness: 0.005,
      attenuationColor: '#7fa898',
      attenuationDistance: 0.04,
    }),
  }
  const once = <K>(make: (key: K) => Look) => {
    const made = new Map<string, Look>()
    return (key: K) => {
      const name = JSON.stringify(key)
      const look = made.get(name) ?? make(key)
      made.set(name, look)
      return look
    }
  }
  // A paint under a clear coat that mirrors the sky: a metallic one's flakes catch the light.
  const painted = once(({ colour, metallic }: Paint) =>
    material.meshPhysical({
      color: colour,
      metalness: metallic ? 0.6 : 0,
      roughness: metallic ? 0.34 : 0.4,
      clearcoat: 1,
      clearcoatRoughness: metallic ? 0.03 : 0.05,
    }),
  )
  const vinyl = once((colour: string) => standard(colour, 0.68))
  const upholstery = once((colour: string) => standard(colour, 0.6))
  const lens = (color: string, emissive: string, roughness = 0.12, metalness = 0.1) =>
    material.meshStandard({ color, emissive, emissiveIntensity: 0, roughness, metalness })
  return (livery: Livery): Looks => {
    const paint = painted(livery.paint),
      panel = livery.doors ? painted(livery.doors) : paint
    return {
      ...shared,
      paint,
      panel,
      vinyl: livery.vinyl === null ? panel : vinyl(livery.vinyl),
      interior: upholstery(livery.interior),
      headlamp: lens('#eef1f2', '#fff3dc', 0.05, 0.5),
      tailLamp: lens('#6e0a0a', '#ff1a10'),
      indicator: lens('#b8640c', '#ff9a1a'),
      ...(livery.kind === 'police'
        ? {
            beaconRed: lens('#8a0d0d', '#ff1a1a', 0.2, 0),
            beaconBlue: lens('#0d1f8a', '#1a4dff', 0.2, 0),
          }
        : {}),
    }
  }
}
