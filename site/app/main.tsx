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
          // Not read: a chunk gone with a deploy, or the network.
          .catch(() => null)
      : undefined,
  ])
  /* The build wrote this address's page whole (`scripts/docs/pages.ts`): the portal takes it over
     as it stands. A page the build did not write as such (another language's home, a sandbox's
     example named in the query, an address it does not know, an address moved to above) is drawn
     anew. */
  const written = root.dataset.route === routeHref(route)
  const start: PortalStart = { route, entries: entries ?? undefined }
  // A written page of the reference whose words did not come stays the page the build wrote, its
  // links plain ones: the portal would draw it without them, not found.
  if (entries === null && written) {
    // Left as written.
  } else if (written) {
    followPortalLinks()
    hydrateRoot(root, <App start={start} />)
  } else {
    followPortalLinks()
    // The portal writes this page's own title; the one the build wrote is another page's.
    document.head.querySelector('title')?.remove()
    createRoot(root).render(<App start={start} />)
  }
}
