import type { Locale } from '../../content/locale.ts'
import { DemoPage } from '../layout/DemoPage.tsx'
import { routeHref } from '../portal/routes.ts'
import { exampleTitle, hasPrompt, writtenEntries } from './list.ts'

/** One example: its file, live, on the demo page; its source opens in the sandbox; its prompt,
 *  when it has one, has an AI recreate it; its scene downloads as an editor project. */
export function Example({ id, locale }: { id: string; locale: Locale }) {
  const entry = writtenEntries.find((candidate) => candidate.id === id)!
  return (
    <DemoPage
      key={id}
      file={entry.file}
      title={exampleTitle(entry.id, locale)}
      sandboxHref={routeHref({ locale, area: 'sandbox', id })}
      example={id}
      prompted={hasPrompt(entry)}
    />
  )
}
