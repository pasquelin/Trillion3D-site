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
  const welcomed = location.pathname === '/' && !legacy && detectedLanguage() !== DEFAULT_LANGUAGE
  if (welcomed)
    history.replaceState(
      null,
      '',
      routeHref({ locale: detectedLanguage(), area: 'learn', id: 'home' }),
    )
  const route = currentRoute()
  // The first page renders in its language: its dictionary is read first, and the reference's
  // words with it on a page of the reference, which the build wrote whole.
  await loadLanguage(route.locale)
  const start: PortalStart = { route }
  if (route.area === 'api')
    start.entries = await import('./portal/data.ts').then(({ loadEntries }) =>
      loadEntries(route.locale),
    )
  followPortalLinks()
  /* The build wrote this address's page whole (`scripts/docs/pages.ts`): the portal takes it over
     as it stands. A page the build did not write as such (another language's home, a sandbox's
     example named in the query, an address it does not know) is drawn anew. */
  const written = root.dataset.route === routeHref(route) && !legacy && !welcomed
  if (written) hydrateRoot(root, <App start={start} />)
  else {
    // The portal writes this page's own title; the one the build wrote is another page's.
    document.head.querySelector('title')?.remove()
    createRoot(root).render(<App start={start} />)
  }
}
