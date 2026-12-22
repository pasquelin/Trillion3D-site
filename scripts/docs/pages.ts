/**
 * Every page of the portal written whole, at its own address, in every language: what a reader
 * gets before the portal's script runs, what a search engine reads and what a link shared on a
 * social network shows. Each page carries its title and description, its canonical address and
 * its other languages, its card for sharing, and structured data saying what it is; the portal
 * then takes it over (`site/app/main.tsx`). Beside them: the sitemaps that list every indexed page
 * with its languages, its picture and the day its content last changed, the crawler rules and the
 * summaries for AI assistants.
 */
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, statSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { availableParallelism, totalmem } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { loadReactComponents } from './render-react.ts'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { withMeasurement } from './measurement.ts'
import { PORTAL_PRELOAD } from './build-portal.ts'
import { preloadManifest } from '#engine/scripts/build/build-bundle.ts'
import { LANGUAGES } from '../../site/content/i18n/dictionary.ts'
import { entryRest } from '../../site/content/model.ts'
import type { PortalEntry } from '../../site/content/model.ts'
import type { Prompts } from '../../site/content/i18n/prompts.ts'
import { pageSource, writtenEntries } from '../../site/app/examples/list.ts'
import type { PortalRoute, ResolvedPage } from '../../site/app/portal/routes.ts'
import {
  descriptionBounds,
  lengthOf,
  PRIVATE_MEMBER,
  SOURCE_PATH,
  TITLE_LENGTH,
} from '../../site/app/portal/searchLimits.ts'

/** The one public address of the site, every absolute link's start. */
export const SITE_URL = 'https://www.trillion3d.com'
/** The engine's public repository: the organisation's other face, for structured data. */
const REPOSITORY = 'https://github.com/pasquelin/Trillion3D'
/** The engine's licence (`.engine/LICENSE`): free for any noncommercial use. */
const LICENSE = 'https://polyformproject.org/licenses/noncommercial/1.0.0'
/** Google Search Console's proof that the site is ours: it reads it on the home page, written on every page. */
const GOOGLE_SITE_VERIFICATION = '8APyLu4uZCdr8eCbgAxMeR-VIzHgOegXcSaiC4cXOoE'
/** The repository's root, which the sources and the register of dates are read under. */
const ROOT = resolve(import.meta.dirname, '../..')

/** The register of the day each page's content last changed (`datedOf`), tracked by git: a
 *  published build writes it, any build reads it. */
export const LASTMOD_FILE = resolve(ROOT, 'site/content/lastmod.json')

/** The picture shared for a page without one of its own: a world the engine drew, its size. */
const SITE_IMAGE = {
  path: '/assets/gallery/signature-architecture/preview.png',
  width: 1600,
  height: 1040,
}

/** The organisation's logo for a search engine: the site's mark, square, large enough for one
 *  (`site/assets/brand/logo.svg`, drawn as `logo-512.png`). */
const LOGO = {
  '@type': 'ImageObject',
  '@id': `${SITE_URL}/#logo`,
  url: `${SITE_URL}/assets/brand/logo-512.png`,
  contentUrl: `${SITE_URL}/assets/brand/logo-512.png`,
  width: 512,
  height: 512,
  caption: 'Trillion3D',
}

/** The words a crawler reads in a page: every page indexed and followed, its pictures large. */
const INDEXED = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
/** The words for a page kept out of the index, its links still followed: the page for an unknown
 *  address, and a reference entry with nothing of its own to say (`isThin`). */
const NOT_INDEXED = 'noindex, follow'

/** The renderer the build compiles from the portal's own sources (`site/app/prerender.tsx`). */
type Prerender = typeof import('../../site/app/prerender.tsx')
type Language = Prerender['LANGUAGES'][number]

/** One page to write: its route, what it resolves to, and the address it is served at. */
interface Page {
  route: PortalRoute
  page: ResolvedPage
  href: string
}

/** The day a page's content last changed and the day it first appeared (`YYYY-MM-DD`), with the
 *  fingerprint of that content (`contentHash`). */
export interface Dated {
  hash: string
  date: string
  published: string
}

/** Every page's dates, by address. */
type Register = Record<string, Dated>

