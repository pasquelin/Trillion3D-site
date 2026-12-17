import { useWords } from '../i18n.ts'
import { LANGUAGES } from '../../content/i18n/dictionary.ts'
import { useTheme } from '../hooks/useTheme.ts'
import { Button, NavLink } from '../ui/Button.tsx'
import { Icon } from '../ui/Icon.tsx'
import { Flag } from '../ui/Flag.tsx'
import { LinkDropdown } from '../ui/LinkDropdown.tsx'
import { navLinks, routeHref } from '../portal/routes.ts'
import { usePortal } from './PortalContext.ts'

/** The header's entries, as a bar on wide screens and as a grid at the top of the drawer; the
 * current one active. */
export function PrimaryNavigation({ drawer = false }: { drawer?: boolean }) {
  const { route } = usePortal()
  const t = useWords(route.locale)
  return (
    <nav
      className={
        drawer ? 'mb-4 grid grid-cols-2 gap-2 lg:hidden' : 'hidden items-center gap-1 lg:flex'
      }
      aria-label={t('nav.primary')}
    >
      {navLinks(route).map(({ name, href, current }) => (
        <NavLink
          key={name}
          data-nav={name}
          current={current}
          className={drawer ? 'text-center' : ''}
          href={href}
        >
          {t(`nav.${name}`)}
        </NavLink>
      ))}
    </nav>
  )
}

interface HeaderProps {
  drawerOpen: boolean
  onMenu: () => void
  onSearch: () => void
}

/** The site header: the menu button on narrow screens, the brand, the areas, then the search,
 * the language and the theme. */
export function Header({ drawerOpen, onMenu, onSearch }: HeaderProps) {
  const { route } = usePortal()
  const toggleTheme = useTheme()
  const { locale } = route
  const t = useWords(locale)
  const languages = LANGUAGES.map(({ code, name, hreflang, flag }) => ({
    href: routeHref({ ...route, locale: code }),
    label: name,
    hrefLang: hreflang,
    current: code === locale,
    // The name follows the flag: the flag says nothing more to assistive technology.
    icon: <Flag region={flag} label="" />,
    chooses: code,
  }))
  const current = LANGUAGES.find(({ code }) => code === locale)!
  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center gap-2 border-b border-base-300 bg-base-100/85 px-3 text-base-content backdrop-blur sm:gap-4 sm:px-6">
      <Button
        circle
        className="lg:hidden"
        aria-controls="sidebar"
        aria-expanded={drawerOpen}
        aria-label={t(drawerOpen ? 'actions.closeMenu' : 'actions.openMenu')}
        onClick={onMenu}
      >
        <Icon name="menu" />
      </Button>
      <a
        className="flex items-center gap-3 whitespace-nowrap font-bold"
        href={routeHref({ locale, area: 'learn', id: 'home' })}
      >
        {/* The brand's mark, the cube of `assets/brand/logo.svg`, drawn inline: one tile in both
            themes, outlined on the dark one, where its navy would melt into the bar. */}
        <svg
          aria-hidden="true"
          viewBox="0 0 64 64"
          className="h-8 w-8 shrink-0 rounded-lg dark:ring-1 dark:ring-white/25"
        >
          <rect width="64" height="64" rx="14" fill="#1e2b4f" />
          <path d="M32 10 52 21.5 32 33 12 21.5Z" fill="#9be38a" />
          <path d="M12 21.5 32 33v22L12 43.5Z" fill="#5b8def" />
          <path d="M52 21.5 32 33v22l20-11.5Z" fill="#33498a" />
        </svg>
        {/* Out of sight on a phone, the name still names the link for a screen reader. */}
        <span className="sr-only sm:not-sr-only">Trillion3D</span>
      </a>
      <PrimaryNavigation />
      <div className="ms-auto flex items-center gap-2">
        <Button
          className="flex-nowrap whitespace-nowrap border-base-300 md:w-44 md:justify-start"
          variant="outline"
          aria-label={t('search.placeholder')}
          onClick={onSearch}
        >
          <Icon name="search" />
          <span className="hidden min-w-0 flex-1 truncate text-start font-normal md:inline">
            {t('search.short')}
          </span>
          <kbd className="kbd kbd-sm text-base-content">/</kbd>
        </Button>
        <LinkDropdown className="font-mono" label={t('actions.switchLanguage')} items={languages}>
          <Flag region={current.flag} label={current.name} />
          {t('meta.abbr')}
        </LinkDropdown>
        <Button circle aria-label={t('actions.theme')} onClick={toggleTheme}>
          <Icon name="theme" />
        </Button>
      </div>
    </header>
  )
}
