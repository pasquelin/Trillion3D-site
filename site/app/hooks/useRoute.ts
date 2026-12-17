import { startTransition, useEffect, useRef, useState } from 'react'
import { dictionaryOf } from '../../content/i18n/dictionary.ts'
import { chosenHome, detectedLanguage, i18n, loadRoute, rememberLanguage } from '../i18n.ts'
import { onNavigate } from '../portal/navigation.ts'
import { parseRoute, routeHref } from '../portal/routes.ts'
import type { PortalRoute } from '../portal/routes.ts'

/** The route the address names now: a route with no language takes the detected one. */
export const currentRoute = () => parseRoute(location.pathname, location.search, detectedLanguage())

/** The route the address names, followed as it changes once what its page draws is read
 *  (`loadRoute`) — the page on screen stays until then —, and the route's language becomes the
 *  reader's remembered choice, but the root's when the reader lands on it. The first route's is
 *  read before the portal renders (`main.tsx`). */
export function useRoute(initial?: PortalRoute) {
  const [route, setRoute] = useState(() => initial ?? currentRoute())
  // Landing on the root is no choice of language: it is the English home by its address. Going
  // to it from another page is one.
  const landedOnRoot = useRef(routeHref(route) === '/')
  useEffect(() => {
    let latest = 0
    // The reload waiting for the network, for the last page that could not be read: dropped when
    // the reader moves on.
    const reload = () => location.reload()
    const update = (event?: Event) => {
      removeEventListener('online', reload)
      // The root opens the home of a language picked by hand, as it does on a page load; never
      // on the way back, which returns to the page the reader left, as the browser's cache does.
      const home =
        location.pathname === '/' && event?.type !== 'popstate' ? chosenHome() : undefined
      if (home) history.replaceState(history.state, '', home + location.search + location.hash)
      const next = currentRoute()
      const ticket = ++latest
      void loadRoute(next).then((prose) => {
        if (ticket !== latest) return
        // A page whose words could not be fetched — a lesson's prose, the reference's names or
        // entry — is read whole from the server, which wrote it: at once when a deploy took the
        // chunk away, once the network is back when it is the network that failed, the page on
        // screen staying meanwhile.
        if (!prose) {
          if (navigator.onLine) location.reload()
          else addEventListener('online', reload, { once: true })
        }
        // A transition: the page on screen stays until the next one is ready, never a spinner.
        else startTransition(() => setRoute(next))
      })
    }
    const stop = onNavigate(update)
    return () => {
      stop()
      removeEventListener('online', reload)
    }
  }, [])
  useEffect(() => {
    void i18n.changeLanguage(route.locale)
    if (landedOnRoot.current) landedOnRoot.current = false
    else rememberLanguage(route.locale)
    const { hreflang, rtl } = dictionaryOf(route.locale).meta
    document.documentElement.lang = hreflang
    document.documentElement.dir = rtl ? 'rtl' : 'ltr'
  }, [route.locale])
  return route
}
