import roadmap from '../../content/gallery-roadmap.json' with { type: 'json' }
import { dictionaryOf, wordFor } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { CHART_IDS } from './charts.inline.ts'
import { EXAMPLE_THUMBNAILS, WEBP_THUMBNAILS } from './thumbnails.inline.ts'

/** One entry of the gallery roadmap. A ready example has a file and no status. One still to write
 *  is `buildable`, or `needs-engine` with the feature it lacks. One written against the intended
 *  API but parked until the engine draws it is `waiting-engine`: its `file`, the feature it lacks
 *  and the `issue` that delivers it. Its words — title, the feature it lacks — are each language's
 *  `gallery`, by its id. */
interface RoadmapEntry {
  id: string
  theme: string
  /** The day its page was first committed, `YYYY-MM-DD`: what `newestFirst` sorts by. */
  added: string
  /** Where the site serves the page. */
  file: string
  /** The page's source under `site/`, when the build serves it at `file` from another one: the
   *  charts section's one page, served once per chart (`scripts/docs/site.ts`). */
  source?: string
  status?: 'buildable' | 'needs-engine' | 'waiting-engine'
  issue?: number
}

/** The charts section: one example per chart of the engine (`bench/kit/charts/`), small worlds
 *  made by code for one image or cadence problem, whose right image is known — in the order the
 *  engine's index lists them (`CHART_IDS`), never typed here. Each is served at its own address
 *  from the section's one page, which shows the chart its address names. */
const CHARTS_THEME = 'charts'
/** The day the charts section was added: its charts share it, the engine's index dating none. */
const CHARTS_ADDED = '2026-11-15'
const chartEntries: RoadmapEntry[] = CHART_IDS.map((id) => ({
  id,
  theme: CHARTS_THEME,
  added: CHARTS_ADDED,
  file: `examples/charts/${id}.html`,
  source: 'examples/charts/chart.html',
}))

const roadmapEntries = [...(roadmap.entries as RoadmapEntry[]), ...chartEntries]

/** The source of an example's page, under `site/`. */
export const pageSource = ({ file, source = file }: { file: string; source?: string }) => source

/** Whether an example is complete: it has source and waits on no engine capability. */
export const isReady = ({ file, status }: RoadmapEntry) => Boolean(file) && !status

export const readyEntries = roadmapEntries.filter(isReady)

/** Written examples parked until the engine draws them, each naming the issue it waits for. */
export const parkedEntries = roadmapEntries.filter(({ status }) => status === 'waiting-engine')

/** Examples with source to open: complete ones and pages parked on an engine capability. */
export const writtenEntries = roadmapEntries.filter(({ file }) => Boolean(file))

export const writtenExampleIds = writtenEntries.map(({ id }) => id)

/** Whether an example has a prompt (`site/content/prompts/`): every written one but the charts
 *  section's, whose world is the engine's code and moves with it, not the page's. */
export const hasPrompt = ({ theme }: { theme: string }) => theme !== CHARTS_THEME

/** Each theme's presentation: runnable work first, then parked source, then unwritten titles.
 *  The charts section comes last. */
export const themedEntries = [...roadmap.themes, CHARTS_THEME].map((theme) => {
  const entries = roadmapEntries.filter((entry) => entry.theme === theme)
  return {
    theme,
    ready: entries.filter(isReady),
    parked: entries.filter((entry) => Boolean(entry.file) && !isReady(entry)),
    coming: entries.filter((entry) => !entry.file),
  }
})

/** Written examples in the sidebar, complete first and then parked, as on the gallery page. */
export const writtenThemes = themedEntries
  .map(({ theme, ready, parked }) => ({ theme, entries: [...ready, ...parked] }))
  .filter(({ entries }) => entries.length > 0)

/** Every written example in one list, the last added first; those of one day keep the gallery's
 *  order. */
export const newestFirst = writtenThemes
  .flatMap(({ entries }) => entries)
  .sort((a, b) => b.added.localeCompare(a.added))

/** A theme's title in `locale`: `gallery.themes.<id>`. */
export const themeTitle = (id: string, locale: Locale) =>
  wordFor(dictionaryOf(locale).gallery.themes, id) ?? id

/** An example's title in `locale`: `gallery.titles.<id>`. */
export const exampleTitle = (id: string, locale: Locale) =>
  wordFor(dictionaryOf(locale).gallery.titles, id) ?? id

/** The engine feature an example waits for, in `locale`, when it waits for one. */
export const exampleMissing = (id: string, locale: Locale) =>
  wordFor(dictionaryOf(locale).gallery.missing, id)

/** The flagships, shown large on the home page, one per band of its mosaic. */
const FLAGSHIPS = [
  'long-district',
  'particles-responsive',
  'a-ring-of-lamps',
  'glass-on-the-table',
  'orbit-around-a-clockwork',
  'walk-through-a-temple',
  'spin-an-astrolabe',
  'a-terrain-from-a-height-map',
]

/** Examples kept off the home while a defect of the engine shows in them. */
const HELD_BACK = ['a-robot-that-walks-and-waves']

// The charts section's charts stay off the home too: probes of the engine, not its showcase.
const shown = readyEntries.filter(
  ({ id, theme }) => theme !== CHARTS_THEME && !HELD_BACK.includes(id),
)
const others = shown.filter(({ id }) => !FLAGSHIPS.includes(id))

/** Every ready example not held back, in the home mosaic's order: each flagship, then four of
 *  the others — a large tile and the four small ones beside it fill one band —, then the rest. */
export const mosaicEntries = [
  ...FLAGSHIPS.flatMap((id, index) => [
    ...shown.filter((entry) => entry.id === id),
    ...others.slice(index * 4, index * 4 + 4),
  ]),
  ...others.slice(FLAGSHIPS.length * 4),
].map((entry) => ({ entry, large: FLAGSHIPS.includes(entry.id) }))

export const examplePlaceholder = './assets/example-in-progress.svg'
const capturedExamples = new Set(EXAMPLE_THUMBNAILS)
const webpExamples = new Set(WEBP_THUMBNAILS)

const THUMBNAILS = './assets/examples/thumbnails'
/** The width of a capture's half-size WebP copy, named by it: `<id>-400.webp`. */
export const SMALL_THUMBNAIL_WIDTH = 400

/** The capture of `id` in `extension`, else the shared placeholder. */
const captureOf = (id: string, extension: string) =>
  capturedExamples.has(id) ? `${THUMBNAILS}/${id}.${extension}` : examplePlaceholder

/** The example's captured render when present at build time, otherwise the shared placeholder:
 *  in WebP, a tenth of the capture's weight, with a half-size copy beside it (`thumbnailSet`). */
export const thumbnailOf = (id: string) => captureOf(id, webpExamples.has(id) ? 'webp' : 'png')

/** The capture as taken, in PNG: the picture a social network or an image search is given. */
export const shareThumbnailOf = (id: string) => captureOf(id, 'png')

/** The widths a picture of `thumbnailOf` is written at, for `srcset`; none for the placeholder,
 *  a drawing that has one size for all. */
export const thumbnailSet = (src: string) =>
  src.startsWith(`${THUMBNAILS}/`) && src.endsWith('.webp')
    ? `${src.slice(0, -'.webp'.length)}-${SMALL_THUMBNAIL_WIDTH}.webp ${SMALL_THUMBNAIL_WIDTH}w, ${src} 800w`
    : undefined
