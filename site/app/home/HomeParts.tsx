import type { ReactNode } from 'react'
import type { Locale } from '../../content/locale.ts'
import { examplePlaceholder, exampleTitle, thumbnailOf, thumbnailSet } from '../examples/list.ts'
import { useWords } from '../i18n.ts'
import { routeHref } from '../portal/routes.ts'
import { RENDER_SIZE } from '../ui/Mosaic.tsx'
import { showFallbackImage } from '../ui/Thumbnail.tsx'

interface PictureProps {
  /** The example whose capture it is. */
  id: string
  alt: string
  /** The picture's share of the screen, for `srcset`. */
  sizes: string
  /** The page's largest picture, loaded at once; every other one loads when it scrolls near. */
  first?: boolean
  /** Fills the box it stands in, whatever its shape, instead of keeping the render's 16:10. */
  fill?: boolean
  className?: string
}

/** What a picture still on its way shows: a soft light that sweeps across its room, still for a
 *  reader who asks for less motion; once it has come, it fades in and the sweep stops. */
const WAITING =
  'bg-[linear-gradient(110deg,var(--color-base-300)_35%,var(--color-base-200)_50%,var(--color-base-300)_65%)] bg-[length:200%_100%] motion-safe:animate-shimmer'
const ARRIVED = ['motion-safe:animate-appear', 'bg-none']

/** How far ahead of the reader a lazy picture starts loading. */
const AHEAD = '1200px 0px'
let approach: IntersectionObserver | undefined

/** The pictures coming near, watched in the page's scrolling column: a browser's own lazy loading
 *  counts its distance from the window, not from that column, and so loads a picture only once it
 *  shows. Each starts loading a screen or so before it is reached. */
function watchApproach(image: HTMLImageElement) {
  approach ??= new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue
        approach!.unobserve(target)
        ;(target as HTMLImageElement).loading = 'eager'
      }
    },
    { root: document.getElementById('main-content'), rootMargin: AHEAD },
  )
  approach.observe(image)
}

/** Hands a picture still loading to its arrival: it loads ahead of the reader, then the sweep
 *  gives way to a fade-in. One already there when the page wakes stops sweeping at once. */
function watchArrival(image: HTMLImageElement | null): (() => void) | undefined {
  if (!image) return
  if (image.complete) {
    image.classList.remove('motion-safe:animate-shimmer')
    return
  }
  image.addEventListener(
    'load',
    () => {
      image.classList.remove('motion-safe:animate-shimmer')
      image.classList.add(...ARRIVED)
    },
    { once: true },
  )
  if (image.loading !== 'lazy') return
  watchApproach(image)
  // A picture that leaves the page is no longer watched.
  return () => approach?.unobserve(image)
}

/** An example's captured render at 16:10, its room kept before it loads. */
export function Picture({
  id,
  alt,
  sizes,
  first = false,
  fill = false,
  className = '',
}: PictureProps) {
  const src = thumbnailOf(id)
  return (
    <img
      ref={watchArrival}
      className={`${fill ? 'h-full' : 'aspect-[16/10]'} w-full object-cover ${WAITING} ${className}`}
      src={src}
      srcSet={thumbnailSet(src)}
      sizes={sizes}
      width={RENDER_SIZE.width}
      height={RENDER_SIZE.height}
      alt={alt}
      loading={first ? 'eager' : 'lazy'}
      fetchPriority={first ? 'high' : 'auto'}
      decoding={first ? 'sync' : 'async'}
      onError={(event) => showFallbackImage(event.currentTarget, examplePlaceholder)}
    />
  )
}

/** A card that answers the pointer without moving: an outline of the accent colour. */
export const HOVER_RING = 'transition-shadow duration-300 hover:ring-2 hover:ring-primary'

/** A picture in a card that grows a little as the pointer comes, still for a reader who asks for
 *  less motion. */
export const HOVER_ZOOM =
  'transition-transform duration-500 group-hover:scale-105 motion-reduce:group-hover:scale-100'

interface ExampleTileProps {
  id: string
  locale: Locale
  sizes: string
  /** Fills its grid cell, whatever its shape, instead of keeping the render's 16:10. */
  fill?: boolean
  /** The width from which the title reads larger. */
  captionClass: string
}

/** An example's picture that opens its page, its title over the bottom of it. */
export function ExampleTile({ id, locale, sizes, fill, captionClass }: ExampleTileProps) {
  const t = useWords(locale)
  const title = exampleTitle(id, locale)
  return (
    <a
      className={`group relative block h-full min-w-0 overflow-hidden rounded-box bg-base-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${HOVER_RING}`}
      href={routeHref({ locale, area: 'examples', id })}
    >
      <Picture
        id={id}
        alt={t('seo.imageAlt', { title })}
        sizes={sizes}
        fill={fill}
        className={`h-full ${HOVER_ZOOM}`}
      />
      <span
        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-(--caption)/90 via-(--caption)/60 to-transparent px-3 pt-10 pb-2 text-sm font-semibold text-(--caption-ink) ${captionClass}`}
      >
        <span className="line-clamp-2">{title}</span>
      </span>
    </a>
  )
}

interface PartProps {
  /** The heading's id, which names the section. */
  id: string
  title: ReactNode
  lead?: ReactNode
  /** The section's way further, centred under its body (`MoreLink`). */
  action?: ReactNode
  children: ReactNode
}

/** A part of the home: its heading and one or two short sentences, what it shows,
 *  then where it leads. */
export function Part({ id, title, lead, action, children }: PartProps) {
  return (
    <section className="grid min-w-0 grid-cols-1 gap-4 @xl:gap-6" aria-labelledby={id}>
      <div className="grid justify-items-start gap-2 @xl:gap-3">
        <h2
          id={id}
          className="text-heading text-fluid-heading leading-tight font-extrabold tracking-tight"
        >
          {title}
        </h2>
        {lead && <p className="text-fluid-body leading-relaxed">{lead}</p>}
      </div>
      {children}
      {action && <div className="flex justify-center">{action}</div>}
    </section>
  )
}

/** A section's way further, under its grid: an outlined pill of the accent colour, its arrow
 *  sliding toward where it leads as the pointer comes. */
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="group/more btn min-h-11 gap-2 rounded-full whitespace-nowrap border-2 border-primary bg-transparent px-6 text-primary hover:bg-primary hover:text-primary-content @3xl:btn-lg @3xl:px-8"
    >
      {children}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5 transition-transform duration-300 group-hover/more:translate-x-1 motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover/more:-translate-x-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </svg>
    </a>
  )
}
