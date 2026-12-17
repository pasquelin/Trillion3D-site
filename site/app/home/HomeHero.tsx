import { LANGUAGES } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import { CHAPTERS } from '../../content/course/code.ts'
import { exampleTitle } from '../examples/list.ts'
import { useWords } from '../i18n.ts'
import { EDITOR_URL, routeHref } from '../portal/routes.ts'
import { LinkButton } from '../ui/Button.tsx'
import { HeroBackdrop } from './HeroBackdrop.tsx'
import { Picture } from './HomeParts.tsx'
import { exampleCount, HERO_EXAMPLE } from './picks.ts'

/** The hero's share of the screen: beside the text on a wide screen, the column's width under it. */
const HERO_SIZES = '(min-width: 1024px) 40vw, 100vw'

/** The example at the top of the home: its capture, the page's largest picture, and the way to
 *  its own page, where it runs full size with the site's navigation around it — a WebGPU world
 *  started only there, so the home is read at once and no visitor's graphics card works unasked. */
function HeroDemo({ locale, className }: { locale: Locale; className: string }) {
  const t = useWords(locale)
  const title = exampleTitle(HERO_EXAMPLE, locale)
  const page = routeHref({ locale, area: 'examples', id: HERO_EXAMPLE })
  return (
    <figure
      className={`${className} relative min-w-0 aspect-[16/10] w-full overflow-hidden rounded-box bg-(--stage) shadow-2xl ring-1 ring-base-content/15 light:bg-base-300`}
    >
      <Picture
        id={HERO_EXAMPLE}
        alt={t('seo.imageAlt', { title })}
        sizes={HERO_SIZES}
        first
        className="absolute inset-0 h-full"
      />
      <div className="absolute inset-0 grid place-items-center bg-(--caption)/25">
        <LinkButton
          variant="primary"
          href={page}
          className="gap-2 rounded-full whitespace-nowrap shadow-lg min-h-11 @3xl:btn-lg"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
            <path d="M8 5v14l11-7z" />
          </svg>
          {t('home.hero.play')}
        </LinkButton>
      </div>
      <figcaption className="absolute inset-x-0 bottom-0 hidden flex-wrap items-end justify-between gap-x-4 gap-y-1 bg-linear-to-t from-(--caption)/90 via-(--caption)/70 to-transparent px-4 pt-10 pb-3 text-sm text-(--caption-ink) @xl:flex">
        <span>{t('home.hero.playNote')}</span>
        <a className="link font-semibold" href={page}>
          {t('home.hero.open', { title })}
        </a>
      </figcaption>
    </figure>
  )
}

/** One figure of the site: a number, then what it counts. */
function Fact({ value, label }: { value: number; label: string }) {
  return (
    <div className="grid content-start">
      <dt className="order-2 text-sm">{label}</dt>
      <dd className="order-1 text-fluid-figure leading-tight font-extrabold text-primary tabular-nums">
        {value}
      </dd>
    </div>
  )
}

/** The top of the home, on the stage of the theme — dark, or a pale sky in the light one: the engine's own world moving behind it
 *  (`HeroBackdrop`), the engine in one heading and two short sentences, its two ways in — the
 *  editor, the examples —, what the site holds in figures, and the district beside it, a click from
 *  its own page. */
export function HomeHero({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  return (
    <header className="relative isolate overflow-hidden rounded-xl bg-(--hero) text-(--hero-ink) shadow-xl light:shadow-md light:ring-1 light:ring-base-300 @xl:rounded-box">
      <HeroBackdrop />
      {/* The veil that keeps every word readable over the moving world, the city showing through
          it: darkest under the words, lighter towards the demo on a wide screen. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-(--hero)/75 @5xl:bg-transparent @5xl:bg-linear-to-r @5xl:from-(--hero)/80 @5xl:from-25% @5xl:via-(--hero)/60 @5xl:via-50% @5xl:to-(--hero)/40 light:bg-(--hero)/60 light:@5xl:from-(--hero)/65 light:@5xl:via-(--hero)/35 light:@5xl:to-(--hero)/10 rtl:@5xl:bg-linear-to-l"
      />
      {/* On a phone the heading, one sentence, then the demo at once, the buttons and figures
          under it; on a wide screen the words in one column, centred beside the demo. */}
      <div className="hero-layout grid items-center gap-x-10 gap-y-4 p-4 @xl:gap-y-6 @xl:p-8 @6xl:p-12">
        <h1 className="min-w-0 text-fluid-hero leading-[1.1] font-extrabold tracking-tight break-words [grid-area:title]">
          {t('seo.homeHeading')}
        </h1>
        <p className="text-fluid-lead leading-relaxed [grid-area:lead]">{t('home.hero.lead')}</p>
        <HeroDemo locale={locale} className="[grid-area:demo]" />
        <div className="flex flex-wrap gap-3 [grid-area:actions]">
          <LinkButton
            variant="primary"
            href={EDITOR_URL}
            className="grow whitespace-nowrap @xl:grow-0 min-h-11 @3xl:btn-lg"
          >
            {t('home.hero.tryEditor')}
          </LinkButton>
          <LinkButton
            href={routeHref({ locale, area: 'examples', id: '' })}
            className="grow border-current/50 whitespace-nowrap bg-transparent text-(--hero-ink) hover:border-current hover:bg-current/10 light:border-primary light:text-primary @xl:grow-0 min-h-11 @3xl:btn-lg"
          >
            {t('home.hero.seeExamples')}
          </LinkButton>
        </div>
        <dl className="grid grid-cols-3 gap-4 border-t border-current/20 pt-4 [grid-area:facts]">
          <Fact value={exampleCount} label={t('home.facts.examples')} />
          <Fact value={CHAPTERS.length} label={t('home.facts.lessons')} />
          <Fact value={LANGUAGES.length} label={t('home.facts.languages')} />
        </dl>
      </div>
    </header>
  )
}
