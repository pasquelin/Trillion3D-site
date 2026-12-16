import type { SyntheticEvent } from 'react'
import { thumbnailSet } from '../examples/list.ts'
import { RENDER_SIZE } from './Mosaic.tsx'

interface ThumbnailProps {
  href: string
  src: string
  label: string
  fallbackSrc?: string
  /** The page the reader is on: outlined, and named current. */
  active?: boolean
}

/** Replaces a picture that does not show: a WebP capture by its PNG, for a browser that reads no
 *  WebP, then a missing capture by the shared placeholder, whose own failure is left inert. Its
 *  other widths go with it, since a browser picks from `srcset` before it reads `src`. */
export function showFallbackImage(
  image: Pick<HTMLImageElement, 'getAttribute' | 'removeAttribute' | 'src'>,
  fallbackSrc: string,
) {
  const src = image.getAttribute('src')
  if (src === fallbackSrc) return
  image.removeAttribute('srcset')
  image.removeAttribute('sizes')
  image.src = src?.endsWith('.webp') ? `${src.slice(0, -'.webp'.length)}.png` : fallbackSrc
}

/** A render the width of its column at 16:10, loaded when it scrolls near; its size given, as
 *  the mosaic's, so the page holds its place before the picture comes. */
function Cover({ src, fallbackSrc }: { src: string; fallbackSrc?: string }) {
  const fallback = fallbackSrc
    ? {
        onError: (event: SyntheticEvent<HTMLImageElement>) =>
          showFallbackImage(event.currentTarget, fallbackSrc),
      }
    : {}
  return (
    <img
      className="aspect-[16/10] w-full rounded-lg bg-base-300 object-cover"
      src={src}
      srcSet={thumbnailSet(src)}
      // The sidebar's column, 18rem.
      sizes="288px"
      width={RENDER_SIZE.width}
      height={RENDER_SIZE.height}
      alt=""
      loading="lazy"
      {...fallback}
    />
  )
}

/** A picture that opens a page: the render the width of its column, its title under it on at most
 * two lines. */
export function Thumbnail({ href, src, label, fallbackSrc, active = false }: ThumbnailProps) {
  return (
    <a
      className={`grid gap-2 rounded-box p-2 hover:bg-base-300 ${active ? 'bg-base-300 ring-2 ring-primary' : ''}`}
      href={href}
      title={label}
      aria-current={active ? 'page' : undefined}
    >
      <Cover src={src} fallbackSrc={fallbackSrc} />
      <span className="line-clamp-2 text-sm font-medium">{label}</span>
    </a>
  )
}
