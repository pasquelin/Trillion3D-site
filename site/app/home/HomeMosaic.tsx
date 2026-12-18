import type { CSSProperties } from 'react'
import type { Locale } from '../../content/locale.ts'
import { ExampleTile } from './HomeParts.tsx'
import { letterOf, MOSAIC_BANDS, MOSAIC_COLUMNS, spanOf } from './mosaic.ts'
import type { MosaicColumns } from './mosaic.ts'

/** Each column count's grid: its columns, and the band's areas, rows and shape read from the
 *  custom properties the band sets (`bandStyle`). Six columns from 1920 px. */
const BAND_GRID = [
  'grid-cols-2 [grid-template-areas:var(--areas-2)] grid-rows-[repeat(var(--rows-2),minmax(0,1fr))] aspect-(--shape-2)',
  'md:grid-cols-3 md:[grid-template-areas:var(--areas-3)] md:grid-rows-[repeat(var(--rows-3),minmax(0,1fr))] md:aspect-(--shape-3)',
  'xl:grid-cols-4 xl:[grid-template-areas:var(--areas-4)] xl:grid-rows-[repeat(var(--rows-4),minmax(0,1fr))] xl:aspect-(--shape-4)',
  '2xl:grid-cols-5 2xl:[grid-template-areas:var(--areas-5)] 2xl:grid-rows-[repeat(var(--rows-5),minmax(0,1fr))] 2xl:aspect-(--shape-5)',
  'min-[120rem]:grid-cols-6 min-[120rem]:[grid-template-areas:var(--areas-6)] min-[120rem]:grid-rows-[repeat(var(--rows-6),minmax(0,1fr))] min-[120rem]:aspect-(--shape-6)',
].join(' ')

/** A band's areas, rows and shape at each column count, as custom properties: its cells kept at
 *  the renders' 16:10, its height known before a picture loads. */
function bandStyle(rows: Record<MosaicColumns, readonly string[]>) {
  const style: Record<string, string | number> = {}
  for (const columns of MOSAIC_COLUMNS) {
    style[`--areas-${columns}`] = rows[columns].map((row) => `"${row}"`).join(' ')
    style[`--rows-${columns}`] = rows[columns].length
    style[`--shape-${columns}`] = `${columns * 16} / ${rows[columns].length * 10}`
  }
  return style as CSSProperties
}

/** The width a tile takes, for `srcset`: its columns' share of the content area at each column
 *  count — the whole screen on a phone, less the sidebar from `lg`. */
function sizesOf(rows: Record<MosaicColumns, readonly string[]>, letter: string) {
  const share = (columns: MosaicColumns) => (spanOf(rows[columns], letter) / columns).toFixed(3)
  return [
    `(min-width: 120rem) calc((100vw - 21rem) * ${share(6)})`,
    `(min-width: 96rem) calc((100vw - 21rem) * ${share(5)})`,
    `(min-width: 80rem) calc((100vw - 21rem) * ${share(4)})`,
    `(min-width: 64rem) calc((100vw - 21rem) * ${share(3)})`,
    `(min-width: 48rem) calc(100vw * ${share(3)})`,
    `calc(100vw * ${share(2)})`,
  ].join(', ')
}

/** The bands, their custom properties and their tiles' `sizes` worked out once: the data is fixed. */
const BANDS = MOSAIC_BANDS.map(({ ids, rows }) => ({
  style: bandStyle(rows),
  tiles: ids.map((id, index) => {
    const letter = letterOf(index)
    return { id, letter, sizes: sizesOf(rows, letter) }
  }),
}))

/**
 * The home's mosaic of examples: bands of tiles of several sizes — square, wide, tall, large —,
 * each band a grid whose areas leave no hole at any column count, from two on a phone to six on a
 * very wide screen. The tiles are read in their DOM order, a band after the other.
 */
export function HomeMosaic({ locale }: { locale: Locale }) {
  return (
    <div className="grid gap-3">
      {BANDS.map(({ style, tiles }) => (
        <ul key={tiles[0].id} className={`grid gap-3 ${BAND_GRID}`} style={style}>
          {tiles.map(({ id, letter, sizes }) => (
            <li key={id} className="min-h-0 min-w-0" style={{ gridArea: letter }}>
              <ExampleTile id={id} locale={locale} sizes={sizes} fill captionClass="md:text-base" />
            </li>
          ))}
        </ul>
      ))}
    </div>
  )
}
