import { useState } from 'react'
import { useWords } from '../i18n.ts'
import type { Locale } from '../../content/locale.ts'
import { ComingCard, ExampleCard } from './ExampleCard.tsx'
import { DocPage } from '../layout/DocPage.tsx'
import { routeHref } from '../portal/routes.ts'
import { Grid } from '../ui/Grid.tsx'
import { Select } from '../ui/Input.tsx'
import { JumpTo } from '../ui/JumpTo.tsx'
import { Section } from '../ui/Text.tsx'
import {
  exampleMissing,
  exampleTitle,
  isReady,
  newestFirst,
  themedEntries,
  themeTitle,
  thumbnailOf,
} from './list.ts'

/** The heading a theme's section scrolls to. */
const themeAnchor = (theme: string) => `theme-${theme}`

type Order = 'default' | 'newest'

/** The order last chosen, kept while the reader goes to an example and back. A page just loaded
 *  starts in the default one, as the build wrote it. */
let lastOrder: Order = 'default'

/** The tiles of written examples, complete or parked. */
function Tiles({ entries, locale }: { entries: typeof newestFirst; locale: Locale }) {
  const t = useWords(locale)
  return entries.map((entry) => (
    <ExampleCard
      key={entry.id}
      title={exampleTitle(entry.id, locale)}
      href={routeHref({ locale, area: 'examples', id: entry.id })}
      thumbnail={thumbnailOf(entry.id)}
      state={
        isReady(entry)
          ? undefined
          : `${t('examples.partial')} — ${t('examples.waitsFor')} ${exampleMissing(entry.id, locale)}`
      }
    />
  ))
}

/** The Examples landing page. By default theme by theme: complete tiles, then clickable parked
 * ones, then a tile per example still to write, opening nothing. Or the written ones in one list,
 * the last added first. */
export function Examples({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  const [order, setOrder] = useState(lastOrder)
  return (
    <DocPage
      data-examples
      title={t('nav.examples')}
      lead={t('examples.lead')}
      inlineActions
      stickyHeader
      actions={
        <div className="flex w-full gap-3 sm:w-auto">
          <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
            <Select
              aria-label={t('examples.order')}
              value={order}
              onChange={(event) => {
                lastOrder = event.target.value as Order
                setOrder(lastOrder)
                // From the middle of a list, the first tiles of the other order would stay unseen.
                document.getElementById('main-content')?.scrollTo({ top: 0, behavior: 'instant' })
              }}
            >
              <option value="default">{t('examples.orderDefault')}</option>
              <option value="newest">{t('examples.orderNewest')}</option>
            </Select>
          </div>
          {order === 'default' && (
            <JumpTo
              aria-label={t('examples.jumpTo')}
              placeholder={t('examples.jumpTo')}
              items={themedEntries.map(({ theme, ready, parked }) => ({
                id: themeAnchor(theme),
                label: themeTitle(theme, locale),
                count: ready.length + parked.length,
              }))}
            />
          )}
        </div>
      }
    >
      {order === 'newest' ? (
        <Grid dense>
          <Tiles entries={newestFirst} locale={locale} />
        </Grid>
      ) : (
        themedEntries.map(({ theme, ready, parked, coming }) => (
          <Section key={theme} id={themeAnchor(theme)} title={themeTitle(theme, locale)}>
            <Grid dense>
              <Tiles entries={[...ready, ...parked]} locale={locale} />
              {coming.map(({ id }) => (
                <ComingCard
                  key={id}
                  title={exampleTitle(id, locale)}
                  label={t('examples.coming')}
                />
              ))}
            </Grid>
          </Section>
        ))
      )}
    </DocPage>
  )
}
