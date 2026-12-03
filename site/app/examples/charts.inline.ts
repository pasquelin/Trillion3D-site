import roadmap from '../../content/gallery-roadmap.json' with { type: 'json' }
import { CHARTS } from '#engine/bench/kit/charts/index.ts'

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
