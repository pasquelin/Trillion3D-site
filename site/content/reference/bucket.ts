/** How many parts each language's reference pages are shared among (`reference.inline.ts`). */
export const BUCKETS = 64

/** The part of a language's reference that holds the page of entry `id`: a hash of the id, the
 *  same in the build that writes the parts and in the browser that reads one. */
export function bucketOf(id: string): number {
  let hash = 0x811c9dc5
  for (let at = 0; at < id.length; at++) hash = Math.imul(hash ^ id.charCodeAt(at), 0x01000193)
  return (hash >>> 0) % BUCKETS
}
