import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App.tsx'
import type { PortalStart } from './App.tsx'
import { currentRoute } from './hooks/useRoute.ts'
import { detectedLanguage, loadRoute } from './i18n.ts'
import { followPortalLinks } from './portal/navigation.ts'
import { legacyHashPath, routeHref } from './portal/routes.ts'
import { DEFAULT_LANGUAGE } from '../content/i18n/dictionary.ts'

const root = document.getElementById('portal')
if (root) {
  // A former address, `#/<locale>/<area>/<id>`, becomes the page's own.
  const legacy = legacyHashPath(location.hash)
  if (legacy) history.replaceState(null, '', legacy)
  // The root is the English home and stays so, whatever the reader reads: a reader detected to
  // read another language is offered that one's home, never sent there (`LanguageOffer`); one
  // who picked another language by hand was sent before this ran (`ROOT_LANGUAGE_SCRIPT`). The
  // detection is read before the route's language becomes i18next's.
  const detected = detectedLanguage()
  const route = currentRoute()
  // The first page renders in its language: its words are read first, with a lesson's prose on a
  // page of the lessons, and the names of the reference and its entry on a page of the reference.
  const ready = await loadRoute(route)
  /* The build wrote this address's page whole (`scripts/docs/pages.ts`): the portal takes it over
     as it stands. A page the build did not write as such (a sandbox's example named in the
     query, an address it does not know, a former address moved to above) is drawn anew. */
  const written = root.dataset.route === routeHref(route)
  const start: PortalStart = {
    route,
    offer: location.pathname === '/' && detected !== DEFAULT_LANGUAGE ? detected : undefined,
  }
  // A written page whose words did not come — a lesson's prose, the reference's names or entry —
  // stays the page the build wrote, its links plain ones: the portal would draw it without them,
  // not found or empty.
  if (!ready && written) {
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
