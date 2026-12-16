import { startTransition, useEffect, useState } from 'react'
import { dictionaryOf } from '../../content/i18n/dictionary.ts'
import { detectedLanguage, i18n, loadLanguage } from '../i18n.ts'
import { onNavigate } from '../portal/navigation.ts'
import { parseRoute } from '../portal/routes.ts'
import type { PortalRoute } from '../portal/routes.ts'

/** The route the address names now: a route with no language takes the detected one. */
export const currentRoute = () => parseRoute(location.pathname, location.search, detectedLanguage())

/** The route the address names, followed as it changes once its language is read — the page on
 *  screen stays until then —, and the route's language becomes the reader's remembered choice.
 *  The first route's language is read before the portal renders (`main.tsx`). */
export function useRoute(initial?: PortalRoute) {
  const [route, setRoute] = useState(() => initial ?? currentRoute())
  useEffect(() => {
    let latest = 0
    const update = () => {
      const next = currentRoute()
      const ticket = ++latest
      void loadLanguage(next.locale).then(() => {
        // A transition: the page on screen stays until the next one is ready, never a spinner.
        if (ticket === latest) startTransition(() => setRoute(next))
      })
    }
    return onNavigate(update)
  }, [])
  useEffect(() => {
    void i18n.changeLanguage(route.locale)
    const { hreflang, rtl } = dictionaryOf(route.locale).meta
    document.documentElement.lang = hreflang
    document.documentElement.dir = rtl ? 'rtl' : 'ltr'
  }, [route.locale])
  return route
}
