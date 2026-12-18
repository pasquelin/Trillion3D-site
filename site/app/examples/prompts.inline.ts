import { readJsonFolder } from '../../content/i18n/jsonFolder.ts'
import type { Prompts } from '../../content/i18n/prompts.ts'
import { lazyPart } from '../../content/lazyPart.ts'
import type { LazyPart } from '../../content/lazyPart.ts'

/** The prompts of `site/content/prompts/`, by language code, each part read on demand
 *  (`site/content/lazyPart.ts`): a language's index, the examples it has a prompt for, then each
 *  prompt on its own. A page of an example fetches its language's index and its own prompt, never
 *  every prompt of the language. */
export const PROMPT_PARTS: Record<
  string,
  LazyPart<Record<string, LazyPart<string>>>
> = Object.fromEntries(
  Object.entries(
    readJsonFolder<Prompts>(new URL('../../content/prompts/', import.meta.url), /^(.+)\.json$/),
  ).map(([code, prompts]) => [
    code,
    lazyPart(Object.fromEntries(Object.entries(prompts).map(([id, text]) => [id, lazyPart(text)]))),
  ]),
)
