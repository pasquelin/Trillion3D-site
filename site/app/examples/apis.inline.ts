import { readFileSync } from 'node:fs'
import reference from '../../content/reference/api.json' with { type: 'json' }
import { pageSource, writtenEntries } from './list.ts'
import { pageReads, uses } from './usage.ts'

/** The reference's entries, each a page of its own (`/<locale>/api/<id>/`), in its order. */
const ids = (reference as { id: string }[]).map(({ id }) => id)

/** What each written example reads of the engine, by example id: the reference's entries its
 *  page uses (`uses`), in the reference's order. */
const used = writtenEntries.map((example) => {
  const page = pageReads(
    readFileSync(new URL(`../../${pageSource(example)}`, import.meta.url), 'utf8'),
  )
  return [example.id, ids.filter((id) => uses(id, page))] as const
})

/** The entries any example uses, once each: `EXAMPLE_APIS` names them by their place here. */
export const API_NAMES = [...new Set(used.flatMap(([, entries]) => entries))]

/** The reference entries each written example uses, by example id, as places in `API_NAMES`: the
 *  bundle holds each entry's name once. An example that uses none is left out. Read from the
 *  example pages when the portal is built. */
export const EXAMPLE_APIS: Record<string, number[]> = Object.fromEntries(
  used
    .filter(([, entries]) => entries.length > 0)
    .map(([id, entries]) => [id, entries.map((entry) => API_NAMES.indexOf(entry))]),
)
