import type { Locale } from '../../content/locale.ts'
import { HomeHero } from '../home/HomeHero.tsx'
import {
  HomeBanner,
  HomeEditor,
  HomeExamples,
  HomeInstall,
  HomeLessons,
  HomeReference,
} from '../home/HomeSections.tsx'

/** The home: the engine and one example running live at its top, how to install it, then the ways
 *  in, each with a taste of what it holds — the web editor, the course, a choice of the examples,
 *  the API reference. */
export function Home({ locale }: { locale: Locale }) {
  return (
    <article className="@container mx-auto grid text-pretty [&_:is(h1,h2,h3)]:text-balance w-full max-w-[150rem] min-w-0 grid-cols-1 gap-8 pb-8 md:gap-14">
      <HomeHero locale={locale} />
      <HomeInstall locale={locale} />
      <HomeEditor locale={locale} />
      <HomeBanner locale={locale} />
      <HomeLessons locale={locale} />
      <HomeExamples locale={locale} />
      <HomeReference locale={locale} />
    </article>
  )
}
