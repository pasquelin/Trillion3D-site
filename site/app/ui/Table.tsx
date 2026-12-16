import type { ReactNode } from 'react'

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
                  index === 0 ? 'align-top font-mono font-semibold whitespace-nowrap' : 'align-top'
                }
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  )
}