/** What every page of a build is written with, beyond its own route. */
interface Context {
  /** Each language's indexed addresses: what a page's other languages are read from. */
  indexed: Map<string, Set<string>>
  /** The modules the head preloads, `portal.js` first (`PORTAL_PRELOAD`). */
  preload: string[]
  /** The register as git holds it. */
  register: Register
  /** The build's day, `YYYY-MM-DD`: a new page's, or a changed one's. */
  today: string
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** JSON inside a `<script>`: nothing in it can close the element. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

/** The file a page's address is served from, under `out`: a folder's `index.html`. */
const fileOf = (out: string, href: string) => resolve(out, `.${href}`, 'index.html')

/** `og:locale`'s form of a language: its code and its flag's region, `fr_FR`. */
const ogLocale = ({ code, flag }: Language) => `${code.split('-')[0]}_${flag.toUpperCase()}`

/** Whether a reference entry has nothing of its own past its signature and one line: no
 *  paragraph, no example, no table of words, members or parameters, nothing said of what it
 *  returns — a constant, a value of an enumeration, a type named only. Its page is kept and
 *  followed, out of the index and of the sitemaps: the entry it belongs to says more. */
export function isThin(entry: PortalEntry): boolean {
  return (
    !entryRest(entry).trim() &&
    !entry.html &&
    !entry.example &&
    !entry.values?.length &&
    !entry.members?.length &&
    !entry.parameters?.length &&
    !entry.returns?.desc &&
    !entry.replaces &&
    !entry.proof
  )
}

/** The robots words of a page in the index or out of it. */
const robotsOf = (indexed: boolean) => (indexed ? INDEXED : NOT_INDEXED)

/** A page's search-result words in `code`: its title and description, an example's with its
 *  prompt. The words the build writes and the words `metaFaults` judges. */
function searchWords(render: Prerender, { page }: Page, code: string, prompts: Prompts) {
  const prompt = page.kind === 'example' ? prompts[page.id] : undefined
  return {
    title: render.pageTitle(page, code),
    description: render.pageDescription(page, code, prompt),
    prompt,
  }
}

/** The fingerprint of a page's content, 16 hex digits of its SHA-256: what it says (title,
 *  description, robots) and what it shows, the `<main>` the build drew, without the menus,
 *  the scripts and the head around it, which change with other pages or with the build; for an
 *  example, the page it runs too, whose code its own page only frames. */
export function contentHash(parts: string[]) {
  return createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 16)
}

/** The page's own content in the portal as the build drew it: its `<main>`. */
const mainOf = (body: string) => /<main\b[\s\S]*<\/main>/.exec(body)?.[0] ?? body

/** The dates of a page whose content is `hash` now, `previous` in the register: unchanged while
 *  the content is, the build's day once it changes; a new page's both the build's day. A build
 *  that draws no page (`hash` undefined) keeps what the register says. */
export function datedOf(previous: Dated | undefined, hash: string | undefined, today: string) {
  if (!hash) return previous ?? { hash: '', date: today, published: today }
  if (previous?.hash === hash) return previous
  return { hash, date: today, published: previous?.published ?? today }
}

/** The register as git keeps it: addresses in order, one field a line. */
export const registerText = (register: Register) =>
  `${JSON.stringify(
    Object.fromEntries(
      Object.keys(register)
        .sort()
        .map((href) => [href, register[href]]),
    ),
    null,
    2,
  )}\n`

const readRegister = async (): Promise<Register> =>
  existsSync(LASTMOD_FILE) ? JSON.parse(await readFile(LASTMOD_FILE, 'utf8')) : {}

/** The build's day, in UTC. */
const todayOf = () => new Date().toISOString().slice(0, 10)

/** Every page of `locale`: the home, the lessons, the reference and its index, the examples and
 *  their gallery, the sandbox. */
function pagesOf(render: Prerender, locale: string, entries: PortalEntry[]): Page[] {
  const exampleIds = render.writtenExampleIds
  const routes: PortalRoute[] = [
    { locale, area: 'learn', id: 'home' },
    ...entries.map((entry): PortalRoute => ({
      locale,
      area: render.entryArea(entry),
      id: entry.id,
    })),
    { locale, area: 'api', id: '' },
    { locale, area: 'examples', id: '' },
    ...exampleIds.map((id): PortalRoute => ({ locale, area: 'examples', id })),
    { locale, area: 'sandbox', id: '' },
  ]
  return routes.map((route) => ({
    route,
    page: render.resolvePage(route, entries, exampleIds),
    href: render.routeHref(route),
  }))
}

/** The picture shared for `page`, absolute: an example's render, a lesson's example's, else the
 *  site's; `own` when it is the page's and not the site's. */
function imageOf(render: Prerender, page: ResolvedPage) {
  const example =
    page.kind === 'example'
      ? page.id
      : page.kind === 'entry'
        ? page.entry.chapter?.example
        : undefined
  const own = example ? render.shareThumbnailOf(example) : undefined
  if (own && own !== render.examplePlaceholder)
    return { url: SITE_URL + own.replace(/^\.?\/?/, '/'), ...render.RENDER_SIZE, own: true }
  return {
    url: SITE_URL + SITE_IMAGE.path,
    width: SITE_IMAGE.width,
    height: SITE_IMAGE.height,
    own: false,
  }
}

/** The engine's author, the same node as on the author's own site (`https://www.pasquelin.com/`):
 *  whole here, since a search engine does not follow an `@id` to another domain, with the same
 *  values wherever it is written. */
const AUTHOR = {
  '@type': 'Person',
  '@id': 'https://www.pasquelin.com/#person',
  name: 'Alban Pasquelin',
  url: 'https://www.pasquelin.com/fr/',
  sameAs: ['https://github.com/pasquelin', 'https://www.linkedin.com/in/alban-pasquelin/'],
}
const BY_AUTHOR = { '@id': AUTHOR['@id'] }

/** The organisation every page is published by, on every page with the same values. */
const ORGANIZATION = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Trillion3D',
  url: `${SITE_URL}/`,
  logo: LOGO,
  sameAs: [REPOSITORY],
  founder: AUTHOR,
}
const BY_ORGANIZATION = { '@id': ORGANIZATION['@id'] }
const WEBSITE = { '@id': `${SITE_URL}/#website` }
/** The engine, its code: what every page is about. */
const ENGINE = { '@id': `${SITE_URL}/#source` }

