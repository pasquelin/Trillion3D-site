/**
 * The portal rendered by the build, one address at a time (`scripts/docs/pages.ts`): each page is
 * written whole, its words in its HTML, for a reader before the portal's script runs and for a
 * search engine; the portal then takes it over (`main.tsx`).
 */
import { PassThrough } from 'node:stream'
import { prerenderToNodeStream } from 'react-dom/static'
import { App } from './App.tsx'
import type { PortalEntry } from '../content/model.ts'
import type { PortalRoute } from './portal/routes.ts'

export { loadEntries } from './portal/data.ts'
export { pageDescription, pageName, pageTitle } from './portal/meta.ts'
export { writtenEntries } from './portal/written.ts'
export { LEARN_SECTIONS, resolvePage, routeHref } from './portal/routes.ts'
export { hasPrompt, thumbnailOf, writtenEntries as exampleEntries } from './examples/list.ts'
export { dictionaryOf, LANGUAGES } from '../content/i18n/dictionary.ts'

/** The HTML of the page at `route`, as the portal draws it once every lazy area has loaded;
 *  `entries`, every entry of the route's language, on a page of the reference. */
export async function renderPage(route: PortalRoute, entries?: PortalEntry[]): Promise<string> {
  const { prelude } = await prerenderToNodeStream(<App start={{ route, entries }} />)
  const chunks: Buffer[] = []
  for await (const chunk of prelude.pipe(new PassThrough())) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString('utf8')
}
