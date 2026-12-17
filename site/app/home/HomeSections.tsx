import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Locale } from '../../content/locale.ts'
import { entrySummary } from '../../content/model.ts'
import { TabBar } from '../layout/PageTabs.tsx'
import { useWords } from '../i18n.ts'
import { EDITOR_URL, routeHref } from '../portal/routes.ts'
import { LinkButton } from '../ui/Button.tsx'
import { CodeBlock } from '../ui/CodeBlock.tsx'
import { useCopy } from '../ui/CodeSurface.tsx'
import { Icon } from '../ui/Icon.tsx'
import type { IconName } from '../ui/Icon.tsx'
import { Inline } from '../ui/Prose.tsx'
import { ExampleTile, HOVER_RING, HOVER_ZOOM, MoreLink, Part, Picture } from './HomeParts.tsx'
import { HomeMosaic } from './HomeMosaic.tsx'
import { LiveCube } from './LiveCube.tsx'
import {
  API_ENTRIES,
  EDITOR_PREVIEWS,
  FIRST_SCENE,
  lessonsOf,
  lessonVisibility,
  NPM_COMMAND,
  SCENE_SCRIPT,
} from './picks.ts'

/** The editor's large picture: two thirds of the block from `@xl`, its whole width on a phone. */
const EDITOR_SIZES = '(min-width: 1600px) 45vw, (min-width: 640px) 60vw, 100vw'
/** The editor's small pictures: a quarter or a third of the block, half of it on a phone. */
const TILE_SIZES = '(min-width: 1600px) 22vw, (min-width: 640px) 30vw, 50vw'
/** A lesson's card: about 300 px wide in its column, a small square beside its words on a phone. */
const CARD_SIZES = '(min-width: 640px) 340px, 128px'

/** One point of a part: a round mark (`mark`, its look `markClass`), a few words, then the
 *  sentence. */