/** The site and the engine, on each home with the same values in every language, in English: a
 *  node is one thing wherever it is written. The engine is its source code: a free download has
 *  no rating nor review, which Google requires of a `SoftwareApplication` (without them the item
 *  is invalid, and no rating is ever made up), and `codeRepository` belongs to the code. */
function siteNodes(render: Prerender) {
  const description = render.dictionaryOf('en').seo.homeDescription
  return [
    {
      '@type': 'WebSite',
      ...WEBSITE,
      url: `${SITE_URL}/`,
      name: 'Trillion3D',
      description,
      inLanguage: render.LANGUAGES.map(({ hreflang }) => hreflang),
      publisher: BY_ORGANIZATION,
    },
    {
      '@type': 'SoftwareSourceCode',
      ...ENGINE,
      name: 'Trillion3D',
      description,
      url: `${SITE_URL}/`,
      image: SITE_URL + SITE_IMAGE.path,
      codeRepository: REPOSITORY,
      programmingLanguage: 'TypeScript',
      runtimePlatform: 'WebGPU',
      license: LICENSE,
      author: BY_AUTHOR,
      creator: BY_AUTHOR,
      copyrightHolder: BY_AUTHOR,
      publisher: BY_ORGANIZATION,
      // The author's own page about the engine.
      subjectOf: {
        '@type': 'WebPage',
        url: 'https://www.pasquelin.com/en/projects/trillion3d/',
        inLanguage: 'en',
      },
    },
  ]
}

/** What `page` is, for a search engine: the organisation on every page; the site and the engine
 *  on the home; the page itself (`<url>#webpage`), a collection for a gallery or an index; beside
 *  it, the article of a lesson or a reference entry (`#article`), the code of an example
 *  (`#code`); a trail of where it sits on every page but the home (`#breadcrumb`). The page for
 *  an unknown address names no address. */
