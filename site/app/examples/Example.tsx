import type { Locale } from '../../content/locale.ts'
import { DemoPage } from '../layout/DemoPage.tsx'
import { routeHref } from '../portal/routes.ts'
import { ExampleView } from './ExampleAbout.tsx'
import { exampleTitle, hasPrompt, writtenEntries } from './list.ts'

/** One example: its title over its tabs (`ExampleView`) — its file, live, on the demo page, whose
 *  source opens in the sandbox, whose prompt, when it has one, has an AI recreate it, whose scene
 *  downloads as an editor project; how it is made; its code. */
export function Example({ id, locale }: { id: string; locale: Locale }) {
  const entry = writtenEntries.find((candidate) => candidate.id === id)!
  const title = exampleTitle(entry.id, locale)
  return (
    <ExampleView
      key={id}
      entry={entry}
      title={title}
      locale={locale}
      demo={
        <DemoPage
          file={entry.file}
          title={title}
          sandboxHref={routeHref({ locale, area: 'sandbox', id })}
          example={id}
          prompted={hasPrompt(entry)}
          titled
        />
      }
    />
  )
}
