import { lazy, Suspense, useEffect, useMemo } from 'react'
import { Entry } from './Entry.tsx'
import { Chapter } from './course/Chapter.tsx'
import { writtenExampleIds } from './examples/list.ts'
import { resolvePage, routeHref } from './portal/routes.ts'
import { ApiIndex } from './portal/ApiIndex.tsx'
import { NotFound } from './portal/NotFound.tsx'
import { Home } from './portal/Home.tsx'
import { canonicalEntryId } from './portal/entryLinks.ts'
import { pageTitle } from './portal/meta.ts'
import { useEntries } from './hooks/useEntries.ts'
import { usePageHead } from './hooks/usePageHead.ts'
import { useRoute } from './hooks/useRoute.ts'
import { PortalContext } from './layout/PortalContext.ts'
import { LanguageOffer } from './layout/LanguageOffer.tsx'
import { Shell } from './layout/Shell.tsx'
import type { PortalRoute, ResolvedPage } from './portal/routes.ts'
import type { Locale } from '../content/locale.ts'
import type { PortalEntry } from '../content/model.ts'

// The areas a route may never visit load on demand: the examples, the sandbox and its code editor,
// the migration guide — none of them on the home page.
const AREAS = {
  examples: () => import('./examples/Examples.tsx'),
  example: () => import('./examples/Example.tsx'),
  sandbox: () => import('./sandbox/Sandbox.tsx'),
  migration: () => import('./migration/ThreeMigration.tsx'),
}
const Examples = lazy(() => AREAS.examples().then((m) => ({ default: m.Examples })))
const Example = lazy(() => AREAS.example().then((m) => ({ default: m.Example })))
const Sandbox = lazy(() => AREAS.sandbox().then((m) => ({ default: m.Sandbox })))
const ThreeMigration = lazy(() => AREAS.migration().then((m) => ({ default: m.ThreeMigration })))

/** Every area's chunk, fetched once the first page is up, so that no later click waits on one. */
const preloadAreas = () => Promise.all(Object.values(AREAS).map((load) => load()))

function Page({ page, route }: { page: ResolvedPage; route: PortalRoute }) {
  const { locale } = route
  if (page.kind === 'home') return <Home locale={locale} />
  if (page.kind === 'api-index') return <ApiIndex />
  if (page.kind === 'examples') return <Examples locale={locale} />
  if (page.kind === 'example') return <Example id={page.id} locale={locale} />
  if (page.kind === 'sandbox') return <Sandbox id={page.id} locale={locale} />
  if (page.kind === 'entry' && page.entry.id === 'three-migration')
    return <ThreeMigration entry={page.entry} locale={locale} />
  if (page.kind === 'entry' && page.entry.chapter)
    return <Chapter entry={page.entry} locale={locale} />
  if (page.kind === 'entry') return <Entry entry={page.entry} locale={locale} />
  return <NotFound locale={locale} />
}

/** What a page starts from when it is not read from the browser: the route and the entries the
 *  build renders a page with (`scripts/docs/pages.ts`), and those the browser read before taking
 *  that page over. */
export interface PortalStart {
  route?: PortalRoute
  entries?: PortalEntry[]
  /** The language the reader was detected to read, when it is not the English home's they landed
   *  on: the home offers it (`LanguageOffer`). */
  offer?: Locale
}

export function App({ start = {} }: { start?: PortalStart }) {
  const route = useRoute(start.route)
  useEffect(() => {
    const timer = setTimeout(() => void preloadAreas(), 1000)
    return () => clearTimeout(timer)
  }, [])
  const { entries, complete } = useEntries(route.locale, route.area === 'api', start.entries)
  const portal = useMemo(() => {
    const id = route.area === 'api' ? canonicalEntryId(entries, route.id) : route.id
    return { route: { ...route, id }, entries }
  }, [entries, route])
  const page = useMemo(
    () => resolvePage(portal.route, entries, writtenExampleIds),
    [portal.route, entries],
  )
  usePageHead(routeHref(portal.route))
  return (
    <PortalContext value={portal}>
      {/* One title for every page, written whole by the build and kept by the portal; none while
          the reference is still read, its page not known yet. */}
      {(route.area !== 'api' || complete) && <title>{pageTitle(page, portal.route.locale)}</title>}
      <Shell>
        {/* One boundary per area, whose chunk loads once; the page is keyed by its route, so
            the page that leaves is unmounted and a new one starts from its own state. */}
        <Suspense
          key={`${route.locale}/${route.area}`}
          fallback={<span className="loading loading-spinner loading-md" role="status" />}
        >
          {route.area === 'api' && !complete ? (
            <span className="loading loading-spinner loading-md" role="status" />
          ) : (
            <Page key={`${route.area}/${route.id}`} page={page} route={portal.route} />
          )}
        </Suspense>
      </Shell>
      {start.offer && <LanguageOffer locale={start.offer} />}
    </PortalContext>
  )
}
