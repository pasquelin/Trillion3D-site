/** The column counts the home's mosaic is laid out at, narrowest first: two on a phone, three
 *  from `md`, four from `xl`, five from `2xl`, six from 1920 px. */
export const MOSAIC_COLUMNS = [2, 3, 4, 5, 6] as const
export type MosaicColumns = (typeof MOSAIC_COLUMNS)[number]

/** One band of the mosaic: its tiles, each named by a letter in DOM order, and, at each column
 *  count, the rows of the band where each letter covers a rectangle. Every row is full: a band
 *  leaves no hole, and the mosaic ends on a full row at every width. From four columns no tall
 *  tile stands alone against the band's edge. */
interface Band {
  /** The tiles' examples, in order, one per letter from `a`. */
  ids: readonly string[]
  rows: Record<MosaicColumns, readonly string[]>
}

/** The mosaic of the home: four bands of five or six tiles, the most striking examples in the
 *  large cases — square, wide or tall —, the others around them. */
export const MOSAIC_BANDS: readonly Band[] = [
  {
    ids: [
      'a-walk-down-the-bistro-street',
      'orbit-around-a-clockwork',
      'a-neon-sign',
      'a-molecule',
      'a-city-from-rules',
    ],
    rows: {
      2: ['a a', 'a a', 'b c', 'd e'],
      3: ['a a b', 'a a c', 'd e e'],
      4: ['a a b c', 'a a d e'],
      5: ['a a b c c', 'a a d e e'],
      6: ['a a b b c d', 'a a b b e e'],
    },
  },
  {
    ids: [
      'a-vase-turned-on-the-lathe',
      'spin-an-astrolabe',
      'a-field-of-pebbles',
      'blobs-that-merge',
      'toon-shading',
      'a-staircase-from-one-step',
    ],
    rows: {
      2: ['a b', 'c c', 'd e', 'd f'],
      3: ['a b b', 'c d e', 'c f f'],
      4: ['a c b b', 'd c e f'],
      5: ['a b b c d', 'e b b c f'],
      6: ['a b b c d d', 'e b b c f f'],
    },
  },
  {
    ids: [
      'frosted-glass',
      'soft-smoke-particles',
      'a-ring-of-lamps',
      'ten-thousand-lamps',
      'a-world-of-blocks',
    ],
    rows: {
      2: ['a b', 'c c', 'c c', 'd e'],
      3: ['a b b', 'c c d', 'c c e'],
      4: ['a b c c', 'd e c c'],
      5: ['a a c c b', 'd d c c e'],
      6: ['a a c c d d', 'b e c c d d'],
    },
  },
  {
    ids: [
      'from-a-grain-to-a-planet',
      'decals-in-an-alley',
      'letters-carved-in-relief',
      'a-matcap-sculpture',
      'instances-in-colour',
    ],
    rows: {
      2: ['a a', 'b c', 'b d', 'e e'],
      3: ['a a b', 'c d b', 'e e e'],
      4: ['a a c b', 'e e c d'],
      5: ['a a b c c', 'd e e c c'],
      6: ['a a b d c c', 'a a e e c c'],
    },
  },
]

/** The letter of the `index`th tile of a band. */
export const letterOf = (index: number) => String.fromCharCode(97 + index)

/** How many columns `letter` spans in `rows`. */
export const spanOf = (rows: readonly string[], letter: string) =>
  Math.max(...rows.map((row) => row.split(' ').filter((cell) => cell === letter).length))
