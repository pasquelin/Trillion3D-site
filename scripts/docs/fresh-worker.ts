import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

/** What the main thread asks a worker of `freshWorker`, and what it answers. */
type Asked = { id: number; name: string; args: unknown[] }
type Answered = { id: number } & ({ value: unknown } | { error: string })

/** The `workerData` of a worker of `freshWorker`: the module it imports. */
type FreshWork = { freshModule?: string }

/**
 * A worker that imports `module` in a module cache of its own and calls its exported functions by
 * name, each call's arguments and value copied across. Node never forgets a module it imported: a
 * long-lived builder (`docs:dev`) that imported the build's modules once kept that copy, and built
 * with it after the file changed; one that imported them again on every build kept every copy,
 * until its heap ran out. The worker is closed with its build, and every module it imported with
 * it: each build reads the sources as they are, and none is kept after.
 */
export function freshWorker(module: URL) {
  const worker = new Worker(new URL(import.meta.url), {
    workerData: { freshModule: module.href } satisfies FreshWork,
  })
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >()
  let next = 0
  let failure: Error | undefined
  const fail = (error: Error) => {
    failure = error
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
  }
  worker.on('message', (answer: Answered) => {
    const asked = pending.get(answer.id)
    pending.delete(answer.id)
    if ('value' in answer) asked?.resolve(answer.value)
    else asked?.reject(new Error(answer.error))
  })
  worker.on('error', fail)
  worker.on('exit', (code) => fail(new Error(`The worker of ${module.href} exited with ${code}`)))
  return {
    call: <T>(name: string, ...args: unknown[]) =>
      new Promise<T>((resolve, reject) => {
        if (failure) return reject(failure)
        const id = next++
        pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
        worker.postMessage({ id, name, args } satisfies Asked)
      }),
    close: () => worker.terminate(),
  }
}

/** `name` of `module` called once, with `args`, in a `freshWorker` closed with the call. */
export async function callAfresh<T>(module: URL, name: string, ...args: unknown[]) {
  const worker = freshWorker(module)
  try {
    return await worker.call<T>(name, ...args)
  } finally {
    await worker.close()
  }
}

// The worker of `freshWorker`: its module imported, each function asked called, its value sent
// back. No top-level `await`: the module imported most often imports this one, still loading.
if (!isMainThread && (workerData as FreshWork | undefined)?.freshModule) {
  const loaded = import((workerData as Required<FreshWork>).freshModule) as Promise<
    Record<string, (...args: unknown[]) => unknown>
  >
  parentPort!.on('message', ({ id, name, args }: Asked) => {
    loaded
      .then((exports) => exports[name](...args))
      .then(
        (value) => parentPort!.postMessage({ id, value } satisfies Answered),
        (error: unknown) =>
          parentPort!.postMessage({
            id,
            error: String((error as Error)?.stack ?? error),
          } satisfies Answered),
      )
  })
}
