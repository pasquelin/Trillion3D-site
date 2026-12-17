import { useRef } from 'react'
import type { ReactNode } from 'react'

interface LinkDropdownItem {
  href: string
  label: string
  /** The language the link's page is in, when it is one. */
  hrefLang?: string
  current: boolean
  /** A picture before the label: a language's flag. */
  icon?: ReactNode
  /** The language the link picks by hand, kept as the reader's choice as it is followed
   *  (`CHOSEN_LANGUAGE_SCRIPT`). */
  chooses?: string
}

interface LinkDropdownProps {
  /** What the closed menu shows. */
  children: ReactNode
  /** What the menu offers, for assistive technology. */
  label: string
  items: LinkDropdownItem[]
  className?: string
}

/** A DaisyUI dropdown of links: a small button that opens a list of places to go, each after its
 *  icon if it has one, the current one marked; a label too long for the list ends in an
 *  ellipsis. */
export function LinkDropdown({ children, label, items, className = '' }: LinkDropdownProps) {
  const menu = useRef<HTMLDetailsElement | null>(null)
  const close = () => {
    if (menu.current) menu.current.open = false
  }
  return (
    <details ref={menu} className="dropdown dropdown-end">
      <summary
        className={`btn btn-ghost btn-md list-none [&::-webkit-details-marker]:hidden ${className}`}
      >
        {children}
        {/* After what it shows, never in its place: the name a screen reader says starts with the
            words a sighted reader sees (WCAG 2.5.3, label in name). */}
        <span className="sr-only">{label}</span>
      </summary>
      <ul className="menu dropdown-content z-50 mt-2 w-48 max-w-[80vw] rounded-box border border-base-300 bg-base-200 text-base-content shadow-lg">
        {items.map((item) => (
          <li key={item.href}>
            <a
              href={item.href}
              hrefLang={item.hrefLang}
              aria-current={item.current ? 'page' : undefined}
              className={`min-w-0 flex-nowrap ${item.current ? 'menu-active' : ''}`}
              data-chosen-language={item.chooses}
              onClick={close}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}
