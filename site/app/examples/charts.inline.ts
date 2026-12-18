import roadmap from '../../content/gallery-roadmap.json' with { type: 'json' }
import { CHARTS } from '#engine/bench/kit/charts/index.ts'
import { readJsonFolder } from '../../content/i18n/jsonFolder.ts'
import { lazyPart } from '../../content/lazyPart.ts'
import type { LazyPart } from '../../content/lazyPart.ts'

/** The ids of the engine's charts (`bench/kit/charts/index.ts`), in the order its index lists
 *  them: the charts section's examples (`list.ts`). Read when the portal is built, so the bundle
 *  holds the ids and no chart (`scripts/docs/inline-modules.ts`). */
export const CHART_IDS = CHARTS.map(({ id }) => id)

// A chart's id is its example's address and the key of its words: one the gallery's own examples
// already take would show one of the two pages under both titles.
const taken = new Set(roadmap.entries.map(({ id }) => id))
const clashing = CHART_IDS.filter((id) => taken.has(id))
if (clashing.length)
  throw new Error(`An engine chart takes the id of a gallery example: ${clashing.join(', ')}`)

/** What a chart shows, what its right image looks like, and the name the language gives that
 *  image (the charts' banner reads `{shows} Right image: {right}`), in one language. */
export interface ChartWords {
  shows: string
  right: string
  rightLabel: string
}

/** The name of the right image in a language's banner of the charts: the words between its two
 *  slots, without their colon. */
const rightLabelOf = (banner = '') =>
  banner
    .replace('{shows}', '')
    .replace('{right}', '')
    .replace(/[\s\u00a0]*[:：][\s\u00a0]*$/, '')
    .trim()

/** Every chart's `shows` and `right` words (`site/examples/i18n/<code>.json`), by language code,
 *  each read on demand (`site/content/lazyPart.ts`): a chart's page fetches its language's index
 *  and its own words, never the language's whole file. */
export const CHART_WORDS: Record<
  string,
  LazyPart<Record<string, LazyPart<ChartWords>>>
> = Object.fromEntries(
  Object.entries(
    readJsonFolder<Record<string, { words?: { shows?: string; right?: string; banner?: string } }>>(
      new URL('../../examples/i18n/', import.meta.url),
      /^(.+)\.json$/,
    ),
  ).map(([code, words]) => {
    // The language's own, the same for every chart.
    const rightLabel = rightLabelOf(words.charts?.words?.banner)
    return [
      code,
      lazyPart(
        Object.fromEntries(
          CHART_IDS.flatMap((id) => {
            const { shows, right } = words[id]?.words ?? {}
            return shows && right ? [[id, lazyPart({ shows, right, rightLabel })]] : []
          }),
        ),
      ),
    ]
  }),
)
