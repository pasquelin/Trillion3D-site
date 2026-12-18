import { dictionaryOf } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { entryRest, entrySummary } from '../../content/model.ts'
import { exampleTitle } from '../examples/list.ts'
import { SITE_NAME } from '../layout/DocPage.tsx'
import { entryArea } from './routes.ts'
import type { ResolvedPage } from './routes.ts'
import {
  descriptionBounds,
  lengthOf,
  PRIVATE_MEMBER,
  SOURCE_PATH,
  TITLE_LENGTH,
} from './searchLimits.ts'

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

/** A sentence end that needs no space after it: the full-width stops of Chinese and Japanese. */
const WIDE_ENDS = '。！？'
/** A sentence end when a space or the end of the text follows it. */
const ENDS = '.!?।؟'
/** What may close a sentence after its stop: a bracket, a quote. */
const CLOSERS = `)]}"'»”’」』）`
/** A word before a full stop that does not end the sentence: `e.g.`, `z.B.`, `etc.`. */
const ABBREVIATION =
  /(?:^|[\s(])(?:(?:\p{L}\.)+\p{L}?|etc|vs|cf|ca|approx|bzw|usw|ggf|vgl|inkl|resp|vb|örn|т|д|др|см)\.$/iu

/** `text` as its sentences, each with its stop and what closes it; the last one may have none. */
function sentencesOf(text: string): string[] {
  const sentences: string[] = []
  let start = 0
  for (let at = 0; at < text.length; at++) {
    const char = text[at]
    const wide = WIDE_ENDS.includes(char)
    if (!wide && !ENDS.includes(char)) continue
    let end = at + 1
    while (end < text.length && (CLOSERS.includes(text[end]) || ENDS.includes(text[end]))) end++
    if (!wide && end < text.length && !/\s/.test(text[end])) continue
    if (char === '.' && ABBREVIATION.test(text.slice(start, at + 1))) continue
    sentences.push(text.slice(start, end).trim())
    start = end
    at = end - 1
  }
  const rest = text.slice(start).trim()
  if (rest) sentences.push(rest)
  return sentences
}

/** Each bracket and quote that opens, with what closes it. */
const PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '«': '»',
  '“': '”',
  '「': '」',
  '『': '』',
  '（': '）',
}
const CLOSING = new Set(Object.values(PAIRS))

