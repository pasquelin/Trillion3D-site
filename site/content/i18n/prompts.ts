import { DEFAULT_LANGUAGE, isLanguage } from './dictionary.ts'
import type { Locale } from '../locale.ts'
import { once } from '../once.ts'

/** The prompts of one language by example id: what to ask an AI to recreate the example, after
 *  the words every prompt opens with (`demo.promptHeader`). */
export type Prompts = Record<string, string>

const loaded = new Map<string, Promise<Prompts>>()

/** Reads the prompts of `code` (`site/content/prompts/<code>.json`), once, all of them: for the
 *  build, which describes every page of an example with its prompt (`scripts/docs/pages.ts`). The
 *  portal reads one prompt at a time (`site/app/examples/prompt.ts`). An unknown language reads
 *  English's; a file that cannot be read is asked for again the next time. */
export function loadPrompts(code: Locale): Promise<Prompts> {
  const language = isLanguage(code) ? code : DEFAULT_LANGUAGE
  return once(loaded, language, () =>
    import('../prompts/' + language + '.json', { with: { type: 'json' } }).then(
      (module) => module.default as Prompts,
    ),
  )
}
