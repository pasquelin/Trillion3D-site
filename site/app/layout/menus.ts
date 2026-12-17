import { dictionaryOf, wordFor } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { entrySummary, SECTIONS } from '../../content/model.ts'
import type { PortalEntry } from '../../content/model.ts'
import { exampleTitle, themeTitle, thumbnailOf, writtenThemes } from '../examples/list.ts'
import { expandEntryLinks } from '../portal/entryLinks.ts'
import { entryArea, entryRoute, LEARN_SECTIONS, routeHref } from '../portal/routes.ts'
import type { PortalRoute } from '../portal/routes.ts'
import { search } from '../portal/search.ts'
import type { ExampleGroup } from './ExampleList.tsx'
import type { SidebarMenuGroup } from './SidebarMenu.tsx'
import { wordsOf } from '../i18n.ts'

/** A section's title: its `section.<id>` in the dictionary, or a family's own name. */
const sectionTitle = (id: string, locale: Locale) => wordFor(dictionaryOf(locale).section, id) ?? id

/** One group per entry section: Learn's guides, or the API reference's families. */
function entryGroups(entries: PortalEntry[], route: PortalRoute, learn: boolean) {
  const t = wordsOf(route.locale)
  // The reference's written pages: one per entry, at its own id. A symbol that is none of them
  // has no page, and its item opens its entry's. A lesson's links all keep its own id: none needed.
  const pages = new Set(
    learn ? [] : entries.filter((entry) => entryArea(entry) === 'api').map(({ id }) => id),
  )
  return SECTIONS.filter((id) => LEARN_SECTIONS.includes(id) === learn)
    .map((section) => ({
      id: section,
      title: sectionTitle(section, route.locale),
      items: expandEntryLinks(entries.filter((entry) => entry.section === section)).map(
        ({ entry, key, label, primary, id }) => ({
          key,
          label,
          href:
            id !== entry.id && pages.has(id)
              ? routeHref({ locale: route.locale, area: 'api', id })
              : entryRoute(entry, route.locale),
          // Links of one entry that share its route: only the primary one is current.
          active:
            (id === route.id && (primary || id !== entry.id)) || (entry.id === route.id && primary),
          dot: entry.issue ? t('common.inDevelopment') : undefined,
        }),
      ),
    }))
    .filter(({ items }) => items.length > 0)
}

/** Learn: the guides, section by section. */
export const learnMenu = (entries: PortalEntry[], route: PortalRoute): SidebarMenuGroup[] =>
  entryGroups(entries, route, true)

/** The API reference: one group per family of functions and types. */
export const apiMenu = (entries: PortalEntry[], route: PortalRoute) =>
  entryGroups(entries, route, false)

const SYMBOL = /^[A-Za-z_$][\w$.]*(\(\))?$/
/** What a title may add after a symbol to tell it from another of its name: `Side (engine
 *  contract)`. */
const QUALIFIER = / \([^()]*\)$/

/** The API reference's index: one item per entry that names symbols — its names and its own
 * first sentence —, family by family; an entry titled by a sentence is a guide, and stays out. A
 * symbol told apart by a word in brackets is still a symbol. */
export function apiIndex(entries: PortalEntry[], route: PortalRoute) {
  return SECTIONS.filter((id) => !LEARN_SECTIONS.includes(id))
    .map((section) => ({
      id: section,
      title: sectionTitle(section, route.locale),
      items: entries
        .filter((entry) => entry.section === section)
        .filter((entry) =>
          (entry.title || entry.id)
            .split(' · ')
            .every((name) => SYMBOL.test(name.replace(QUALIFIER, ''))),
        )
        .map((entry) => ({
          id: entry.id,
          href: entryRoute(entry, route.locale),
          label: entry.title || entry.id,
          summary: entrySummary(entry),
        })),
    }))
    .filter(({ items }) => items.length > 0)
}

/** Examples: written source theme by theme, with thumbnail fallbacks, matching `query`. */
export function examplesMenu(route: PortalRoute, query = ''): ExampleGroup[] {
  return writtenThemes
    .map(({ theme, entries }) => ({
      id: theme,
      title: themeTitle(theme, route.locale),
      items: search(
        entries.map((entry) => ({
          entry,
          title: exampleTitle(entry.id, route.locale),
          text: entry.id,
        })),
        query,
      ).map(({ entry, title }) => ({
        key: entry.id,
        label: title,
        href: routeHref({ locale: route.locale, area: 'examples', id: entry.id }),
        active: entry.id === route.id,
        thumbnail: thumbnailOf(entry.id),
      })),
    }))
    .filter(({ items }) => items.length > 0)
}
