/** What `load` gives for `key`, asked for once and kept in `cache`; asked for again after a
 *  failure. */
export function once<K, T>(cache: Map<K, Promise<T>>, key: K, load: () => Promise<T>): Promise<T> {
  let value = cache.get(key)
  if (!value) {
    value = load()
    value.catch(() => cache.delete(key))
    cache.set(key, value)
  }
  return value
}
