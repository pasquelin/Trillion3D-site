import { isLanguage } from '../../content/i18n/dictionary.ts'

/** The event the portal sends when it moves to another of its addresses itself; the browser's own
 *  moves, back and forward, send `popstate`. */
const NAVIGATE = 'portal:navigate'

/** Whether `url` is a page of the portal, the root or under a language (`/fr/…`), and not a file
 *  the site serves beside it (an example's own page, an asset). */
const isPortalAddress = (url: URL) =>
  url.origin === location.origin && (url.pathname === '/' || isLanguage(url.pathname.split('/')[1]))

/** Moves to the portal address `href` without loading the page again. */
export function navigate(href: string) {
  history.pushState(null, '', href)
  dispatchEvent(new Event(NAVIGATE))
}

/** Calls `listener` after every move between the portal's addresses; returns what stops it. */
export function onNavigate(listener: () => void) {
  addEventListener(NAVIGATE, listener)
  addEventListener('popstate', listener)
  return () => {
    removeEventListener(NAVIGATE, listener)
    removeEventListener('popstate', listener)
  }
}

/** What `load` gives for `key`, asked for once and the same promise kept, so that a component can
 *  wait for it with `use`; it never rejects. Undefined when it could not be read: the read stays
 *  failed on the page that asked for it — a component waiting for it would otherwise ask again at
 *  every render — and is asked for again on the next page, or once the network is back. The
 *  build, with no page to move to, keeps the failure: its page is written without what failed. */
export function readOncePerPage<K, T>(
  cache: Map<K, Promise<T | undefined>>,
  key: K,
  load: () => Promise<T>,
): Promise<T | undefined> {
  let value = cache.get(key)
  if (!value) {
    value = load().catch(() => {
      if (typeof addEventListener !== 'function') return undefined
      const forget = () => {
        cache.delete(key)
        stop()
        removeEventListener('online', forget)
      }
      const stop = onNavigate(forget)
      addEventListener('online', forget)
      return undefined
    })
    cache.set(key, value)
  }
  return value
}

/** Opens a click on a link to another page of the portal in place: every page is a real address,
 *  written whole by the build for whoever arrives on it, and the portal draws the next one itself.
 *  A link that opens elsewhere (a modifier key, a target, a download), leaves the portal or only
 *  moves within the page is left to the browser. */
export function followPortalLinks() {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = (event.target as Element | null)?.closest?.('a[href]')
    if (!(link instanceof HTMLAnchorElement)) return
    if (link.target && link.target !== '_self') return
    if (link.hasAttribute('download')) return
    const url = new URL(link.href)
    if (!isPortalAddress(url)) return
    const samePage = url.pathname === location.pathname && url.search === location.search
    if (samePage && url.hash) return
    event.preventDefault()
    if (!samePage) navigate(url.pathname + url.search + url.hash)
  })
}