/** Whether every bracket and quote opened in `text` is closed in it. */
function balanced(text: string) {
  const open: string[] = []
  for (const char of text) {
    if (PAIRS[char]) open.push(PAIRS[char])
    else if (CLOSING.has(char) && open.at(-1) === char) open.pop()
  }
  return open.length === 0 && (text.match(/"/g)?.length ?? 0) % 2 === 0
}

/** `characters` as a class of a regular expression, each one literal. */
const classOf = (characters: string) => `[${characters.replace(/[\\\]^-]/g, '\\$&')}]`
/** A text that ends with a stop and what closes it. */
const STOPPED = new RegExp(`${classOf(ENDS + WIDE_ENDS)}${classOf(CLOSERS)}*$`, 'u')

/** The languages whose sentences end in a full-width stop and join without a space. */
const FULL_WIDTH_STOPS = new Set(['ja', 'zh'])

/** The stop a sentence of `locale` ends with. */
const stopOf = (locale: Locale) =>
  FULL_WIDTH_STOPS.has(locale) ? '。' : locale === 'hi' ? '।' : '.'

/** `text` ending with a stop: its own, or `locale`'s. */
function stopped(text: string, locale: Locale) {
  const bare = text.replace(/[\s,;:،、，；：—–-]+$/u, '')
  return STOPPED.test(bare) ? bare : bare + stopOf(locale)
}

/** Where a sentence may stop early and still read as one, strongest first: before its colon or
 *  semicolon, which close a statement; then, for a language whose verb does not wait for the end
 *  of the clause, before a dash or a bracket that opens an aside, then before a comma. */
const CLAUSE_BREAK = /\s*(?:[:;]\s|[：；])/gu
const ASIDE_BREAK = /\s(?:[—–]\s|\()|（/gu
const COMMA_BREAK = /\s*[,،，]\s?/gu
/** The languages whose verb ends the clause: cut before an aside or a comma, a clause there has
 *  no verb. */
const VERB_LAST = new Set(['ja', 'ko', 'tr', 'hi'])

/** The longest head of `sentence`, cut at a break, that is a whole statement within `max` once a
 *  stop ends it; undefined when no break is far enough in. */
function headOf(sentence: string, locale: Locale, max: number): string | undefined {
  const breaks = VERB_LAST.has(locale) ? [CLAUSE_BREAK] : [CLAUSE_BREAK, ASIDE_BREAK, COMMA_BREAK]
  for (const pattern of breaks) {
    const heads = [...sentence.matchAll(pattern)]
      .map(({ index }) => sentence.slice(0, index))
      .filter((head) => lengthOf(head) < max && lengthOf(head) >= max / 2 && balanced(head))
    if (heads.length > 0) return stopped(heads.at(-1)!, locale)
  }
  return undefined
}

/** What joins two sentences of `locale`: nothing in Chinese and Japanese, a space elsewhere. */
const joinIn = (locale: Locale, parts: string[]) =>
  parts.filter(Boolean).join(FULL_WIDTH_STOPS.has(locale) ? '' : ' ')

/** An aside in brackets, none inside it. */
const ASIDE = /\s*[(（][^()（）]*[)）]/gu

/** Whether `text` names a source file or a private member (`SOURCE_PATH`, `PRIVATE_MEMBER`). */
const namesInternals = (text: string) => SOURCE_PATH.test(text) || PRIVATE_MEMBER.test(text)

/** `text` without what speaks to the engine's authors: an aside naming a source file or a
 *  private member goes, then any sentence still naming one. */
function withoutInternals(text: string, locale: Locale): string {
  if (!namesInternals(text)) return text
  const asides = text.replace(ASIDE, (aside) => (namesInternals(aside) ? '' : aside))
  return joinIn(
    locale,
    sentencesOf(asides).filter((sentence) => !namesInternals(sentence)),
  )
}

/** The ways `text` may open a description within `max` characters, longest first: its first
 *  sentences, as many as fit, then fewer; when even the first is longer, its longest head that
 *  reads as one. Never a word cut, never an ellipsis: what is left out is left out at a stop. */
function leadsOf(text: string, locale: Locale, max: number): string[] {
  const sentences = sentencesOf(text)
  const kept: string[] = []
  for (const sentence of sentences) {
    const next = stopped(sentence, locale)
    if (lengthOf(joinIn(locale, [...kept, next])) > max) break
    kept.push(next)
  }
  if (kept.length === 0) return [headOf(sentences[0] ?? '', locale, max) ?? '']
  return kept.map((_, count) => joinIn(locale, kept.slice(0, kept.length - count)))
}

/** The ways to add to a description too short, in order: the area's sentence, the engine's, the
 *  page named in its area, then two and three of them. */
const FRAME_ORDER = [[1], [2], [0], [1, 2], [0, 2], [0, 1], [0, 1, 2]]

/**
 * A search result's description: the whole sentences of `text` that fit, then, when they say too
 * little, the sentences of `frames` — the page named in its area, the area's, the engine's — that
 * bring it within `locale`'s bounds (`descriptionBounds`), one sentence of `text` given up when
 * no frame fits after them all. Whole sentences only: a description never stops in a word, nor
 * ends in an ellipsis.
 *
 * @public Read by its test alone, which compiles this file by its path.
 */
export function fitDescription(text: string, frames: readonly string[], locale: Locale): string {
  const { min, cut, max } = descriptionBounds(locale)
  const leads = leadsOf(text, locale, cut)
  if (lengthOf(leads[0]) >= min) return leads[0]
  const framed = (lead: string) =>
    FRAME_ORDER.filter((order) => order.every((index) => frames[index]))
      // With no words of its own, the page is named, or it would read as every other such page.
      .filter((order) => lead || order.includes(0))
      .map((order) => joinIn(locale, [lead, ...order.map((index) => frames[index])]))
      .filter((candidate) => lengthOf(candidate) <= max)
  for (const lead of leads) {
    const fitting = framed(lead).find((candidate) => lengthOf(candidate) >= min)
    if (fitting) return fitting
  }
  return framed(leads[0]).reduce(
    (best, candidate) => (lengthOf(candidate) > lengthOf(best) ? candidate : best),
    leads[0],
  )
}

/** `title` within `TITLE_LENGTH`: whole words, never an ellipsis. */
function cutTitle(title: string) {
  if (lengthOf(title) <= TITLE_LENGTH) return title
  const head = [...title].slice(0, TITLE_LENGTH + 1).join('')
  const space = head.lastIndexOf(' ')
  return (space > 0 ? head.slice(0, space) : [...title].slice(0, TITLE_LENGTH).join('')).replace(
    /[\s,;:،、，；：—–·-]+$/u,
    '',
  )
}

/** The first of `forms` that fits a search result's title, the last one cut at a word when none
 *  does.
 *
 *  @public Read by its test alone, which compiles this file by its path. */
export function fitTitle(forms: readonly string[]): string {
  return forms.find((form) => lengthOf(form) <= TITLE_LENGTH) ?? cutTitle(forms.at(-1)!)
}

/** Whether a page belongs to the lessons rather than to the reference. */
const isLesson = (page: ResolvedPage) => page.kind === 'entry' && entryArea(page.entry) === 'learn'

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
 *  Trillion3D's, in its language (`seo` in each dictionary) — the first form that fits
 *  `TITLE_LENGTH`: framed for a search, then with the site's name alone, then its name alone. */
export function pageTitle(page: ResolvedPage, locale: Locale): string {
  const seo = dictionaryOf(locale).seo
  const name = pageName(page, locale)
  const framed = (() => {
    if (page.kind === 'home') return seo.homeTitle
    if (page.kind === 'entry') return fill(isLesson(page) ? seo.guide : seo.reference, name)
    if (page.kind === 'example') return fill(seo.exampleTitle, name)
    if (page.kind === 'examples') return seo.examplesTitle
    if (page.kind === 'api-index') return seo.apiTitle
    if (page.kind === 'sandbox') return seo.sandboxTitle
    return seo.notFoundTitle
  })()
  return fitTitle(page.kind === 'home' ? [framed, name] : [framed, `${name} · ${SITE_NAME}`, name])
}

/** The descriptions already given in each language, by the entry that gave each first: an entry
 *  whose words open the same as another's — a factory and the class it makes, a type and its
 *  alias — is told apart by its own name in front. */
const givenDescriptions = new Map<Locale, Map<string, string>>()

/** `description` of the entry `id`, its `name` in front when an earlier entry of `locale` already
 *  has it. */
function ownDescription(description: string, id: string, name: string, locale: Locale) {
  const given = givenDescriptions.get(locale) ?? new Map<string, string>()
  givenDescriptions.set(locale, given)
  const owner = given.get(description) ?? id
  given.set(description, owner)
  return owner === id ? description : `${name}: ${description}`
}

/** A search result's description of `page`: an entry's own summary, an example's own words (the
 *  first paragraph of its prompt, `prompt`), or the area's description — whole sentences, within
 *  the bounds of its language (`fitDescription`). */
export function pageDescription(page: ResolvedPage, locale: Locale, prompt?: string): string {
  const seo = dictionaryOf(locale).seo
  const name = pageName(page, locale)
  if (page.kind === 'entry') {
    const text = withoutInternals(
      plainText(`${entrySummary(page.entry)} ${entryRest(page.entry)}`),
      locale,
    )
    const lesson = isLesson(page)
    const frames = lesson
      ? [fill(seo.guideDescription, name), seo.guideFrame, seo.engineSentence]
      : [fill(seo.referenceDescription, name), seo.referenceFrame, seo.engineSentence]
    const description = fitDescription(text, frames, locale)
    if (lesson) return description
    const own = ownDescription(description, page.entry.id, name, locale)
    return own === description ? own : fitDescription(own, frames, locale)
  }
  if (page.kind === 'example') {
    const lead = prompt?.split(/\n\s*\n/)[0]
    return fitDescription(
      lead ? plainText(lead) : '',
      [fill(seo.example, name), seo.exampleFrame, seo.engineSentence],
      locale,
    )
  }
  const area = (() => {
    if (page.kind === 'home') return seo.homeDescription
    if (page.kind === 'examples') return seo.examplesDescription
    if (page.kind === 'api-index') return seo.apiDescription
    if (page.kind === 'sandbox') return seo.sandboxDescription
    return dictionaryOf(locale).notFound.lead
  })()
  return fitDescription(area, [seo.engineSentence], locale)
}