function Point({
  mark,
  markClass = '',
  title,
  children,
}: {
  mark: ReactNode
  markClass?: string
  title: string
  children: ReactNode
}) {
  return (
    <li className="flex items-start gap-3 @xl:gap-4">
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-content @xl:h-11 @xl:w-11 ${markClass}`}
      >
        {mark}
      </span>
      <span className="grid gap-0.5">
        <strong className="text-heading leading-snug font-bold @xl:text-lg">{title}</strong>
        <span className="leading-snug">{children}</span>
      </span>
    </li>
  )
}

/** The strengths' marks: a bolt (at once), two people (a person or an AI), play (play, export). */
const STRENGTH_ICONS: IconName[] = ['bolt', 'people', 'play']

/** The web editor: what it makes, its three strengths in one row, then three scenes it opens. */
export function HomeEditor({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  const strengths = ([1, 2, 3] as const).map((n) => ({
    title: t(`home.editor.title${n}`),
    text: t(`home.editor.point${n}`),
  }))
  const [first, ...others] = EDITOR_PREVIEWS
  return (
    <Part id="home-editor" title={t('home.editor.heading')} lead={t('home.editor.lead')}>
      <ul className="grid gap-4 @3xl:grid-cols-3 @3xl:gap-6">
        {strengths.map(({ title, text }, index) => (
          <Point
            key={title}
            mark={<Icon name={STRENGTH_ICONS[index]} className="h-5 w-5 @xl:h-6 @xl:w-6" />}
            title={title}
          >
            {text}
          </Point>
        ))}
      </ul>
      {/* The pictures as one block with no hole: the large one two cells wide and two tall, the
          small ones beside it, two from `@xl`, four in two columns from `@[75rem]`; on a phone the
          large one, then two small ones under it. */}
      <figure className="grid gap-3">
        <div className="grid grid-cols-2 gap-3 @xl:aspect-[48/20] @xl:grid-cols-3 @xl:grid-rows-2 @[75rem]:aspect-[64/20] @[75rem]:grid-cols-4">
          <div className="col-span-2 @xl:row-span-2">
            <ExampleTile
              id={first}
              locale={locale}
              sizes={EDITOR_SIZES}
              captionClass="@3xl:text-base"
            />
          </div>
          {others.map((id, index) => (
            <div key={id} className={index < 2 ? 'min-w-0' : 'hidden min-w-0 @[75rem]:block'}>
              <ExampleTile
                id={id}
                locale={locale}
                sizes={TILE_SIZES}
                captionClass="@3xl:text-base"
              />
            </div>
          ))}
        </div>
        <figcaption className="max-w-3xl">{t('home.editor.examples')}</figcaption>
      </figure>
    </Part>
  )
}

/** The editor's own capture, the banner's background: its two widths, for `srcset`. */
const EDITOR_CAPTURE = {
  src: '/assets/home/editor.webp',
  srcSet: '/assets/home/editor-800.webp 800w, /assets/home/editor.webp 1600w',
  width: 1600,
  height: 1000,
}

/** The way into the web editor, the width of the page: its capture tilted in depth on the end
 *  side, a veil of the hero's colour that keeps the words readable over it, the call, its button, and the
 *  desktop editor to come. */
export function HomeBanner({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  return (
    <section
      aria-labelledby="home-banner"
      className="relative isolate overflow-hidden rounded-box bg-(--hero) text-(--hero-ink) shadow-xl light:shadow-md light:ring-1 light:ring-base-300"
    >
      <div className="grid justify-items-start gap-4 p-5 pb-6 @xl:gap-5 @xl:p-10 @3xl:max-w-[40rem] @3xl:py-14 @6xl:max-w-[46rem] @6xl:p-16">
        <h2
          id="home-banner"
          className="text-fluid-banner leading-tight font-extrabold tracking-tight"
        >
          {t('home.webEditor.title')}
        </h2>
        <p className="text-fluid-lead leading-relaxed">{t('home.banner.text')}</p>
        <LinkButton
          variant="primary"
          href={EDITOR_URL}
          className="min-h-11 rounded-full px-8 whitespace-nowrap @3xl:btn-lg"
        >
          {t('home.webEditor.open')}
        </LinkButton>
        <p className="text-sm">{t('home.desktopEditor.text')}</p>
      </div>
      {/* The capture: under the words on a phone, its top tilted into view and the rest cut by the
          banner's edge; behind them on the end side from `@3xl`, under a veil of the hero's colour. */}
      <div
        aria-hidden="true"
        className="relative -mt-2 h-40 [perspective:1200px] @xl:h-56 @3xl:absolute @3xl:inset-0 @3xl:-z-20 @3xl:mt-0 @3xl:h-auto @3xl:[perspective-origin:30%_50%] rtl:@3xl:[perspective-origin:70%_50%]"
      >
        <img
          className="absolute start-5 top-0 w-[110%] max-w-none rounded-xl shadow-2xl ring-1 ring-base-content/15 [transform:rotateX(18deg)_rotate(-3deg)] @xl:start-10 @3xl:start-auto @3xl:top-8 @3xl:-end-[8%] @3xl:w-[72%] @3xl:[transform:rotateY(-24deg)_rotateX(8deg)_rotate(-3deg)] rtl:[transform:rotateX(18deg)_rotate(3deg)] rtl:@3xl:[transform:rotateY(24deg)_rotateX(8deg)_rotate(3deg)]"
          {...EDITOR_CAPTURE}
          sizes="(min-width: 768px) 60vw, 100vw"
          alt=""
          loading="lazy"
          decoding="async"
        />
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 hidden @3xl:block @3xl:bg-linear-to-r @3xl:from-(--hero) @3xl:from-30% @3xl:via-(--hero)/85 @3xl:via-50% @3xl:to-(--hero)/10 rtl:@3xl:bg-linear-to-l"
      />
    </section>
  )
}

/** The course: its first chapters, as many as fill whole rows, each its result's picture, its title and its idea. */
export function HomeLessons({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  const lessons = lessonsOf(locale)
  return (
    <Part
      id="home-lessons"
      title={t('home.learn.heading')}
      lead={t('home.learn.lead')}
      action={
        <MoreLink href={routeHref({ locale, area: 'learn', id: 'create-a-world' })}>
          {t('home.start')}
        </MoreLink>
      }
    >
      <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:gap-5 @4xl:grid-cols-3 @[75rem]:grid-cols-4 @[94rem]:grid-cols-5 @[112rem]:grid-cols-6">
        {lessons.map((lesson, index) => (
          <li key={lesson.id} className={`min-w-0 ${lessonVisibility(index, lessons.length)}`}>
            <a
              className={`group grid h-full grid-cols-[8rem_minmax(0,1fr)] items-center @xl:grid-cols-1 @xl:content-start @xl:items-stretch overflow-hidden rounded-box border border-base-300 bg-base-200 shadow-sm hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${HOVER_RING}`}
              href={routeHref({ locale, area: 'learn', id: lesson.id })}
            >
              <span className="block h-full overflow-hidden @xl:h-auto">
                <Picture
                  id={lesson.chapter!.example}
                  alt=""
                  sizes={CARD_SIZES}
                  className={`h-full @xl:h-auto ${HOVER_ZOOM}`}
                />
              </span>
              <div className="grid content-start gap-1 p-3 @xl:p-4">
                <h3 className="text-heading font-bold group-hover:text-primary @xl:text-lg">
                  {lesson.title}
                </h3>
                <p className="text-sm leading-snug @xl:text-base">
                  <Inline text={entrySummary(lesson)} />
                </p>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </Part>
  )
}

/** A choice of the live examples in a mosaic of several sizes, each opening its page, and the way
 *  to all of them. */
export function HomeExamples({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  return (
    <Part
      id="home-examples"
      title={t('home.examples.heading')}
      lead={t('examples.lead')}
      action={
        <MoreLink href={routeHref({ locale, area: 'examples', id: '' })}>
          {t('home.examples.all')}
        </MoreLink>
      }
    >
      <HomeMosaic locale={locale} />
    </Part>
  )
}

/** A small button that copies `text` — its icon alone, then a tick and the word for a moment. */
function CopyButton({ text, locale }: { text: string; locale: Locale }) {
  const t = useWords(locale)
  const [, copy] = useCopy(locale)
  // The last click's outcome, shown for two seconds: every click gives its own.
  const [outcome, setOutcome] = useState<'copied' | 'failed' | ''>('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    return () => clearTimeout(timer.current)
  }, [])
  const click = () =>
    copy(text, t('code.copied')).then((copied) => {
      clearTimeout(timer.current)
      setOutcome(copied ? 'copied' : 'failed')
      timer.current = setTimeout(() => setOutcome(''), 2000)
    })
  const copied = outcome === 'copied'
  const shown = copied ? `${t('code.copied')} ✓` : outcome && t('code.copyFailed')
  return (
    <button
      type="button"
      className={`btn btn-sm min-h-9 shrink-0 gap-1.5 whitespace-nowrap ${copied ? 'btn-primary' : 'btn-ghost border border-current/25'}`}
      aria-label={shown ? undefined : t('code.copy')}
      onClick={click}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {copied ? (
          <path d="m5 12 5 5 9-10" />
        ) : (
          <>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V6a2 2 0 0 1 2-2h9" />
          </>
        )}
      </svg>
      <span aria-live="polite">{shown}</span>
    </button>
  )
}

/** The two ways in, as tabs: npm with the script, or one page with the engine from its CDN. */
const WAYS = [
  { id: 'npm', label: 'npm' },
  { id: 'cdn', label: 'CDN' },
] as const
type Way = (typeof WAYS)[number]['id']

/** How to start, right under the hero: three steps, then the two ways in as tabs — npm and the
 *  script, or one page with the engine from its CDN —, each to copy in one click, and beside them
 *  on a wide screen the scene they build, running. */
export function HomeInstall({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  const [way, setWay] = useState<Way>('npm')
  return (
    <Part id="home-install" title={t('home.install.heading')} lead={t('home.install.lead')}>
      <ol className="grid gap-4 @3xl:grid-cols-3 @3xl:gap-6">
        {([1, 2, 3] as const).map((n) => (
          <Point
            key={n}
            mark={n}
            markClass="text-lg font-extrabold @xl:text-xl"
            title={t(`home.install.step${n}Title`)}
          >
            {t(`home.install.step${n}`)}
          </Point>
        ))}
      </ol>
      <div className="grid grid-cols-1 gap-4 @5xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @5xl:gap-6">
        <div className="grid min-w-0 grid-cols-1 content-start gap-3 rounded-box border border-base-300 bg-base-200 p-4 shadow-sm @xl:p-5">
          <TabBar
            tabs={WAYS}
            shown={way}
            onChoose={setWay}
            label={t('home.install.heading')}
            prefix="home-way"
          />
          <div
            role="tabpanel"
            id="home-way-npm-panel"
            aria-labelledby="home-way-npm"
            hidden={way !== 'npm'}
            className="grid min-w-0 gap-3"
          >
            <div className="flex items-center justify-between gap-3 rounded-field bg-(--sheet) py-2 ps-4 pe-2 text-(--hero-ink) light:ring-1 light:ring-base-300">
              <code
                dir="ltr"
                className="min-w-0 font-mono text-lg break-all text-primary @xl:text-xl"
              >
                <span aria-hidden="true" className="select-none">
                  ${' '}
                </span>
                {NPM_COMMAND}
              </code>
              <CopyButton text={NPM_COMMAND} locale={locale} />
            </div>
            <CodeBlock
              code={SCENE_SCRIPT}
              locale={locale}
              label={t('home.install.npmNote')}
              language="typescript"
              copyable={false}
              actions={<CopyButton text={SCENE_SCRIPT} locale={locale} />}
            />
          </div>
          <div
            role="tabpanel"
            id="home-way-cdn-panel"
            aria-labelledby="home-way-cdn"
            hidden={way !== 'cdn'}
            className="min-w-0"
          >
            <CodeBlock
              code={FIRST_SCENE}
              locale={locale}
              label={t('home.install.cdnNote')}
              language="html"
              copyable={false}
              actions={<CopyButton text={FIRST_SCENE} locale={locale} />}
            />
          </div>
        </div>
        <LiveCube label={t('home.install.step3')} className="hidden @5xl:block" />
      </div>
    </Part>
  )
}

/** The API reference: its entry points, each a card with its sentence — four in two columns,
 *  eight in two rows of four on the widest screens —, and the way to all of it. */
export function HomeReference({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  return (
    <Part
      id="home-reference"
      title={t('seo.apiHeading')}
      lead={t('home.api.lead')}
      action={
        <MoreLink href={routeHref({ locale, area: 'api', id: '' })}>{t('home.api.open')}</MoreLink>
      }
    >
      <ul className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:gap-5 @[94rem]:grid-cols-4">
        {API_ENTRIES.map(({ name, key }, index) => (
          <li key={name} className={index < 4 ? 'min-w-0' : 'hidden min-w-0 @[94rem]:block'}>
            <a
              className={`group grid h-full content-start gap-1 rounded-box border border-base-300 bg-base-200 shadow-sm p-4 hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary @xl:p-5 ${HOVER_RING}`}
              href={routeHref({ locale, area: 'api', id: name })}
            >
              <code
                dir="ltr"
                className="text-heading font-mono text-lg font-bold group-hover:text-primary"
              >
                {name}
              </code>
              <span className="leading-snug">{t(`home.install.${key}`)}</span>
            </a>
          </li>
        ))}
      </ul>
    </Part>
  )
}
