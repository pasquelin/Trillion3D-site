import { DEFAULT_LANGUAGE, isLanguage } from './dictionary.ts'
import type { Locale } from '../locale.ts'

/** The prompts of one language by example id: what to ask an AI to recreate the example, after
 *  the words every prompt opens with (`demo.promptHeader`). */
export type Prompts = Record<string, string>

const loaded = new Map<string, Promise<Prompts>>()

/** Reads the prompts of `code` (`site/content/prompts/<code>.json`), once: each language's are a
 *  chunk of their own, fetched when a prompt is first opened in it. An unknown language reads
 *  English's; a chunk that cannot be fetched is asked for again the next time. The path is
 *  concatenated, not a template, as `loadDictionary`'s. */
export function loadPrompts(code: Locale): Promise<Prompts> {
  const language = isLanguage(code) ? code : DEFAULT_LANGUAGE
  let prompts = loaded.get(language)
  if (!prompts) {
    prompts = import('../prompts/' + language + '.json', { with: { type: 'json' } }).then(
      (module) => module.default as Prompts,
    )
    prompts.catch(() => loaded.delete(language))
    loaded.set(language, prompts)
  }
  return prompts
}
