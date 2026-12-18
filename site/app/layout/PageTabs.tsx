import { createContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

export interface PageTab {
  /** The tab's name, also the address's hash that opens it (`#code`). */
  id: string
  label: string
  panel: ReactNode
}

/** A tab list drawn as a segmented control: a track, the chosen tab a filled segment inside it,
 *  the others plain labels — one style in both themes. */
const SEGMENTS =
  'flex w-max max-w-full flex-nowrap gap-1 overflow-x-auto rounded-full bg-base-200 p-1 ring-1 ring-base-300'

/** One segment of `SEGMENTS`: filled when chosen, a readable label otherwise. */
const segmentClass = (chosen: boolean) =>
  `inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${chosen ? 'bg-primary text-primary-content shadow-sm' : 'text-base-content/85 hover:bg-base-content/10 hover:text-base-content'}`

/** The arrows, Home and End: the tab each key moves to from the `index`th of `count`. */
const KEYS: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index + count - 1) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
}

interface TabBarProps<Id extends string> {
  tabs: readonly { id: Id; label: string }[]
  shown: Id
  onChoose: (id: Id) => void
  /** The list's name, read by a screen reader. */
  label: string
  /** The ids' prefix: a tab is `${prefix}-${id}`, its panel `${prefix}-${id}-panel`. */
  prefix: string
}

/** A tab list, one tab chosen: a click or the arrows, Home and End choose another and move the
 *  focus to it. The panels are the caller's, named by `prefix`. */
export function TabBar<Id extends string>({
  tabs,
  shown,
  onChoose,
  label,
  prefix,
}: TabBarProps<Id>) {
  return (
    <div role="tablist" aria-label={label} className={SEGMENTS}>
      {tabs.map(({ id, label: name }, index) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`${prefix}-${id}`}
          aria-selected={shown === id}
          aria-controls={`${prefix}-${id}-panel`}
          tabIndex={shown === id ? 0 : -1}
          className={segmentClass(shown === id)}
          onClick={() => onChoose(id)}
          onKeyDown={(event) => {
            const move = KEYS[event.key]
            if (!move) return
            event.preventDefault()
            const next = tabs[move(index, tabs.length)].id
            onChoose(next)
            document.getElementById(`${prefix}-${next}`)?.focus()
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/** The panel a component is drawn in, under `usePageTabs`: whether it is shown now, and whether it
 *  was ever shown since the page ran — never in the build's page, whose script has not run. Outside
 *  tabs, both: what it draws always shows. */
export const TabPanelState = createContext({ shown: true, opened: true })

/** The tab the address names (`#code`), else the first. */
const tabOfHash = (tabs: readonly PageTab[]) =>
  tabs.find(({ id }) => `#${id}` === location.hash)?.id ?? tabs[0].id

/**
 * A page's views as tabs: every panel written into the page, the ones not shown `hidden` — a
 * reader without script and a search engine read them all —, one shown at a time. The arrows,
 * Home and End move between the tabs; the address's hash names the one shown, so a link opens it,
 * and choosing one writes it there. `bar` lays out the tab list beside what the page puts with it
 * (its title); `panels` takes the panels, laid where the page wants them. Each panel's content
 * reads whether it is shown, and whether it ever was (`TabPanelState`).
 */
export function usePageTabs(tabs: readonly PageTab[], label: string, prefix: string) {
  const [shown, setShown] = useState(tabs[0].id)
  // The tabs shown since the page ran: what a panel starts only once seen waits for it (a demo's
  // frame), and the build's page, which runs nothing, holds none.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const show = (id: string) => {
    setShown(id)
    setOpened((seen) => (seen.has(id) ? seen : new Set(seen).add(id)))
  }
  const names = tabs.map(({ id }) => id).join(' ')
  // The address's tab, once the page runs, and again when the reader follows a link to another.
  useEffect(() => {
    const read = () => show(tabOfHash(tabs))
    read()
    addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
    // The tabs are read by their names: a new array of the same tabs changes nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names])
  const choose = (id: string) => {
    show(id)
    // The whole address: the page's `<base>` would read a bare hash against the site's root.
    const page = location.pathname + location.search
    history.replaceState(history.state, '', id === tabs[0].id ? page : `${page}#${id}`)
  }
  const bar = <TabBar tabs={tabs} shown={shown} onChoose={choose} label={label} prefix={prefix} />
  const panels = tabs.map(({ id, panel }) => (
    <div
      key={id}
      role="tabpanel"
      id={`${prefix}-${id}-panel`}
      aria-labelledby={`${prefix}-${id}`}
      hidden={shown !== id}
      className="min-h-0 min-w-0"
    >
      <TabPanelState value={{ shown: shown === id, opened: opened.has(id) }}>{panel}</TabPanelState>
    </div>
  ))
  return { bar, panels }
}
