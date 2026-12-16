import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App.tsx'
import type { PortalStart } from './App.tsx'
import { currentRoute } from './hooks/useRoute.ts'
import { detectedLanguage, loadLanguage } from './i18n.ts'
import { followPortalLinks } from './portal/navigation.ts'
import { legacyHashPath, routeHref } from './portal/routes.ts'
import { DEFAULT_LANGUAGE } from '../content/i18n/dictionary.ts'

const root = document.getElementById('portal')
if (root) {
  // A former address, `#/<locale>/<area>/<id>`, becomes the page's own.
  const legacy = legacyHashPath(location.hash)
  if (legacy) history.replaceState(null, '', legacy)
  // The root is the English home; a first visit there in another language opens that one's home.
  const detected = detectedLanguage()
  if (location.pathname === '/' && !legacy && detected !== DEFAULT_LANGUAGE)
    history.replaceState(null, '', routeHref({ locale: detected, area: 'learn', id: 'home' }))
  const route = currentRoute()
  // The first page renders in its language: its dictionary is read first, and the reference's
  // words with it on a page of the reference, which the build wrote whole.
  const [, entries] = await Promise.all([
    loadLanguage(route.locale),
    route.area === 'api'
      ? import('./portal/data.ts')
          .then(({ loadEntries }) => loadEntries(route.locale))
          // A chunk gone with a deploy: the portal starts anyway, `useEntries` falls back on its own.
          .catch(() => undefined)
      : undefined,
  ])
  const start: PortalStart = { route, entries }
  followPortalLinks()
  /* The build wrote this address's page whole (`scripts/docs/pages.ts`): the portal takes it over
     as it stands. A page the build did not write as such (another language's home, a sandbox's
     example named in the query, an address it does not know, an address moved to above) is drawn
     anew. */
  const written = root.dataset.route === routeHref(route)
  if (written) hydrateRoot(root, <App start={start} />)
  else {
    // The portal writes this page's own title; the one the build wrote is another page's.
    document.head.querySelector('title')?.remove()
    createRoot(root).render(<App start={start} />)
  }
}
