import { Suspense, use } from 'react'
import type { ReactNode } from 'react'
import { lessonsLinking } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { useWords } from '../i18n.ts'
import { usePageTabs } from '../layout/PageTabs.tsx'
import { usePortal } from '../layout/PortalContext.ts'
import { readOncePerPage } from '../portal/navigation.ts'
import { entryArea, routeHref } from '../portal/routes.ts'
import { Inline } from '../ui/Prose.tsx'
import { ExampleInfo } from './ExampleInfo.tsx'
import { Section, TextLink } from '../ui/Text.tsx'
import { API_NAMES, EXAMPLE_APIS } from './apis.inline.ts'
import { hasPrompt, pageSource, themeTitle } from './list.ts'
import { loadChartWords, loadPrompt } from './prompt.ts'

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

/** A chart's words in `locale` (`loadChartWords`), read as a prompt is. */
const useChartWords = (id: string, locale: Locale) => use(loadChartWords(locale, id))

/** What a chart shows: its page's lead, as a prompt's first paragraph is an example's. */
function ChartLead({ id, locale }: { id: string; locale: Locale }) {
  const words = useChartWords(id, locale)
  return words ? <p>{words.shows}</p> : null
}

/** What a chart's right image looks like: what to check in it. */
function ChartDetails({ id, locale }: { id: string; locale: Locale }) {
  const words = useChartWords(id, locale)
  if (!words) return null
  return (
    <Section title={words.rightLabel}>
      <div className="trillion3d-prose">
        <p>{words.right}</p>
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

/** The source, shown open in its tab: a reader may still fold it. */
function SourcePanel({ file, label }: { file: string; label: string }) {
  return (
    <details open className="collapse collapse-arrow min-w-0 border border-base-300 bg-base-200">
      <summary className="collapse-title font-semibold">{label}</summary>
      <div className="collapse-content min-w-0">
        <Suspense>
          <SourceCode file={file} label={label} />
        </Suspense>
      </div>
    </details>
  )
}

/**
 * An example's page, written whole by the build for a reader and a search engine: its title on a
 * row with its tabs — the demo, how it is made, its code —, the first paragraph of its prompt under
 * the title, then the tab shown. The demo's tab fits the screen under the title row; the others
 * hold the rest of the prompt, the reference's pages its code calls, the lessons that teach it,
 * and its source. Every tab is in the page; the ones not shown are hidden.
 */
export function ExampleView({
  entry,
  title,
  locale,
  demo,
}: {
  entry: { id: string; theme: string; file: string; source?: string }
  title: string
  locale: Locale
  demo: ReactNode
}) {
  const t = useWords(locale)
  const { id } = entry
  // An example says what it shows and how it is made in its prompt; a chart, which has none, in
  // its own words.
  const prompted = hasPrompt(entry)
  const Lead = prompted ? PromptLead : ChartLead
  const Details = prompted ? PromptDetails : ChartDetails
  const tabs = usePageTabs(
    [
      { id: 'demo', label: t('examplePage.tabDemo'), panel: demo },
      {
        id: 'how',
        label: t('examplePage.tabHow'),
        panel: (
          <div className="grid min-w-0 gap-8 pb-8">
            <Suspense>
              <Details id={id} locale={locale} />
            </Suspense>
            <ApiUsed id={id} locale={locale} />
            <Lessons id={id} locale={locale} />
          </div>
        ),
      },
      {
        id: 'code',
        label: t('examplePage.tabCode'),
        panel: <SourcePanel file={pageSource(entry)} label={t('examplePage.source')} />,
      },
    ],
    t('examplePage.tabs'),
    'example-tab',
  )
  return (
    <div className="grid min-h-[calc(100dvh-6rem)] grid-cols-1 grid-rows-[auto_minmax(20rem,1fr)] gap-4 sm:min-h-[calc(100dvh-7rem)]">
      {/* The trail, then the title with the tabs on its line — under it when the two do not fit
          — then the lead across the whole width. */}
      <header className="grid min-w-0 gap-2">
        <p className="text-sm font-semibold text-base-content/80">
          <a className="link link-hover" href={routeHref({ locale, area: 'examples', id: '' })}>
            {t('nav.examples')}
          </a>
          <span aria-hidden="true" className="mx-2">
            ›
          </span>
          {themeTitle(entry.theme, locale)}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <div className="flex min-w-0 flex-[1_1_20rem] items-center gap-3">
            <h1
              className={`min-w-0 text-heading font-bold text-balance break-words ${title.length > 44 ? 'text-xl md:text-2xl 2xl:text-3xl' : 'text-2xl md:text-3xl'}`}
            >
              {title}
            </h1>
            <ExampleInfo title={title} label={t('examplePage.whatToDo')} />
          </div>
          {tabs.bar}
        </div>
        <div className="leading-relaxed text-pretty text-base-content/80 [&_p]:m-0">
          <Suspense>
            <Lead id={id} locale={locale} />
          </Suspense>
        </div>
      </header>
      {tabs.panels}
    </div>
  )
}
