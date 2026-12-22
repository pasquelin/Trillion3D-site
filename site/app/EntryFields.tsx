import { useWords } from './i18n.ts'
import type { Locale } from '../content/locale.ts'
import type { PortalEntry, PortalParameter } from '../content/model.ts'
import { isFieldOf } from '../content/reference/sharedFields.ts'
import { FOLDED_FIELDS } from '../content/reference/sharedFields.inline.ts'
import { routeHref } from './portal/routes.ts'
import { Card } from './ui/Card.tsx'
import { Collapse } from './ui/Collapse.tsx'
import { Inline } from './ui/Prose.tsx'
import { FieldTable, LONG_TYPE, LongCode } from './ui/Table.tsx'
import { TextLink } from './ui/Text.tsx'

const code = (text: string | undefined) =>
  !text ? null : text.length > LONG_TYPE ? <LongCode text={text} /> : <code>{text}</code>

/** What a function takes: one row per parameter, its type, its default and what it does. The
 *  fields of a type another page spells out (`FOLDED_FIELDS`) are drawn when their fold is opened,
 *  the type linked to its own page. */
export function Parameters({ entry, locale }: { entry: PortalEntry; locale: Locale }) {
  const t = useWords(locale)
  if (!entry.parameters?.length) return null
  const parameters = entry.parameters
  const folded = parameters.filter(({ name }) => FOLDED_FIELDS[entry.id]?.includes(name))
  const table = (rows: PortalParameter[]) => (
    <FieldTable
      head={(['name', 'type', 'default', 'meaning'] as const).map((key) => t(`entry.${key}`))}
      rows={rows.map((row) => ({
        key: row.name,
        cells: [
          row.name,
          folded.includes(row) ? (
            <TextLink href={routeHref({ locale, area: 'api', id: row.type })}>
              {code(row.type)}
            </TextLink>
          ) : (
            code(row.type)
          ),
          code(row.default),
          <Inline key="meaning" text={row.desc} />,
        ],
      }))}
    />
  )
  return (
    <Card title={t('entry.parameters')}>
      {table(parameters.filter((row) => !folded.some(({ name }) => isFieldOf(name, row.name))))}
      {folded.map(({ name, type }) => (
        <Collapse
          key={name}
          title={
            <>
              {t('entry.parameters')} · <code>{type}</code>
            </>
          }
        >
          {() => table(parameters.filter((row) => isFieldOf(name, row.name)))}
        </Collapse>
      ))}
    </Card>
  )
}

/** What a function gives back: its type, and what it is. */
export function Returns({ entry, locale }: { entry: PortalEntry; locale: Locale }) {
  const t = useWords(locale)
  if (!entry.returns) return null
  return (
    <Card title={t('entry.returns')}>
      <p>
        {code(entry.returns.type)} — <Inline text={entry.returns.desc} />
      </p>
    </Card>
  )
}

/** What an object or a type holds: one row per member, and a written entry's own values. */
export function Members({ entry, locale }: { entry: PortalEntry; locale: Locale }) {
  const t = useWords(locale)
  const members = entry.members ?? []
  const values = entry.values ?? []
  if (!members.length && !values.length) return null
  const typed = members.length > 0
  return (
    <Card
      title={
        entry.valuesTitle ??
        t(typed ? 'entry.members' : entry.kind === 'Type' ? 'entry.values' : 'entry.arguments')
      }
    >
      <FieldTable
        head={(typed ? (['name', 'type', 'meaning'] as const) : (['name', 'meaning'] as const)).map(
          (key) => t(`entry.${key}`),
        )}
        rows={[
          ...members.map((row) => ({
            key: row.name,
            cells: [row.name, code(row.type), <Inline key="meaning" text={row.desc} />],
          })),
          ...values.map((row) => ({
            key: row.name,
            cells: typed
              ? [row.name, null, <Inline key="meaning" text={row.desc} />]
              : [row.name, <Inline key="meaning" text={row.desc} />],
          })),
        ]}
      />
    </Card>
  )
}
