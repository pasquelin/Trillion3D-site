import { Fragment, type ReactNode } from 'react'

interface TableProps {
  children: ReactNode
  label?: string
  wide?: boolean
  /** Small type, unstriped, as wide as its figures rather than its column: a matrix, a short
   *  grid. */
  compact?: boolean
  className?: string
}

/** Column heads a little stronger than DaisyUI's (60 % of the text colour, 4.1:1 on a striped
 *  row): 4.5:1 at least, the contrast small text needs (WCAG 1.4.3). */
const HEAD = '[&_thead]:text-base-content/80'

/** Shared, horizontally scrollable DaisyUI table; striping is consistent across the site. */
export function Table({
  children,
  label,
  wide = false,
  compact = false,
  className = '',
}: TableProps) {
  if (compact) {
    return (
      <div className="overflow-x-auto">
        <table className={`table table-xs w-auto ${HEAD}`}>{children}</table>
      </div>
    )
  }
  return (
    <div
      className="min-w-0 max-w-full overflow-x-auto"
      role={label ? 'region' : undefined}
      aria-label={label}
      tabIndex={label ? 0 : undefined}
    >
      <table
        className={`table table-zebra w-full tabular-nums ${HEAD} [&_small]:block [&_small]:text-base-content/70 ${wide ? '[&_th]:min-w-56 [&_td]:min-w-56 [&_td]:max-w-96 [&_td]:break-words [&_th]:whitespace-normal' : ''} ${className}`}
      >
        {children}
      </table>
    </div>
  )
}

/** A field's name, which may only break after one of its dots or between the words of a
 *  camel-cased part: `options.hiz.hizTrace?` keeps each of its words whole, and its column stays
 *  as narrow as its longest word rather than its longest path, which would push what the field
 *  does out of sight. Some options are named in a dozen words, wider than a phone. */
function FieldName({ name }: { name: string }) {
  // A method's name carries its parameters' types, which can run long too.
  if (name.length > LONG_TYPE) return <LongCode text={name} />
  // A name has no space: the line may break only at a <wbr>, after each dot and before each
  // capital that follows a small letter.
  return name.split('.').map((part, index) => (
    <Fragment key={index}>
      {index > 0 && '.'}
      {index > 0 && <wbr />}
      {part.split(/(?<=[a-z0-9])(?=[A-Z])/).map((word, at) => (
        <Fragment key={at}>
          {at > 0 && <wbr />}
          {word}
        </Fragment>
      ))}
    </Fragment>
  ))
}

/** A type or a name past this many characters scrolls in a box of its own, whole, rather than
 *  filling the page: some anonymous shapes are spelt out over thousands of characters. */
export const LONG_TYPE = 600

/** `text` whole, in a box that scrolls past a few lines. */
export function LongCode({ text }: { text: string }) {
  return (
    // Focusable, so a keyboard can scroll it too.
    <code tabIndex={0} className="block max-h-48 overflow-y-auto whitespace-pre-wrap">
      {text}
    </code>
  )
}

/** A table of named fields — a parameter, a member, a value — under its column heads: the name
 * in code on one line, then what the other columns say of it. */
export function FieldTable({
  head,
  rows,
}: {
  head: string[]
  rows: { key: string; cells: ReactNode[] }[]
}) {
  return (
    <Table>
      <thead>
        <tr>
          {head.map((title) => (
            <th key={title}>{title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {row.cells.map((cell, index) => (
              <td
                key={index}
                className={
                  index === 0
                    ? 'align-top font-mono font-semibold'
                    : index === row.cells.length - 1
                      ? 'align-top min-w-64'
                      : 'align-top [overflow-wrap:anywhere]'
                }
              >
                {index === 0 && typeof cell === 'string' ? <FieldName name={cell} /> : cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  )
}
