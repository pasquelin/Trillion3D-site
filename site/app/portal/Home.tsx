import { useWords } from '../i18n.ts'
import type { Locale } from '../../content/locale.ts'
import { exampleTitle, mosaicEntries, thumbnailOf } from '../examples/list.ts'
import { DocPage, SITE_NAME } from '../layout/DocPage.tsx'
import { Alert } from '../ui/Alert.tsx'
import { Badge } from '../ui/Badge.tsx'
import { Actions, LinkButton } from '../ui/Button.tsx'
import { Card } from '../ui/Card.tsx'
import { Mosaic } from '../ui/Mosaic.tsx'
import { Paragraph } from '../ui/Text.tsx'
import { EDITOR_URL, routeHref } from './routes.ts'

/** The home is the gallery: the title and where to start (the course, the reference) on one row,
 * then the scene editor, the web one to open and the desktop one to come, then every ready example
 * as a picture that opens it — the flagships large. */
export function Home({ locale }: { locale: Locale }) {
  const t = useWords(locale)
  return (
    <DocPage
      title={SITE_NAME}
      lead={t('home.title')}
      inlineActions
      actions={
        <>
          <LinkButton
            variant="primary"
            href={routeHref({ locale, area: 'learn', id: 'create-a-world' })}
          >
            {t('home.start')}
          </LinkButton>
          <LinkButton variant="outline" href={routeHref({ locale, area: 'api', id: '' })}>
            {t('nav.api')}
          </LinkButton>
        </>
      }
    >
      <Card title={t('home.webEditor.title')}>
        <Paragraph>{t('home.webEditor.text')}</Paragraph>
        <Actions>
          <LinkButton variant="primary" href={EDITOR_URL}>
            {t('home.webEditor.open')}
          </LinkButton>
        </Actions>
        <Alert>
          <Badge size="sm">{t('home.desktopEditor.badge')}</Badge>
          <span>{t('home.desktopEditor.text')}</span>
        </Alert>
      </Card>
      <Mosaic
        tiles={mosaicEntries.map(({ entry, large }) => ({
          id: entry.id,
          href: routeHref({ locale, area: 'examples', id: entry.id }),
          src: thumbnailOf(entry.id),
          label: exampleTitle(entry.id, locale),
          alt: t('seo.imageAlt', { title: exampleTitle(entry.id, locale) }),
          large,
        }))}
      />
    </DocPage>
  )
}
