import { startTransition, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { DEFAULT_LANGUAGE } from '../../content/i18n/dictionary.ts'
import { useWords } from '../i18n.ts'
import { hasSidebar } from '../portal/routes.ts'
import { Icon } from '../ui/Icon.tsx'
import type { IconName } from '../ui/Icon.tsx'
import { SearchInput } from '../ui/Input.tsx'
import { Note } from '../ui/Text.tsx'
import { PrimaryNavigation } from './Header.tsx'
import { apiMenu, examplesMenu, learnMenu } from './menus.ts'
import { usePortal } from './PortalContext.ts'
import { ExampleList } from './ExampleList.tsx'
import { SidebarMenu } from './SidebarMenu.tsx'

/** How many links around the current one a long menu keeps on its first paint. */
const FIRST_REACH = 24

/** The groups a long menu shows on the page as the build wrote it (`prerender.tsx`) and as the
 *  browser first takes it over: the one holding the current page, else the first, cut to the links
 *  around the current one. Every page of the reference would otherwise carry the whole
 *  reference's links; the rest follow once the portal runs (`settled`). */
function firstGroups<Group extends { items: { active?: boolean }[] }>(
  groups: Group[],
  settled: boolean,
): Group[] {
  if (settled) return groups
  const current = groups.find(({ items }) => items.some(({ active }) => active)) ?? groups[0]
  if (!current) return []
  const at = Math.max(
    0,
    current.items.findIndex(({ active }) => active),
  )
  const from = Math.max(0, at - FIRST_REACH)
  return [{ ...current, items: current.items.slice(from, at + FIRST_REACH + 1) }]
}

/** The Examples sidebar: a filter box over the written examples, theme by theme. */
function ExamplesMenu({ settled }: { settled: boolean }) {
  const { route } = usePortal()
  const t = useWords(route.locale)
  const [query, setQuery] = useState('')
  const groups = firstGroups(examplesMenu(route, query), settled)
  return (
    <>
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-2 bg-base-200 p-4">
        <SearchInput
          value={query}
          placeholder={t('sidebar.filterExamples')}
          aria-label={t('sidebar.filterExamples')}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {groups.length > 0 && <ExampleList groups={groups} />}
      {groups.length === 0 && <Note role="status">{t('sidebar.noResults')}</Note>}
    </>
  )
}

/** The menu of the current area: each area has its own. */
function AreaMenu({ settled }: { settled: boolean }) {
  const { route, entries } = usePortal()
  if (!hasSidebar(route)) return null
  if (route.area === 'examples') return <ExamplesMenu settled={settled} />
  if (route.area === 'api')
    return <SidebarMenu groups={firstGroups(apiMenu(entries, route), settled)} />
  return <SidebarMenu groups={learnMenu(entries, route)} />
}

/** The author's other places, under every menu: the author's site, GitHub and other product. */
const AUTHOR_SITE = 'https://www.pasquelin.com/'
const AUTHOR_GITHUB = 'https://github.com/pasquelin'
const STUDIO_SITE = 'https://www.aidesktopstudio.com/'

/** One place of the author's in the sidebar's foot: its icon, its name, a line under it. */
function FootLink({
  href,
  icon,
  name,
  note,
  rel,
}: {
  href: string
  icon: IconName
  name: string
  note: string
  rel?: string
}) {
  return (
    <li>
      <a
        href={href}
        rel={rel}
        className="flex items-center gap-3 rounded-field px-2 py-1.5 hover:bg-base-300 focus-visible:bg-base-300"
      >
        <Icon name={icon} className="h-4 w-4 text-base-content/70" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-base-content">{name}</span>
          <span className="block text-xs text-base-content/70">{note}</span>
        </span>
      </a>
    </li>
  )
}

/** The foot of the sidebar, held at its bottom: who made the engine and the author's other
 *  places — the author's site, GitHub, AI Desktop Studio —, each in the reader's language where
 *  that site has it; then the privacy page and the cookie choice. */
function SidebarFoot() {
  const { locale } = usePortal().route
  const t = useWords(locale)
  // The author's site speaks French and English.
  const siteLanguage = locale === 'fr' ? 'fr' : 'en'
  const studioPath = locale === DEFAULT_LANGUAGE ? '' : `${locale}/`
  return (
    <nav
      aria-label={t('sidebar.elsewhere')}
      data-sidebar-foot
      className="sticky -bottom-4 -mx-4 mt-auto -mb-4 border-t border-base-300 bg-base-200 px-2 py-2"
    >
      <ul className="grid gap-0.5">
        <FootLink
          href={`${AUTHOR_SITE}${siteLanguage}/`}
          rel="author"
          icon="person"
          name="Alban Pasquelin"
          note={t('sidebar.author')}
        />
        <FootLink href={AUTHOR_GITHUB} icon="github" name="GitHub" note="github.com/pasquelin" />
        <FootLink
          href={`${STUDIO_SITE}${studioPath}`}
          icon="sparkles"
          name="AI Desktop Studio"
          note={t('sidebar.studio')}
        />
      </ul>
      <p className="flex flex-wrap gap-x-4 px-2 pt-1 text-xs text-base-content/70">
        <a className="link link-hover" href={`${AUTHOR_SITE}${siteLanguage}/privacy/`}>
          {t('sidebar.privacy')}
        </a>
        {/* The shared consent script (`scripts/docs/measurement.ts`) opens its panel on this
         *  attribute: agreeing to the cookies is taken back as easily as it was given. */}
        <button type="button" className="link link-hover" data-consent-settings>
          {t('sidebar.cookies')}
        </button>
      </p>
    </nav>
  )
}

interface SidebarProps {
  open: boolean
  panel: RefObject<HTMLElement | null>
  onClose: () => void
}

/** The sidebar: a column the height of the page on wide screens, whose menu stays in view as the
 * page scrolls; a drawer over the page on narrow ones, with the areas at its top. An area without
 * a sidebar keeps the drawer, for the areas alone. */
export function Sidebar({ open, panel, onClose }: SidebarProps) {
  const { route } = usePortal()
  const t = useWords(route.locale)
  // Whether the portal runs: the long menus are whole from then on (`firstGroups`).
  const [settled, setSettled] = useState(false)
  // A transition: the whole reference menu yields to the reader's first input.
  useEffect(() => {
    startTransition(() => setSettled(true))
  }, [])
  // The current page's entry comes into view, in the sidebar's own scroll only.
  useEffect(() => {
    const aside = panel.current
    const current = aside?.querySelector('li [aria-current="page"]')
    if (!aside || !current) return
    const box = aside.getBoundingClientRect()
    const item = current.getBoundingClientRect()
    // The foot held at the sidebar's bottom covers its last lines.
    const foot = aside.querySelector('[data-sidebar-foot]')?.getBoundingClientRect().height ?? 0
    if (item.top < box.top || item.bottom > box.bottom - foot)
      aside.scrollTop += item.top - box.top - box.height / 3
  }, [panel, route, settled])
  return (
    <div
      className={`contents ${hasSidebar(route) ? 'lg:block lg:min-h-0 lg:border-e lg:border-base-300 lg:bg-base-200' : 'lg:hidden'}`}
    >
      <aside
        ref={panel}
        id="sidebar"
        aria-label={t('sidebar.navigation')}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) onClose()
        }}
        className={`fixed bottom-0 start-0 top-16 z-50 flex w-[min(20rem,88vw)] flex-col overflow-x-hidden overflow-y-auto bg-base-200 p-4 shadow-xl transition-transform lg:static lg:z-auto lg:h-full lg:w-auto lg:translate-x-0 lg:shadow-none lg:visible ${open ? 'translate-x-0' : 'max-lg:invisible max-lg:-translate-x-full max-lg:rtl:translate-x-full'}`}
      >
        <PrimaryNavigation drawer />
        <AreaMenu key={route.area} settled={settled} />
        <SidebarFoot />
      </aside>
      {open && (
        <button
          type="button"
          className="fixed inset-0 top-16 z-40 bg-black/50 lg:hidden"
          aria-label={t('actions.closeMenu')}
          onClick={onClose}
        />
      )}
    </div>
  )
}
