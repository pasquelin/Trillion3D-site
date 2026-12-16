import { examplePlaceholder, thumbnailSet } from '../examples/list.ts'
import { showFallbackImage } from './Thumbnail.tsx'

/** The size of an example's captured render (`scripts/docs/examples-thumbnails.ts`): the
 *  picture's room is kept before it loads. */
export const RENDER_SIZE = { width: 800, height: 500 }

interface Tile {
  id: string
  href: string
  src: string
  label: string
  /** What the picture shows, for an image search. */
  alt: string
  /** A flagship, twice as wide and twice as tall as the others. */
  large?: boolean
}

/** Pictures side by side at the renders' 16:10, each opening its page, its title at the bottom
 * over a dark gradient; a large tile spans two columns and two rows, the small ones fill the holes
 * around it. */
export function Mosaic({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="grid grid-flow-dense grid-cols-2 gap-1 md:grid-cols-4 xl:grid-cols-6">
      {tiles.map((tile, index) => (
        <a
          key={tile.id}
          className={`group relative aspect-[16/10] min-w-0 overflow-hidden rounded-field bg-base-300 ${tile.large ? 'col-span-2 row-span-2' : ''}`}
          href={tile.href}
          title={tile.label}
        >
          <img
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            src={tile.src}
            srcSet={thumbnailSet(tile.src)}
            // The tile's share of the screen: two columns, four from `md`, six from `xl`.
            sizes={
              tile.large
                ? '(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw'
                : '(min-width: 1280px) 17vw, (min-width: 768px) 25vw, 50vw'
            }
            // The renders' own size, their room kept before they load; the first, the page's
            // largest picture, loads at once.
            width={RENDER_SIZE.width}
            height={RENDER_SIZE.height}
            alt={tile.alt}
            onError={(event) => showFallbackImage(event.currentTarget, examplePlaceholder)}
            loading={index === 0 ? 'eager' : 'lazy'}
            fetchPriority={index === 0 ? 'high' : 'auto'}
          />
          <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 to-transparent px-3 pb-2 pt-8 text-sm font-medium text-white">
            <span className="line-clamp-2">{tile.label}</span>
          </span>
        </a>
      ))}
    </div>
  )
}
