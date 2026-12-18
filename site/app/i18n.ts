import i18next from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { useTranslation } from 'react-i18next'
import {
  DEFAULT_LANGUAGE,
  dictionaryOf,
  isLanguage,
  LANGUAGES,
  loadProse,
  loadWords,
} from '../content/i18n/dictionary.ts'
import type { Dictionary } from '../content/i18n/dictionary.ts'
import type { Locale } from '../content/locale.ts'
import { loadReference } from './portal/reference.ts'
import type { PortalRoute } from './portal/routes.ts'

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Dictionary }
  }
}

/**
 * The portal's words, one i18next instance over the dictionaries of `site/i18n/`: English
 * bundled, each other language added once `loadLanguage` has read it; a written entry's prose is
 * read on its own, for its page (`loadProse`). The route
 * (`/<language>/…`) names the language (`parseRoute`, then `useRoute` switches to it); a route
 * that names none takes what this detects: the reader's last choice, then the browser, then
 * English. A language the route names is remembered (`rememberLanguage`), but the English home's
 * when the reader lands on it: the root is English by its address, not by a choice, and offers
 * the detected language instead (`LanguageOffer`); a reader who picked another language by hand
 * is sent from the root to that language's home (`ROOT_LANGUAGE_SCRIPT`).
 */
export const i18n = i18next.createInstance()

/** Where the reader's choice of language is kept. */
const LANGUAGE_KEY = 'trillion3d.language'

/** A browser's language as the portal's: its own dictionary, else its language's (`fr-CA` → `fr`),
 *  so a preferred regional variant outranks a less preferred language given exactly. */
const nearestLanguage = (code: string) => (isLanguage(code) ? code : code.split('-')[0])

void i18n.use(LanguageDetector).init({
  resources: { [DEFAULT_LANGUAGE]: { translation: dictionaryOf(DEFAULT_LANGUAGE) } },
  supportedLngs: LANGUAGES.map(({ code }) => code),
  fallbackLng: DEFAULT_LANGUAGE,
  initAsync: false,
  interpolation: { escapeValue: false },
  detection: {
    order: ['localStorage', 'navigator'],
    convertDetectedLanguage: nearestLanguage,
    lookupLocalStorage: LANGUAGE_KEY,
    // Remembered by `rememberLanguage`, not on every change of language.
    caches: [],
  },
})

/** Where the language the reader picked by hand is kept: from the menu of languages or the
 *  English home's offer (`CHOSEN_LANGUAGE_SCRIPT`), never from a page they landed on. */
const CHOSEN_KEY = 'trillion3d.chosenLanguage'

/** The languages whose home the root sends a reader to: every one but the root's own. */
const SENT_FROM_ROOT = LANGUAGES.map(({ code }) => code).filter((code) => code !== DEFAULT_LANGUAGE)

/** What the English home runs first in its head: a reader who picked another language by hand is
 *  sent to that language's home, so the bare address keeps it, and the English page is hidden
 *  meanwhile, never shown for a moment. A reader who picked none (a search engine, a first visit,
 *  a reader who only followed a link to a page in another language) stays on the English home,
 *  which offers the detected language (`LanguageOffer`). Inline, before any module: the portal's
 *  own way to the root runs `chosenHome` (`useRoute`). */
export const ROOT_LANGUAGE_SCRIPT =
  `<script>try{var l=localStorage.getItem('${CHOSEN_KEY}');` +
  `if(${JSON.stringify(SENT_FROM_ROOT)}.indexOf(l)>=0){` +
  "document.documentElement.style.display='none';" +
  "location.replace('/'+l+'/'+location.search+location.hash)}}catch(e){}</script>"

/** The link that picks a language by hand carries it in this attribute: the menu of languages,
 *  the English home's offer. */
const CHOSEN_LANGUAGE_ATTRIBUTE = 'data-chosen-language'

/** What every page runs in its head: a link that picks a language keeps it as the reader's
 *  choice as it is followed, a new tab's too, before the portal runs or when it never does. */
export const CHOSEN_LANGUAGE_SCRIPT =
  `<script>(function(){function k(e){var a=e.target.closest&&e.target.closest('a[${CHOSEN_LANGUAGE_ATTRIBUTE}]');` +
  `if(a)try{localStorage.setItem('${CHOSEN_KEY}',a.getAttribute('${CHOSEN_LANGUAGE_ATTRIBUTE}'))}catch(x){}}` +
  "addEventListener('click',k,true);addEventListener('auxclick',k,true)})()</script>"

/** The home of the language the reader picked by hand, when the root sends them there: the
 *  portal's own way to the root does what `ROOT_LANGUAGE_SCRIPT` does for a page load. */
export function chosenHome(): string | undefined {
  try {
    const chosen = localStorage.getItem(CHOSEN_KEY)
    return chosen !== null && SENT_FROM_ROOT.includes(chosen) ? `/${chosen}/` : undefined
  } catch {
    return undefined
  }
}

/** Remembers `locale` as the reader's choice, the first the detection reads. A browser that keeps
 *  nothing (a private window, storage refused) keeps nothing. */
export function rememberLanguage(locale: Locale) {
  try {
    localStorage.setItem(LANGUAGE_KEY, locale)
  } catch {
    // Not remembered: the next visit detects again.
  }
}

/** The language detected for a route that names none: one the portal has, else English. */
export const detectedLanguage = (): Locale =>
  isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE

/** Reads the words of `locale` and gives them to i18next, once, and with them the prose of the
 *  written entry `id` when a page shows one: a page in `locale` renders after them. Whether the
 *  prose asked for was read: a page drawn without it would miss its text. */
export async function loadLanguage(locale: Locale, id?: string): Promise<boolean> {
  // A chunk that cannot be fetched leaves the page on English's words, never a dead link; the
  // next visit to the language fetches it again.
  const [dictionary, prose] = await Promise.all([
    loadWords(locale).catch(() => null),
    id === undefined
      ? true
      : loadProse(locale, id).then(
          () => true,
          () => false,
        ),
  ])
  if (dictionary && !i18n.hasResourceBundle(locale, 'translation'))
    i18n.addResourceBundle(locale, 'translation', dictionary)
  return prose
}

/** Reads what the page at `route` is drawn from: its language's words, its prose on a page of the
 *  lessons (`loadLanguage`), its entry on a page of the reference (`loadReference`). Whether all
 *  of it was read. */
export async function loadRoute({ locale, area, id }: PortalRoute): Promise<boolean> {
  const [words, reference] = await Promise.all([
    loadLanguage(locale, area === 'learn' ? id : undefined),
    area === 'api' ? loadReference(locale, id) : true,
  ])
  return words && reference
}

/** The words of `locale`, outside a component: a menu, a search index. */
export const wordsOf = (locale: string) => i18n.getFixedT(locale)

/** The words of `locale` in a component, which renders again when the words change. */
export const useWords = (locale: string) => useTranslation(undefined, { lng: locale, i18n }).t

/** The address of the example `file` in `locale`: the example's kit reads its words in the
 *  language `?lang=` names (`site/examples/kit/words.ts`). */
export const exampleAddress = (file: string, locale: Locale) => `${file}?lang=${locale}`
