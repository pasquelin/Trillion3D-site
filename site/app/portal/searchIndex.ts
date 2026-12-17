import { kindName } from '../../content/i18n/dictionary.ts'
import { searchText } from '../../content/reference/searchText.ts'
import type { Locale } from '../../content/locale.ts'
import type { PortalEntry } from '../../content/model.ts'
import { exampleTitle, writtenEntries } from '../examples/list.ts'
import { entryRoute, routeHref } from './routes.ts'
import type { SearchItem } from './search.ts'
import type { BadgeTone } from '../ui/Badge.tsx'
import { wordsOf } from '../i18n.ts'

/** One colour per kind of page, so a result's badge says at a glance what it opens. */
const TONES: Record<string, BadgeTone> = {
  Guide: 'info',
  Example: 'success',
  Function: 'primary',
  Type: 'secondary',
  Constant: 'warning',
  Chapter: 'accent',
}

/** Everything the site search reads, in `locale`: every guide and API entry, and every written
 * example. `texts` gives an entry's text by its id when the entry is known by its name alone (the
 * reference's, `loadSearch`). */
export function searchIndex(
  entries: PortalEntry[],
  locale: Locale,
  texts: Record<string, string> = {},
): SearchItem[] {
  const t = wordsOf(locale)
  const pages = entries.map((entry) => ({
    key: `entry:${entry.id}`,
    title: entry.title || entry.id,
    text: Object.hasOwn(texts, entry.id) ? texts[entry.id] : searchText(entry),
    kind: kindName(entry.kind, locale),
    tone: TONES[entry.kind] ?? 'neutral',
    href: entryRoute(entry, locale),
  }))
  const examples = writtenEntries.map((entry) => ({
    key: `example:${entry.id}`,
    title: exampleTitle(entry.id, locale),
    text: entry.id,
    kind: t('kind.Example'),
    tone: TONES.Example,
    href: routeHref({ locale, area: 'examples', id: entry.id }),
  }))
  return [...pages, ...examples]
}
