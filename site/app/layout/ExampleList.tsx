import { Thumbnail } from '../ui/Thumbnail.tsx'
import { examplePlaceholder } from '../examples/list.ts'

interface ExampleLink {
  key: string
  label: string
  href: string
  thumbnail: string
  active: boolean
}

export interface ExampleGroup {
  id: string
  title: string
  items: ExampleLink[]
}

/** The Examples sidebar's list: theme by theme, one card per example — its render the width of
 * the sidebar, its title under it on at most two lines, the current one outlined. A theme's
 * title names its list and is no heading: the page's own title, in the main area after the
 * sidebar, is the document's first. */
export function ExampleList({ groups }: { groups: ExampleGroup[] }) {
  return (
    <div className="grid grid-cols-1 gap-6">
      {groups.map((group) => (
        <div key={group.id} className="grid grid-cols-1 gap-3">
          <p
            id={`example-theme-${group.id}`}
            className="text-xs font-bold uppercase tracking-widest opacity-80"
          >
            {group.title}
          </p>
          <ul aria-labelledby={`example-theme-${group.id}`} className="grid grid-cols-1 gap-3">
            {group.items.map((item) => (
              <li key={item.key}>
                <Thumbnail
                  href={item.href}
                  src={item.thumbnail}
                  fallbackSrc={examplePlaceholder}
                  label={item.label}
                  active={item.active}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