function structuredData(
  render: Prerender,
  item: Page,
  meta: {
    title: string
    description: string
    url: string
    image: { url: string; width: number; height: number }
    language: Language
    dated?: Dated
  },
  pages: Page[],
) {
  const { route, page } = item
  if (page.kind === 'not-found')
    return {
      '@context': 'https://schema.org',
      '@graph': [
        ORGANIZATION,
        {
          '@type': 'WebPage',
          name: meta.title,
          description: meta.description,
          inLanguage: meta.language.hreflang,
          publisher: BY_ORGANIZATION,
        },
      ],
    }
  const home = `${SITE_URL}${render.routeHref({ locale: route.locale, area: 'learn', id: 'home' })}`
  const webpage = { '@id': `${meta.url}#webpage` }
  const breadcrumb = { '@id': `${meta.url}#breadcrumb` }
  const dates = meta.dated
    ? { datePublished: meta.dated.published, dateModified: meta.dated.date }
    : {}
  // `own` says whether the picture is the page's own: no word of schema.org, left out.
  const { url: imageUrl, width, height } = meta.image
  const image = { '@type': 'ImageObject', url: imageUrl, width, height }
  const common = {
    ...webpage,
    url: meta.url,
    name: meta.title,
    description: meta.description,
    inLanguage: meta.language.hreflang,
    isPartOf: WEBSITE,
    publisher: BY_ORGANIZATION,
    about: ENGINE,
    primaryImageOfPage: image,
    ...dates,
    ...(page.kind === 'home' ? {} : { breadcrumb }),
  }
  const graph: object[] = [ORGANIZATION]
  if (page.kind === 'home') graph.push(...siteNodes(render), { '@type': 'WebPage', ...common })
  else if (page.kind === 'entry') {
    const article = { '@id': `${meta.url}#article` }
    graph.push(
      { '@type': 'WebPage', ...common, mainEntity: article },
      {
        '@type': 'TechArticle',
        ...article,
        headline: render.pageName(page, route.locale).slice(0, 110),
        description: meta.description,
        inLanguage: meta.language.hreflang,
        image,
        author: BY_ORGANIZATION,
        publisher: BY_ORGANIZATION,
        about: ENGINE,
        mainEntityOfPage: webpage,
        ...dates,
      },
    )
  } else if (page.kind === 'example') {
    const code = { '@id': `${meta.url}#code` }
    graph.push(
      { '@type': 'WebPage', ...common, mainEntity: code },
      {
        '@type': 'SoftwareSourceCode',
        ...code,
        name: render.pageName(page, route.locale),
        description: meta.description,
        url: meta.url,
        image,
        codeSampleType: 'full solution',
        programmingLanguage: 'JavaScript',
        runtimePlatform: 'WebGPU',
        isBasedOn: ENGINE,
        author: BY_ORGANIZATION,
        mainEntityOfPage: webpage,
        ...dates,
      },
    )
  } else if (page.kind === 'examples' || page.kind === 'api-index') {
    const area = page.kind === 'examples' ? 'examples' : 'api'
    const listed = pages.filter((other) => other.route.area === area && other.route.id)
    graph.push({
      '@type': 'CollectionPage',
      ...common,
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: listed.length,
        itemListElement: listed.map((other, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}${other.href}`,
          name: render.pageName(other.page, route.locale),
        })),
      },
    })
  } else graph.push({ '@type': 'WebPage', ...common })
  if (page.kind !== 'home') {
    const trail = [{ name: 'Trillion3D', url: home }]
    const areaRoute = { ...route, id: route.area === 'learn' ? 'home' : '' }
    if (route.area !== 'learn' && route.id)
      trail.push({
        name: render.pageName(render.resolvePage(areaRoute, []), route.locale),
        url: `${SITE_URL}${render.routeHref(areaRoute)}`,
      })
    trail.push({ name: render.pageName(page, route.locale), url: meta.url })
    graph.push({
      '@type': 'BreadcrumbList',
      ...breadcrumb,
      itemListElement: trail.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: step.name,
        item: step.url,
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}

/** The same page in each language where it is indexed, and the English one for any other reader
 *  (`x-default`): the head's links and the sitemap's, which a search engine wants identical. A
 *  page kept out of the index has none, and no other page names it. */
function alternatesOf(render: Prerender, route: PortalRoute, indexed: Map<string, Set<string>>) {
  const alternates = render.LANGUAGES.flatMap((language) => {
    const href = render.routeHref({ ...route, locale: language.code })
    return indexed.get(language.code)?.has(href)
      ? [{ language, hreflang: language.hreflang, href }]
      : []
  })
  const english = alternates.find(({ language }) => language.code === 'en')
  return english ? [...alternates, { ...english, hreflang: 'x-default' }] : alternates
}

/** The page's `<head>`: its words for a search result, its other languages, its card for a
 *  social network, its structured data, then the portal's styles and scripts. */
function head(
  render: Prerender,
  item: Page,
  words: { title: string; description: string; indexed: boolean; dated?: Dated },
  context: Pick<Context, 'indexed' | 'preload'>,
  indexedPages: Page[],
  framed: readonly string[] = [],
) {
  const { route, page, href } = item
  const { title, description, indexed, dated } = words
  const robots = robotsOf(indexed)
  const language = render.LANGUAGES.find(({ code }) => code === route.locale)!
  const seo = render.dictionaryOf(route.locale).seo
  const url = `${SITE_URL}${href}`
  const image = imageOf(render, page)
  const name = render.pageName(page, route.locale)
  const imageAlt = image.own ? seo.imageAlt.replace('{{title}}', name) : seo.siteImageAlt
  const missing = page.kind === 'not-found'
  const alternates = indexed ? alternatesOf(render, route, context.indexed) : []
  const lines = [
    '<meta charset="utf-8" />',
    // Every page is a folder deep under its language; the portal's own paths (flags, pictures,
    // examples' frames) are written from the root.
    '<base href="/" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<meta name="theme-color" content="#07111f" />',
    // First, so a reader sent to the language they chose runs nothing else of this page.
    ...(href === '/' ? [render.ROOT_LANGUAGE_SCRIPT] : []),
    render.THEME_SCRIPT,
    render.CHOSEN_LANGUAGE_SCRIPT,
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    // The page for an unknown address names no address of its own.
    ...(missing ? [] : [`<link rel="canonical" href="${url}" />`]),
    ...alternates.map(
      (alternate) =>
        `<link rel="alternate" hreflang="${alternate.hreflang}" href="${SITE_URL}${alternate.href}" />`,
    ),
    `<link rel="sitemap" type="application/xml" href="/sitemap.xml" />`,
    `<meta property="og:site_name" content="Trillion3D" />`,
    `<meta property="og:type" content="${page.kind === 'entry' ? 'article' : 'website'}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    ...(missing ? [] : [`<meta property="og:url" content="${url}" />`]),
    `<meta property="og:locale" content="${ogLocale(language)}" />`,
    ...alternates
      .filter((alternate) => alternate.hreflang !== 'x-default')
      .filter((alternate) => alternate.language.code !== route.locale)
      .map(
        ({ language: other }) =>
          `<meta property="og:locale:alternate" content="${ogLocale(other)}" />`,
      ),
    `<meta property="og:image" content="${image.url}" />`,
    `<meta property="og:image:secure_url" content="${image.url}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${image.url}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<meta name="application-name" content="Trillion3D" />`,
    `<meta name="google-site-verification" content="${GOOGLE_SITE_VERIFICATION}" />`,
    `<meta name="apple-mobile-web-app-title" content="Trillion3D" />`,
    // The mark at 16, 32 and 48 px (a search result asks for 48 at least), the same drawn at any
    // size, and the square a phone puts on its home screen.
    '<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />',
    '<link rel="icon" type="image/svg+xml" href="/assets/brand/logo.svg" />',
    '<link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png" />',
    '<link rel="stylesheet" href="/css/site.css" />',
    // The portal and every module it imports before it runs, fetched at once rather than one
    // after the other as each is read; on an example's page, the modules its frame imports too
    // (`frameModules`).
    ...[...new Set([...context.preload, ...framed])].map(
      (file) => `<link rel="modulepreload" href="/runtime/${file}" />`,
    ),
    `<script type="application/ld+json">${scriptJson(
      structuredData(
        render,
        item,
        { title, description, url, image, language, dated },
        indexedPages,
      ),
    )}</script>`,
    '<script type="module" src="/runtime/portal.js"></script>',
  ]
  return { lines, image, language, alternates }
}

/** The page's whole document: its head, then the portal as the build drew it, marked with the
 *  address it was drawn for (`href`, empty when it holds no drawing) so the portal takes it over
 *  only there (`main.tsx`). */
function document(lines: string[], language: Language, href: string, body: string) {
  return [
    '<!doctype html>',
    `<html lang="${language.hreflang}" dir="${language.rtl ? 'rtl' : 'ltr'}" data-theme="light">`,
    '  <head>',
    ...lines.map((line) => `    ${line}`),
    '  </head>',
    '  <body>',
    href
      ? `    <div id="portal" data-route="${escapeHtml(href)}">${body}</div>`
      : '    <div id="portal"></div>',
    '  </body>',
    '</html>',
    '',
  ].join('\n')
}

/** The portal as the build drew it, and what React writes before it for the head: the page's
 *  `<title>`, which the head has already, and the resources to fetch early (the page's largest
 *  picture), which go to the head. */
function splitHead(html: string) {
  const hoisted = /^(?:<title>[\s\S]*?<\/title>|<(?:link|meta)\b[^>]*>)*/.exec(html)![0]
  if (!hoisted.includes('<title>')) throw new Error(`A page has no title: ${html.slice(0, 120)}`)
  return {
    early: hoisted.match(/<(?:link|meta)\b[^>]*>/g) ?? [],
    body: html.slice(hoisted.length),
  }
}

/** The sitemap of one language: each of its indexed pages with the day its content last changed,
 *  its other languages and its picture. */
export function sitemapOf(
  pages: {
    href: string
    lastmod: string
    alternates: { hreflang: string; href: string }[]
    image?: string
  }[],
) {
  const urls = pages.map(({ href, lastmod, alternates, image }) =>
    [
      '  <url>',
      `    <loc>${escapeHtml(SITE_URL + href)}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      ...alternates.map(
        (alternate) =>
          `    <xhtml:link rel="alternate" hreflang="${alternate.hreflang}" href="${escapeHtml(SITE_URL + alternate.href)}" />`,
      ),
      ...(image
        ? [
            '    <image:image>',
            `      <image:loc>${escapeHtml(image)}</image:loc>`,
            '    </image:image>',
          ]
        : []),
      '  </url>',
    ].join('\n'),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/** The crawler rules: every page open to every crawler, search engines' and AI assistants'
 *  alike, but the scenes' compiled caches — gigabytes of binary a crawler can do nothing with —;
 *  the sitemaps named. */
const ROBOTS = [
  'User-agent: *',
  'Allow: /',
  'Disallow: /assets/examples/*/cache/',
  'Disallow: /assets/examples/*/cache-rank/',
  'Disallow: /assets/gallery/*/cache/',
  '',
  `Sitemap: ${SITE_URL}/sitemap.xml`,
  '',
].join('\n')

/** The site in a few lines for an AI assistant (llms.txt), in the language `code`: what
 *  Trillion3D is, then where its lessons, its reference and its examples are; the root's, in
 *  English, names each language's own (`/<code>/llms.txt`). */
function llmsText(render: Prerender, code: string, pages: Page[], root: boolean) {
  const words = render.dictionaryOf(code)
  const link = ({ page, href }: Page) =>
    `- [${render.pageName(page, code)}](${SITE_URL}${href}): ${render.pageDescription(page, code)}`
  const lessons = pages.filter(({ page, route }) => page.kind === 'entry' && route.area === 'learn')
  const areas = pages.filter(({ page }) => ['examples', 'api-index', 'sandbox'].includes(page.kind))
  return [
    '# Trillion3D',
    '',
    `> ${words.seo.homeDescription}`,
    '',
    words.seo.llmsSource
      .replace('{{repository}}', REPOSITORY)
      .replace('{{count}}', String(render.LANGUAGES.length))
      .replace('{{sitemap}}', `${SITE_URL}/sitemap.xml`),
    '',
    `## ${words.nav.learn}`,
    '',
    ...lessons.map(link),
    '',
    `## ${words.nav.api} · ${words.nav.examples} · ${words.nav.sandbox}`,
    '',
    ...areas.map(link),
    '',
    ...(root
      ? [
          '## Languages',
          '',
          ...render.LANGUAGES.map(
            ({ code: other, name }) => `- [${name}](${SITE_URL}/${other}/llms.txt)`,
          ),
          '',
        ]
      : []),
  ].join('\n')
}

/** What `writePages` writes at the root of the built site: the English home, the page for an
 *  unknown address, the crawler files, a folder per language. */
export const PAGE_ENTRIES = [
  'index.html',
  '404.html',
  'robots.txt',
  'llms.txt',
  'sitemap.xml',
  ...LANGUAGES.map(({ code }) => `sitemap-${code}.xml`),
  ...LANGUAGES.map(({ code }) => code),
]

/** A page that only sends its reader to `href`, the canonical address of what it names. */
export const redirect = (href: string) =>
  `<!doctype html>\n<meta charset="utf-8" />\n<title>Trillion3D</title>\n` +
  `<link rel="canonical" href="${SITE_URL}${href}" />\n` +
  `<meta http-equiv="refresh" content="0; url=${href}" />\n` +
  `<a href="${href}">${SITE_URL}${href}</a>\n`

/** The pages of each language of `codes`, with the entries they are drawn from. */
async function collect(render: Prerender, codes: string[]) {
  const byLanguage = new Map<string, { entries: PortalEntry[]; pages: Page[] }>()
  for (const code of codes) {
    const entries = await render.loadEntries(code)
    byLanguage.set(code, { entries, pages: pagesOf(render, code, entries) })
  }
  return byLanguage
}

/** The portal's renderer, compiled from its sources. */
const loadRender = async () =>
  (await loadReactComponents('site/app/prerender.tsx')) as unknown as Prerender

/** What breaks the rules of a search result's words, page by page: a title over `TITLE_LENGTH`, a
 *  description outside its range, ending on an ellipsis or naming a source file or a private
 *  member, a title or a description another page of the language has too. Lengths are characters of the text, not of its HTML. */
export function metaFaults(
  pages: { href: string; locale: string; title: string; description: string }[],
) {
  const faults: string[] = []
  const seen = new Map<string, string>()
  for (const { href, locale, title, description } of pages) {
    const { min, max } = descriptionBounds(locale)
    if (lengthOf(title) > TITLE_LENGTH)
      faults.push(`${href}: title of ${lengthOf(title)} characters, over ${TITLE_LENGTH}`)
    if (lengthOf(description) < min || lengthOf(description) > max)
      faults.push(
        `${href}: description of ${lengthOf(description)} characters, outside ${min}–${max}`,
      )
    if (/(?:…|\.\.\.)\s*$/.test(description)) faults.push(`${href}: description ends on "…"`)
    if (SOURCE_PATH.test(description)) faults.push(`${href}: description names a source file`)
    if (PRIVATE_MEMBER.test(description)) faults.push(`${href}: description names a private member`)
    for (const [kind, text] of [
      ['title', title],
      ['description', description],
    ]) {
      const key = `${locale}\0${kind}\0${text}`
      const other = seen.get(key)
      if (other) faults.push(`${href}: same ${kind} as ${other}`)
      else seen.set(key, href)
    }
  }
  return faults
}

/** Writes the pages of the language `code` and its sitemap. `published`, each page holds the
 *  portal as it draws it, with the audience measurement, and its content is fingerprinted for
 *  its dates; otherwise its head alone, which every crawler reads, the portal drawing the page
 *  when it runs, and its dates as the register has them. Gives back every page's dates. */
async function writeLanguage(
  render: Prerender,
  code: string,
  { entries, pages }: { entries: PortalEntry[]; pages: Page[] },
  context: Context,
  out: string,
  published: boolean,
) {
  const prompts = await render.loadPrompts(code)
  const indexedHere = context.indexed.get(code)!
  // A collection lists the pages a search engine may index, never one kept out (`isThin`).
  const indexedPages = pages.filter(({ href }) => indexedHere.has(href))
  const listed = []
  const dates: [string, Dated][] = []
  for (const item of pages) {
    const { route, page, href } = item
    const { title, description, prompt } = searchWords(render, item, code, prompts)
    const indexed = indexedHere.has(href)
    const { early, body } = published
      ? splitHead(await render.renderPage(route, route.area === 'api' ? entries : undefined))
      : { early: [], body: '' }
    const hash = published
      ? contentHash([
          title,
          description,
          robotsOf(indexed),
          mainOf(body),
          prompt ?? '',
          page.kind === 'example' ? await exampleSource(page.id) : '',
        ])
      : undefined
    const dated = datedOf(context.register[href], hash, context.today)
    dates.push([href, dated])
    const { lines, image, language, alternates } = head(
      render,
      item,
      { title, description, indexed, dated },
      context,
      indexedPages,
      page.kind === 'example' ? await frameModules(out, await exampleSource(page.id)) : [],
    )
    const written = document([...lines, ...early], language, published ? href : '', body)
    const file = fileOf(out, href)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, published ? withMeasurement(written) : written)
    if (indexed)
      listed.push({
        href,
        lastmod: dated.date,
        alternates,
        image: image.own || page.kind === 'home' ? image.url : undefined,
      })
  }
  await writeFile(resolve(out, `sitemap-${code}.xml`), sitemapOf(listed))
  return dates
}

/** Each example's source read so far, by id: the same in every language. */
const exampleSources = new Map<string, Promise<string>>()

/** The page an example runs, from its source under `site/`: its code, which its portal page frames. */
function exampleSource(id: string) {
  let source = exampleSources.get(id)
  if (!source) {
    const entry = writtenEntries.find((example) => example.id === id)
    const file = entry && resolve(ROOT, 'site', pageSource(entry))
    source = file && existsSync(file) ? readFile(file, 'utf8') : Promise.resolve('')
    exampleSources.set(id, source)
  }
  return source
}

/** A runtime module an example's page imports by its path from its folder under `examples/`, at
 *  any depth (`../runtime/`, `../../runtime/`). */
const RUNTIME_IMPORT = /["'](?:\.\.\/)+runtime\/([\w.-]+\.js)["']/g
/** A static import of a module beside the one read, as esbuild writes it (`from"./x.js"`,
 *  `import"./x.js"`); an import on demand (`import("./x.js")`) is not one. */
const STATIC_IMPORT = /\b(?:from|import)\s*["']\.\/([\w.-]+\.js)["']/g

/** What a runtime module the build wrote has the page fetch before it runs: its own list beside it
 *  (`preloadManifest`, `listed`) when its build wrote one, the engine's, itself first; else the
 *  files beside it it imports statically. */
type RuntimeModule = { listed: boolean; files: string[] }

/** Each runtime module read so far, by path: the times of writing of the module and of its preload
 *  list when read (`at`), and what it has the page fetch. One rewritten since, or its list, is read
 *  again in its place, so a development server that writes the pages at each rebuild holds one
 *  entry per module; a read that failed is not held. */
export const runtimeModules = new Map<string, { at: string; read: Promise<RuntimeModule> }>()

/** What `path`, a module the runtime's build wrote, has the page fetch (`RuntimeModule`). */
function runtimeModule(path: string) {
  const list = resolve(dirname(path), preloadManifest(basename(path)))
  const stat = statSync(list, { throwIfNoEntry: false })
  const listed = stat !== undefined
  const at = `${statSync(path).mtimeMs} ${stat ? `${stat.mtimeMs} ${stat.size}` : 'unlisted'}`
  const known = runtimeModules.get(path)
  if (known?.at === at) return known.read
  const read = listed
    ? readFile(list, 'utf8').then((text) => ({ listed: true, files: JSON.parse(text) }))
    : readFile(path, 'utf8').then((code) => ({
        listed: false,
        files: [...new Set([...code.matchAll(STATIC_IMPORT)].map(([, name]) => name!))],
      }))
  runtimeModules.set(path, { at, read })
  // A list caught half written, or a file taken away since it was seen, is read again next time.
  read.catch(() => runtimeModules.get(path)?.read === read && runtimeModules.delete(path))
  return read
}

/** The runtime modules an example's frame fetches before its code runs: those its page imports
 *  (`RUNTIME_IMPORT`) and theirs statically, at any depth — the engine's module and its core
 *  by the engine's own list (`runtimeModule`), the kit and its chunks read here. Its portal page
 *  preloads them with its own, so they download from the page's first bytes rather than once the
 *  portal has made the frame; the frame, a page of the same site, takes them from the browser's
 *  cache. */
export async function frameModules(out: string, source: string): Promise<string[]> {
  const runtime = resolve(out, 'runtime')
  const seen = new Set<string>()
  const visit = async (file: string): Promise<void> => {
    const path = resolve(runtime, file)
    if (seen.has(file) || !existsSync(path)) return
    const { listed, files } = await runtimeModule(path)
    if (listed) for (const one of files) seen.add(one)
    else {
      seen.add(file)
      for (const imported of files) await visit(imported)
    }
  }
  for (const [, file] of source.matchAll(RUNTIME_IMPORT)) await visit(file!)
  return [...seen]
}

/** The modules every page preloads: `portal.js` and its static imports, as the portal's build
 *  wrote them (`PORTAL_PRELOAD`); `portal.js` alone where it wrote none. */
async function preloadOf(out: string): Promise<string[]> {
  const file = resolve(out, 'runtime', PORTAL_PRELOAD)
  return existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : ['portal.js']
}

/** What a worker is given: the languages it writes, where, and what every page is written with. */
interface PagesWork {
  out: string
  codes: string[]
  indexed: [string, string[]][]
  preload: string[]
  register: Register
  today: string
}

/** The memory a worker drawing pages holds at most: about 3 GB measured, the portal's renderer
 *  and one language's pages. */
const WORKER_BYTES = 3.5e9

/** The memory the build holds besides its page workers: about 4 GB measured, every language's
 *  entries and what the steps before the pages keep. */
const BUILD_BYTES = 4e9

/** The most workers that draw pages at once: the processor's cores but one, the build's own, and
 *  no more than half the machine's memory holds once the build's own is counted. The deploy's
 *  runner (4 cores, 16 GB) was killed with three (run 50332550737) and with two (run
 *  50345363471): it draws with one. */
const WORKERS = clampLowWins(
  Math.min(availableParallelism() - 1, Math.floor((totalmem() / 2 - BUILD_BYTES) / WORKER_BYTES)),
  1,
  8,
)

/** Draws the pages of every language with `WORKERS` workers, the languages dealt between them;
 *  gives back every page's dates. */
async function drawInWorkers(out: string, codes: string[], context: Context) {
  const work = {
    out,
    indexed: [...context.indexed].map(([code, set]): [string, string[]] => [code, [...set]]),
    preload: context.preload,
    register: context.register,
    today: context.today,
  }
  const shares = Array.from({ length: Math.min(WORKERS, codes.length) }, (_, worker) =>
    codes.filter((_, index) => index % WORKERS === worker),
  )
  const dates: [string, Dated][] = []
  let languages = 0
  const workers = shares.map((share) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { ...work, codes: share } satisfies PagesWork,
    })
    worker.on('message', (language: [string, Dated][]) => {
      dates.push(...language)
      languages++
    })
    return worker
  })
  try {
    await Promise.all(
      workers.map((worker) =>
        // `once` rejects on the worker's `error` event by itself.
        once(worker, 'exit').then(([code]) => {
          if (code !== 0) throw new Error(`A page worker stopped: ${code}`)
        }),
      ),
    )
  } catch (error) {
    // One page that fails stops the build at once, not after the other languages are written.
    await Promise.all(workers.map((worker) => worker.terminate()))
    throw error
  }
  if (languages !== codes.length)
    throw new Error(`The page workers sent the dates of ${languages} of ${codes.length} languages`)
  return dates
}

/**
 * Writes every page of the portal under `out`, at its address, in every language, with the
 * sitemaps, the crawler rules and the `llms.txt` files; `published`, each page with the audience
 * measurement and the portal drawn in it, by workers — the deployed site —, and the register of
 * dates (`LASTMOD_FILE`) brought up to date. A local build writes each page's head alone, at
 * once: the portal draws it when it runs; it reads the register and never writes it.
 * Fails, once every page is written, when the words of an indexed page break the rules of a
 * search result (`metaFaults`), naming the pages.
 */
export async function writePages(out: string, published: boolean) {
  const render = await loadRender()
  const codes = render.LANGUAGES.map(({ code }) => code)
  const byLanguage = await collect(render, codes)
  const thin = new Set(
    byLanguage
      .get('en')!
      .entries.filter((entry) => render.entryArea(entry) === 'api' && isThin(entry))
      .map(({ id }) => id),
  )
  const indexed = new Map(
    [...byLanguage].map(([code, { pages }]) => [
      code,
      new Set(
        pages
          .filter(
            ({ route, page }) =>
              !(page.kind === 'entry' && route.area === 'api' && thin.has(page.entry.id)),
          )
          .map(({ href }) => href),
      ),
    ]),
  )
  const context: Context = {
    indexed,
    preload: await preloadOf(out),
    register: await readRegister(),
    today: todayOf(),
  }
  const faults = (
    await Promise.all(
      codes.map(async (code) => {
        const prompts = await render.loadPrompts(code)
        return metaFaults(
          byLanguage
            .get(code)!
            .pages.filter(({ href }) => indexed.get(code)!.has(href))
            .map((item) => ({
              href: item.href,
              locale: code,
              ...searchWords(render, item, code, prompts),
            })),
        )
      }),
    )
  ).flat()
  const dates = published
    ? await drawInWorkers(out, codes, context)
    : (
        await Promise.all(
          codes.map((code) =>
            writeLanguage(render, code, byLanguage.get(code)!, context, out, false),
          ),
        )
      ).flat()
  const dated = new Map(dates)
  // Each sitemap's day is its most recent page's.
  const lastmodOf = (code: string) =>
    [...indexed.get(code)!].map((href) => dated.get(href)!.date).reduce((a, b) => (a > b ? a : b))
  await writeFile(
    resolve(out, 'sitemap.xml'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...codes.map(
        (code) =>
          `  <sitemap><loc>${SITE_URL}/sitemap-${code}.xml</loc><lastmod>${lastmodOf(code)}</lastmod></sitemap>`,
      ),
      '</sitemapindex>',
      '',
    ].join('\n'),
  )
  if (published) {
    // Written only when a page's dates moved: a build of the same content leaves it untouched.
    const text = registerText(Object.fromEntries(dated))
    if (text !== registerText(context.register)) await writeFile(LASTMOD_FILE, text)
  }
  await writeFile(resolve(out, 'robots.txt'), ROBOTS)
  await writeFile(
    resolve(out, 'llms.txt'),
    llmsText(render, 'en', byLanguage.get('en')!.pages, true),
  )
  await Promise.all(
    codes.map((code) =>
      writeFile(
        resolve(out, code, 'llms.txt'),
        llmsText(render, code, byLanguage.get(code)!.pages, false),
      ),
    ),
  )
  // The English home lives at the root: its address under the language sends there.
  await writeFile(fileOf(out, '/en/'), redirect('/'))
  // The guide has no index of its own: its home is the language's. Without these the server
  // answers a folder it may not list, `/fr/learn/`, with a 403.
  await Promise.all(
    codes.map((locale) =>
      writeFile(
        fileOf(out, `/${locale}/learn/`),
        redirect(render.routeHref({ locale, area: 'learn', id: 'home' })),
      ),
    ),
  )
  // The page for an address the site does not have, kept out of every index; the portal draws
  // it for the address asked.
  const missing: Page = {
    route: { locale: 'en', area: 'learn', id: '404' },
    page: { kind: 'not-found' },
    href: '/404.html',
  }
  const { lines, language } = head(
    render,
    missing,
    {
      title: render.pageTitle(missing.page, 'en'),
      description: render.pageDescription(missing.page, 'en'),
      indexed: false,
    },
    context,
    [],
  )
  const notFound = document(lines, language, '', '')
  await writeFile(resolve(out, '404.html'), published ? withMeasurement(notFound) : notFound)
  if (faults.length)
    throw new Error(
      `${faults.length} indexed pages break the rules of a search result's words:\n${faults.join('\n')}`,
    )
}

// A worker of `drawInWorkers`: its languages' pages, drawn, and their dates sent back.
if (!isMainThread && (workerData as PagesWork | undefined)?.codes) {
  const { out, codes, indexed, preload, register, today } = workerData as PagesWork
  const render = await loadRender()
  const context: Context = {
    indexed: new Map(indexed.map(([code, list]) => [code, new Set(list)])),
    preload,
    register,
    today,
  }
  // One language read at a time, and let go once written: a worker holding all its languages'
  // entries at once took about 3.3 GB, and the deploy's runner was killed (run 50345363471).
  for (const code of codes) {
    const language = (await collect(render, [code])).get(code)!
    parentPort!.postMessage(await writeLanguage(render, code, language, context, out, true))
  }
}
