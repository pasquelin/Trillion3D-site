import type { PortalEntry } from '../model.ts'

type Parametered = Pick<PortalEntry, 'id' | 'parameters'>

/** The most fields of a type every page that takes it spells out: a longer table is written once. */
const SHORT = 12

/** Whether the parameter `name` is a field of the parameter `parent` (`options?`, `options.hiz?`). */
export const isFieldOf = (parent: string, name: string) =>
  name.startsWith(`${parent.replace(/\?$/, '')}.`)

/** The long tables of fields a page does not repeat: by entry id, the parameters whose type an
 *  earlier entry already spells out, field by field. The first keeps the table whole; the others
 *  fold it, since a search engine takes pages that differ by one line for copies of one page. */
export function sharedFields(entries: Parametered[]): Record<string, string[]> {
  const written = new Set<string>()
  const folded: Record<string, string[]> = {}
  for (const { id, parameters = [] } of entries)
    for (const { name, type } of parameters) {
      if (parameters.filter((row) => isFieldOf(name, row.name)).length <= SHORT) continue
      if (written.has(type)) (folded[id] ??= []).push(name)
      else written.add(type)
    }
  return folded
}
