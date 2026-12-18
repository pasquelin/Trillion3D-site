// The one maths form the site uses that the engine's maths core does not publish: the site's own,
// written once here.

/** Brings the vector at `at` to unit length by division, in place and returned: each component is
 *  divided by `length`, which the caller measures (the documents whose published bits hold the
 *  quotient). */
export function divideVector3<T extends { [index: number]: number }>(
  v: T,
  at: number,
  length: number,
) {
  v[at] /= length
  v[at + 1] /= length
  v[at + 2] /= length
  return v
}
