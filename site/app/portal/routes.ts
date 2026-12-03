import { decodeLinkComponent as decodeId } from '../../content/uri.ts'
import { DEFAULT_LANGUAGE, isLanguage } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import type { PortalEntry } from '../../content/model.ts'

/** The portal's areas, each the first part of a route. */
const AREAS = ['learn', 'sandbox', 'examples', 'api'] as const
type NavArea = (typeof AREAS)[number]

/** The scene editor, a web application published apart from the site. */
export const EDITOR_URL = 'https://editor.trillion3d.com'

/** The header's entries, in navigation order: the portal's areas and the editor, which leaves the
 *  site. */
const NAV = ['learn', 'sandbox', 'examples', 'editor', 'api'] as const

/** A former area, its address kept: the scene editor left the site, and its old route opens the
 *  home, which points to the editor. */
const RETIRED_AREA = 'editor'

export interface PortalRoute {
  locale: Locale
  area: NavArea
  id: string
}

/** What a route resolves to, once the entries and examples are known. */
export type ResolvedPage =
  | { kind: 'home' }
  | { kind: 'entry'; entry: PortalEntry }
  | { kind: 'examples' }
  | { kind: 'example'; id: string }
  /** The sandbox, started from the example `id`, or from the default one when `id` is empty. */
  | { kind: 'sandbox'; id: string }
  | { kind: 'api-index' }
  | { kind: 'not-found' }

const AREA_SET: ReadonlySet<string> = new Set(AREAS)
const isArea = (value: string | undefined): value is NavArea =>
  value !== undefined && AREA_SET.has(value)

/** The entry sections read in Learn, as guides; the others are the API reference. */
export const LEARN_SECTIONS = ['course', 'guides', 'internals']

/** The header's links for `route`, each named by its entry: an area's first page, the route's own
 *  area current, or the editor's own address. */
export const navLinks = (route: PortalRoute) =>
  NAV.map((name) =>
    isArea(name)
      ? {
          name,
          href: routeHref({ locale: route.locale, area: name, id: name === 'learn' ? 'home' : '' }),
          current: route.area === name,
        }
      : { name, href: EDITOR_URL, current: false },
  )

/** Whether the area has a sidebar on wide screens: the sandbox takes the width. */
export const hasSidebar = (route: PortalRoute) => route.area !== 'sandbox'

/**
 * Reads `#/<locale>/<area>/<id>`. A hash without a locale opens the home page in
 * `fallbackLocale`, and so does a retired area in its locale; an unknown area keeps its whole path
 * as the id, which then resolves to no page.
 */
export function parseRoute(hash: string, fallbackLocale: Locale = DEFAULT_LANGUAGE): PortalRoute {
  const parts = String(hash).replace(/^#\/?/, '').split('/').filter(Boolean)
  if (!isLanguage(parts[0])) return { locale: fallbackLocale, area: 'learn', id: 'home' }
  const [locale, area] = parts
  if (!area || area === RETIRED_AREA) return { locale, area: 'learn', id: 'home' }
  if (!isArea(area)) return { locale, area: 'learn', id: decodeId(parts.slice(1).join('/')) }
  const id = decodeId(parts.slice(2).join('/'))
  return { locale, area, id: id || (area === 'learn' ? 'home' : '') }
}

export function routeHref(route: PortalRoute) {
  const id = route.id ? `/${encodeURIComponent(route.id)}` : ''
  return `#/${route.locale}/${route.area}${id}`
}

export function entryRoute(entry: PortalEntry, locale: Locale) {
  const area = LEARN_SECTIONS.includes(entry.section) ? 'learn' : 'api'
  return routeHref({ locale, area, id: entry.id })
}

export function resolvePage(
  route: PortalRoute,
  entries: PortalEntry[],
  exampleIds: string[] = [],
): ResolvedPage {
  const { area, id } = route
  const entry = entries.find((candidate) => candidate.id === id)
  const learnEntry = entry && LEARN_SECTIONS.includes(entry.section)
  if (area === 'learn' && id === 'home') return { kind: 'home' }
  if (area === 'learn' && entry && learnEntry) return { kind: 'entry', entry }
  if (area === 'examples' && !id) return { kind: 'examples' }
  if (area === 'examples' && exampleIds.includes(id)) return { kind: 'example', id }
  if (area === 'sandbox' && (!id || exampleIds.includes(id))) return { kind: 'sandbox', id }
  if (area === 'api' && !id) return { kind: 'api-index' }
  if (area === 'api' && entry && !learnEntry) return { kind: 'entry', entry }
  return { kind: 'not-found' }
}
