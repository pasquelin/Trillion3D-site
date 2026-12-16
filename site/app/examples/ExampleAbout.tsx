import { Suspense, use } from 'react'
import { lessonsLinking } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { useWords } from '../i18n.ts'
import { DocPage } from '../layout/DocPage.tsx'
import { usePortal } from '../layout/PortalContext.ts'
import { readOncePerPage } from '../portal/navigation.ts'
import { entryArea, routeHref } from '../portal/routes.ts'
import { Collapse } from '../ui/Collapse.tsx'
import { Inline } from '../ui/Prose.tsx'
import { Section, TextLink } from '../ui/Text.tsx'
import { API_NAMES, EXAMPLE_APIS } from './apis.inline.ts'
import { pageSource, themeTitle } from './list.ts'
import { loadPrompt } from './prompt.ts'

/** The paragraphs of a prompt: blank lines part them. */
const paragraphsOf = (text: string) => text.split(/\n\s*\n/).filter((part) => part.trim())

/** One paragraph of a prompt: its lines that open with `- ` as a list, the others as text. */
function PromptBlock({ text }: { text: string }) {
  const blocks: { list: boolean; lines: string[] }[] = []
  for (const line of text.split('\n')) {
    const list = line.startsWith('- ')
    const last = blocks.at(-1)
    if (last && last.list === list) last.lines.push(list ? line.slice(2) : line)
    else blocks.push({ list, lines: [list ? line.slice(2) : line] })
  }
  return blocks.map(({ list, lines }, index) =>
    list ? (
      <ul key={index}>
        {lines.map((line, item) => (
          <li key={item}>
            <Inline text={line} />
          </li>
        ))}
      </ul>
    ) : (
      <p key={index}>
        <Inline text={lines.join(' ')} />
      </p>
    ),
  )
}

/** The example's prompt in `locale`, its own chunk alone (`loadPrompt`): the build waits for it,
 *  and the browser keeps the page the build wrote until it is read, then takes it over as it
 *  stands. Undefined for an example that has none (the charts section's). */
const usePrompt = (id: string, locale: Locale) => use(loadPrompt(locale, id))

/** The prompt's first paragraph: what the example shows. */
function PromptLead({ id, locale }: { id: string; locale: Locale }) {
  const [lead] = paragraphsOf(usePrompt(id, locale) ?? '')
  return lead ? <PromptBlock text={lead} /> : null
}

/** The rest of the prompt: how the scene is made, and what to look at in it. */
function PromptDetails({ id, locale }: { id: string; locale: Locale }) {
  const t = useWords(locale)
  const rest = paragraphsOf(usePrompt(id, locale) ?? '').slice(1)
  if (!rest.length) return null
  return (
    <Section title={t('examplePage.details')}>
      <div className="trillion3d-prose">
        {rest.map((text, index) => (
          <PromptBlock key={index} text={text} />
        ))}
      </div>
    </Section>
  )
}

/** The reference's pages for the entries the example's code calls (`apis.inline.ts`). */
function ApiUsed({ id, locale }: { id: string; locale: Locale }) {
  const t = useWords(locale)
  const used = EXAMPLE_APIS[id]
  if (!used) return null
  return (
    <Section title={t('examplePage.api')}>
      <ul className="flex flex-wrap gap-x-4 gap-y-2" dir="ltr">
        {used.map((place) => {
          const name = API_NAMES[place]
          return (
            <li key={name}>
              <TextLink href={routeHref({ locale, area: 'api', id: name })}>
                <code>{name}</code>
              </TextLink>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

/** The lessons that show or explain the example: a chapter of the course built on it, then the
 *  guides that link to it. */
function Lessons({ id, locale }: { id: string; locale: Locale }) {
  const t = useWords(locale)
  const { entries } = usePortal()
  // The guides that link it, known with the language's words: their prose is read for their own
  // page alone.
  const linking = new Set(lessonsLinking(locale, id))
  const lessons = entries.filter(
    (entry) =>
      entryArea(entry) === 'learn' && (entry.chapter?.example === id || linking.has(entry.id)),
  )
  if (!lessons.length) return null
  return (
    <Section title={t('examplePage.lessons')}>
      <ul className="grid gap-2">
        {lessons.map((entry) => (
          <li key={entry.id}>
            <TextLink href={routeHref({ locale, area: 'learn', id: entry.id })}>
              {entry.title || entry.id}
            </TextLink>
          </li>
        ))}
      </ul>
    </Section>
  )
}

const sources = new Map<string, Promise<string | undefined>>()

/** The source of an example's page (`file`, under `site/`), as its author wrote it: each page is
 *  a chunk of its own, read once, by the page that shows it alone. The path is concatenated, not a
 *  template, so that the bundler makes one chunk per page of `site/examples/`. */
const sourceOf = (file: string) =>
  readOncePerPage(sources, file, () =>
    import('../../examples/' + file.slice('examples/'.length, -'.html'.length) + '.html').then(
      (module: { default: string }) => module.default,
    ),
  )

function SourceCode({ file, label }: { file: string; label: string }) {
  const code = use(sourceOf(file))
  if (code === undefined) return null
  return (
    <pre
      className="max-h-[70dvh] overflow-auto rounded-box bg-base-100 p-4 text-sm leading-relaxed"
      dir="ltr"
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      <code>{code}</code>
    </pre>
  )
}

/**
 * What an example's page says under its scene, written whole by the build for a reader and a
 * search engine: its title, its prompt — what it shows, then how it is made —, the reference's
 * pages its code calls, the lessons that teach it, and its source, folded.
 */
export function ExampleAbout({
  entry,
  title,
  locale,
}: {
  entry: { id: string; theme: string; file: string; source?: string }
  title: string
  locale: Locale
}) {
  const t = useWords(locale)
  const { id } = entry
  return (
    <DocPage
      eyebrow={themeTitle(entry.theme, locale)}
      title={title}
      lead={
        <Suspense>
          <PromptLead id={id} locale={locale} />
        </Suspense>
      }
    >
      <Suspense>
        <PromptDetails id={id} locale={locale} />
      </Suspense>
      <ApiUsed id={id} locale={locale} />
      <Lessons id={id} locale={locale} />
      <Collapse title={t('examplePage.source')}>
        <Suspense>
          <SourceCode file={pageSource(entry)} label={t('examplePage.source')} />
        </Suspense>
      </Collapse>
    </DocPage>
  )
}
