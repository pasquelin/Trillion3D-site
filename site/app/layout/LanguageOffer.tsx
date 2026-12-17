import { useEffect, useState } from 'react'
import { LANGUAGES } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { routeHref } from '../portal/routes.ts'
import { Button } from '../ui/Button.tsx'
import { Icon } from '../ui/Icon.tsx'
import { usePortal } from './PortalContext.ts'

/** Where the reader's answer to the offer is kept: once followed or closed, it is not made again. */
const ANSWERED_KEY = 'trillion3d.languageOffer'

const answered = () => {
  try {
    return localStorage.getItem(ANSWERED_KEY) !== null
  } catch {
    return false
  }
}

const answer = (locale: Locale) => {
  try {
    localStorage.setItem(ANSWERED_KEY, locale)
  } catch {
    // Not kept: the offer is made again next visit.
  }
}

/**
 * The offer the English home makes a reader detected to read `locale`: in that language, that the
 * site exists in it, a link to the same page in it, a button that closes the offer. The root is
 * left only for a language the reader picked by hand (`ROOT_LANGUAGE_SCRIPT`), so a search engine
 * reads it in English; the reader decides.
 * Followed or closed, the offer is not made again. It floats over the top of the page, under the header, laid out
 * once the portal runs: nothing the build wrote moves under it.
 */
export function LanguageOffer({ locale }: { locale: Locale }) {
  const { route } = usePortal()
  // Shown once the portal runs, never in the page the build wrote, which reads no browser.
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setOpen(!answered())
  }, [])
  const language = LANGUAGES.find(({ code }) => code === locale)
  if (!open || !language || routeHref(route) !== '/') return null
  const close = () => {
    answer(locale)
    setOpen(false)
  }
  return (
    <aside
      lang={language.hreflang}
      dir={language.rtl ? 'rtl' : 'ltr'}
      aria-label={language.offer}
      className="fixed inset-x-2 top-[4.5rem] z-30 mx-auto flex max-w-xl items-center gap-3 rounded-box border border-base-300 bg-base-200 p-3 text-sm shadow-lg sm:inset-x-4"
    >
      <p className="min-w-0 flex-1">
        {language.offer}{' '}
        <a
          className="link link-primary font-semibold"
          href={routeHref({ ...route, locale })}
          hrefLang={language.hreflang}
          data-chosen-language={locale}
          onClick={() => answer(locale)}
        >
          {language.offerLink}
        </a>
      </p>
      <Button
        size="sm"
        circle
        aria-label={language.offerClose}
        title={language.offerClose}
        onClick={close}
      >
        <Icon name="close" />
      </Button>
    </aside>
  )
}
