/** Where a part keeps its value, for the bundle to find (`scripts/docs/inline-modules.ts`). */
const PART = Symbol.for('trillion3d.inline-part')

/** A value read on demand, as a dynamic import gives a module: its value is `default`. */
export type LazyPart<T> = () => Promise<{ default: T }>

/**
 * `value` read on demand. A `.inline.ts` module's export holds parts where the bundle should
 * leave a value out: the bundle writes each part as a module of its own, a chunk fetched the
 * first time it is read, and the part as the `import()` that fetches it. Read in Node, outside a
 * bundle, a part gives its value at once.
 */
export const lazyPart = <T>(value: T): LazyPart<T> =>
  Object.assign(() => Promise.resolve({ default: value }), { [PART]: value })

/** The value `candidate` holds when it is a part. */
export const partValue = (candidate: unknown): { value: unknown } | undefined =>
  typeof candidate === 'function' && PART in candidate
    ? { value: (candidate as { [PART]: unknown })[PART] }
    : undefined
