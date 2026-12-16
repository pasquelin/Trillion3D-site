import { dictionaryOf } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { entryRest, entrySummary } from '../../content/model.ts'
import { exampleTitle } from '../examples/list.ts'
import { SITE_NAME } from '../layout/DocPage.tsx'
import { LEARN_SECTIONS } from './routes.ts'
import type { ResolvedPage } from './routes.ts'

/** The longest description a search engine shows whole, in characters. */
const DESCRIPTION_LENGTH = 160

/** `{{title}}` in a word of the `seo` section, filled. */
const fill = (word: string, title: string) => word.replace('{{title}}', title)

/** HTML as the plain text it reads: tags gone, entities and spaces folded. */
const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** `text` cut at a word to fit a search result, an ellipsis saying it goes on. */
function clip(text: string) {
  if (text.length <= DESCRIPTION_LENGTH) return text
  const cut = text.slice(0, DESCRIPTION_LENGTH - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > DESCRIPTION_LENGTH / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.—-]+$/, '')}…`
}

/** Whether a page belongs to the lessons rather than to the reference. */
const isLesson = (page: ResolvedPage) =>
  page.kind === 'entry' && LEARN_SECTIONS.includes(page.entry.section)

/** The page's own name, before the words that frame it for a search: an entry's title, an
 *  example's, an area's. */
export function pageName(page: ResolvedPage, locale: Locale): string {
  const words = dictionaryOf(locale)
  if (page.kind === 'entry') return page.entry.title || page.entry.id
  if (page.kind === 'example') return exampleTitle(page.id, locale)
  if (page.kind === 'examples') return words.nav.examples
  if (page.kind === 'api-index') return words.api.title
  if (page.kind === 'sandbox') return words.sandbox.title
  if (page.kind === 'not-found') return words.notFound.title
  return SITE_NAME
}

/** The browser's and a search result's title of `page`: what the page is, and that it is
 *  Trillion3D's, in its language (`seo` in each dictionary). */
export function pageTitle(page: ResolvedPage, locale: Locale): string {
  const seo = dictionaryOf(locale).seo
  const name = pageName(page, locale)
  if (page.kind === 'home') return seo.homeTitle
  if (page.kind === 'entry') return fill(isLesson(page) ? seo.guide : seo.reference, name)
  if (page.kind === 'example') return fill(seo.exampleTitle, name)
  if (page.kind === 'examples') return seo.examplesTitle
  if (page.kind === 'api-index') return seo.apiTitle
  if (page.kind === 'sandbox') return seo.sandboxTitle
  return seo.notFoundTitle
}

/** A search result's description of `page`: an entry's own summary, an example's own words (the
 *  first paragraph of its prompt, `prompt`), or the area's description. */
export function pageDescription(page: ResolvedPage, locale: Locale, prompt?: string): string {
  const seo = dictionaryOf(locale).seo
  const name = pageName(page, locale)
  if (page.kind === 'home') return seo.homeDescription
  if (page.kind === 'entry') {
    // The summary, then what follows it, as far as a result shows; a reference entry of a few
    // words says less than the frame around it.
    const text = plainText(`${entrySummary(page.entry)} ${entryRest(page.entry)}`)
    if (isLesson(page)) return clip(text || name)
    return clip(text.length >= 60 ? text : fill(seo.referenceDescription, name))
  }
  if (page.kind === 'example') {
    const lead = prompt?.split(/\n\s*\n/)[0]
    return clip(lead ? plainText(lead) : fill(seo.example, name))
  }
  if (page.kind === 'examples') return seo.examplesDescription
  if (page.kind === 'api-index') return seo.apiDescription
  if (page.kind === 'sandbox') return seo.sandboxDescription
  return clip(dictionaryOf(locale).notFound.lead)
}
