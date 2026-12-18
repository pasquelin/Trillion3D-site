import { readdirSync } from 'node:fs'

// A capture being written, `.<id>.taken.png` (`scripts/docs/examples-thumbnails.ts`), is none.
const FILES = readdirSync(new URL('../../assets/examples/thumbnails/', import.meta.url)).filter(
  (file) => !file.startsWith('.'),
)

/** Captures present in the static thumbnail folder when the portal is built. */
export const EXAMPLE_THUMBNAILS = FILES.filter((file) => file.endsWith('.png')).map((file) =>
  file.slice(0, -'.png'.length),
)

/** The captures with both their WebP copies beside them (`scripts/docs/examples-thumbnails.ts`): one
 *  captured on another branch without it still shows, in PNG. */
export const WEBP_THUMBNAILS = FILES.filter(
  (file) => file.endsWith('.webp') && FILES.includes(file.replace(/\.webp$/, '-400.webp')),
).map((file) => file.slice(0, -'.webp'.length))
