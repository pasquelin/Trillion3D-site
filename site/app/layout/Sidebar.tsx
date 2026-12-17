import { startTransition, useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { DEFAULT_LANGUAGE } from '../../content/i18n/dictionary.ts'
import { useWords } from '../i18n.ts'
import { hasSidebar } from '../portal/routes.ts'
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

/** The foot of the sidebar: who made the engine, with links to the author's site, GitHub and AI
 *  Desktop Studio, each in the reader's language where that site has it. */
function SidebarFoot() {
  const { locale } = usePortal().route
  const t = useWords(locale)
  const studioPath = locale === DEFAULT_LANGUAGE ? '' : `${locale}/`
  return (
    <nav
      aria-label={t('sidebar.elsewhere')}
      className="mt-6 border-t border-base-300 pt-4 text-sm text-base-content/80"
    >
      <p>
        {/* The words end with their own space, or none after a full-width colon. */}
        {t('sidebar.madeBy')}
        <a
          className="link font-semibold"
          href={`${AUTHOR_SITE}${locale === 'fr' ? 'fr' : 'en'}/`}
          rel="author"
        >
          Alban Pasquelin
        </a>
      </p>
      <ul className="mt-2 grid gap-1">
        <li>
          <a className="link" href={AUTHOR_GITHUB}>
            GitHub
          </a>
        </li>
        <li>
          <a className="link" href={`${STUDIO_SITE}${studioPath}`}>
            {t('sidebar.studio')}
          </a>
        </li>
      </ul>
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
    if (item.top < box.top || item.bottom > box.bottom)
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
        className={`fixed bottom-0 start-0 top-16 z-50 w-[min(20rem,88vw)] overflow-x-hidden overflow-y-auto bg-base-200 p-4 shadow-xl transition-transform lg:static lg:z-auto lg:h-full lg:w-auto lg:translate-x-0 lg:shadow-none lg:visible ${open ? 'translate-x-0' : 'max-lg:invisible max-lg:-translate-x-full max-lg:rtl:translate-x-full'}`}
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
