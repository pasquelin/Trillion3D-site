import { DEFAULT_LANGUAGE, isLanguage, wordFor } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { readOncePerPage } from '../portal/navigation.ts'
import { CHART_WORDS } from './charts.inline.ts'
import type { ChartWords } from './charts.inline.ts'
import { PROMPT_PARTS } from './prompts.inline.ts'

const loaded = new Map<string, Promise<string | undefined>>()

/** The prompt of the example `id` in `code` (`site/content/prompts/<code>.json`), once
 *  (`readOncePerPage`): the language's index of prompts, then that prompt alone, each a chunk of
 *  its own (`prompts.inline.ts`). Undefined when the language has none for `id`, or when it cannot
 *  be fetched; an unknown language reads English's. */
export function loadPrompt(code: Locale, id: string): Promise<string | undefined> {
  const language = isLanguage(code) ? code : DEFAULT_LANGUAGE
  const index = wordFor(PROMPT_PARTS, language) ?? PROMPT_PARTS[DEFAULT_LANGUAGE]
  return readOncePerPage(loaded, `${language}/${id}`, () =>
    index()
      .then(({ default: index }) => wordFor(index, id)?.())
      .then((part) => part?.default),
  )
}

const charts = new Map<string, Promise<ChartWords | undefined>>()

/** The words of the chart `id` in `code` — what it shows, what its right image looks like —,
 *  once, as `loadPrompt` reads a prompt: the language's index, then the chart's own words. */
export function loadChartWords(code: Locale, id: string): Promise<ChartWords | undefined> {
  const language = isLanguage(code) ? code : DEFAULT_LANGUAGE
  const index = wordFor(CHART_WORDS, language) ?? CHART_WORDS[DEFAULT_LANGUAGE]
  return readOncePerPage(charts, `${language}/${id}`, () =>
    index()
      .then(({ default: index }) => wordFor(index, id)?.())
      .then((part) => part?.default),
  )
}
