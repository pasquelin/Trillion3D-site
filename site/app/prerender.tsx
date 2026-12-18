/**
 * The portal rendered by the build, one address at a time (`scripts/docs/pages.ts`): each page is
 * written whole, its words in its HTML, for a reader before the portal's script runs and for a
 * search engine; the portal then takes it over (`main.tsx`).
 */
import { PassThrough } from 'node:stream'
import { prerenderToNodeStream } from 'react-dom/static'
import { App } from './App.tsx'
import { loadRoute } from './i18n.ts'
import type { PortalEntry } from '../content/model.ts'
import type { PortalRoute } from './portal/routes.ts'

export { loadEntries } from './portal/reference.ts'
export { pageDescription, pageName, pageTitle } from './portal/meta.ts'
export { entryArea, resolvePage, routeHref } from './portal/routes.ts'
export { examplePlaceholder, shareThumbnailOf, writtenExampleIds } from './examples/list.ts'
export { THEME_SCRIPT } from './hooks/useTheme.ts'
export { CHOSEN_LANGUAGE_SCRIPT, ROOT_LANGUAGE_SCRIPT } from './i18n.ts'
export { RENDER_SIZE } from './ui/Mosaic.tsx'
export { dictionaryOf, LANGUAGES } from '../content/i18n/dictionary.ts'
export { loadPrompts } from '../content/i18n/prompts.ts'

/** The HTML of the page at `route`, as the portal draws it once every lazy area has loaded;
 *  `entries`, every entry of the route's language, on a page of the reference. */
export async function renderPage(route: PortalRoute, entries?: PortalEntry[]): Promise<string> {
  // What the browser reads before it takes the page over (`main.tsx`): a lesson's prose, the
  // reference's names and entry.
  if (!(await loadRoute(route)))
    throw new Error(`${route.locale}/${route.area}/${route.id}: its words were not read`)
  const { prelude } = await prerenderToNodeStream(<App start={{ route, entries }} />, {
    // Every boundary inline, never held back behind a fallback for a script to reveal: a robot that
    // runs no script reads the whole page.
    progressiveChunkSize: Infinity,
  })
  const chunks: Buffer[] = []
  for await (const chunk of prelude.pipe(new PassThrough())) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}
