/**
 * The native compiler as the site's tools run it: the scene caches, the example scenes and the
 * gallery recipes. One executable rule — the engine SDK's own (`currentCompilerExecutable`:
 * `TRILLION3D_COMPILER_BIN`, else the release build of the engine under `.engine/`, made by
 * `pnpm run build:native` and refused while older than its sources) — and one triangle budget for
 * every full cache, the engine's.
 */
import { spawnSync, type StdioOptions } from 'node:child_process'
import { existsSync } from 'node:fs'
import { currentCompilerExecutable } from '#engine/packages/sdk-node/src/compiler/executable.mts'
import {
  DEFAULT_RAM_BUDGET_MB,
  HLOD_OPTION,
} from '#engine/packages/sdk-core/src/contracts/compilerAbi.ts'
import {
  type HlodOptions,
  resolveHlod,
} from '#engine/packages/sdk-core/src/contracts/hlodOptions.ts'
import {
  materialJob,
  type MaterialsOption,
  type ResponsiveOption,
  type TemporalAntialiasingOption,
} from '#engine/packages/sdk-core/src/contracts/materialOptions.ts'
import {
  hairGroupsJob,
  type HairGroupsOption,
} from '#engine/packages/sdk-core/src/contracts/hairGroupsOptions.ts'
import type { LightmapBakeOption } from '#engine/packages/sdk-core/src/contracts/lightmapBakeAbi.ts'
import { lightmapBakeJob } from '#engine/packages/sdk-core/src/contracts/lightmapBakeOptions.ts'
import {
  partitionFlags,
  type PartitionJobOptions,
} from '#engine/packages/sdk-core/src/contracts/partitionOptions.ts'

/** The triangle budget of a `full` cache, the one every published and measured scene uses. */
export const TRIANGLE_BUDGET = '150000'

/** The compiler a cook runs; a cook asks first, so a stale build is refused before it writes. */
export const nativeCompiler = () => currentCompilerExecutable()

/** The compiler a cook runs, refused when it is not built. */
export function requireNativeCompiler(): void {
  const compiler = nativeCompiler()
  if (!existsSync(compiler))
    throw new Error(`native compiler absent: ${compiler} — run \`pnpm run build:native\``)
}

/** One `full` compile of `source` into `cache`, both relative to `cwd`. */
export interface FullCompile {
  cwd: string
  source: string
  /** Where the cache is written: `cache` beside the source by default. */
  cache?: string
  /** Prefix of the resource URLs the cache records; relative by default, since a cache that
   *  names the machine it was built on cannot be published. */
  resourceBase?: string
  threads?: number
  /** The job's RAM budget, in MB: what its HLOD admits its actors on, beside everything the
   *  process holds. @defaultValue {@link DEFAULT_RAM_BUDGET_MB} */
  ramMb?: number
  simplification?: 'none' | 'qem-endpoints'
  /** The HLOD, either form (`resolveHlod`); none when left out. */
  hlod?: HlodOptions
  /** The scene's temporal anti-aliasing level (`resolveTemporalAntialiasing`); none when left
   *  out. */
  temporalAntialiasing?: TemporalAntialiasingOption
  /** The objects whose materials keep a responsive temporal history (`resolveResponsive`); none
   *  when left out. */
  responsive?: ResponsiveOption
  /** Settings by material name (`resolveMaterials`); none when left out. */
  materials?: MaterialsOption
  /** The baked light volume the compiler bakes (`lightmapBakeJob`): `true` its defaults, or its
   *  settings; none when left out. */
  lightmapBake?: LightmapBakeOption
  /** The settings of the scene's groups of hairs, by number (`hairGroupsJob`); none when left
   *  out. */
  hairGroups?: HairGroupsOption
  /** The partition's scheme and grids (`partitionFlags`): its cells' size and loading range, or
   *  several named grids; the compiler's defaults when left out. */
  partition?: PartitionJobOptions
  stdio?: StdioOptions
  /** The compiler to run: the engine's by default (`nativeCompiler`). */
  executable?: string
}

/** Compiles one full cache with the native compiler; throws when it cannot start or fails. */
export function compileFullCache({
  cwd,
  source,
  cache = 'cache',
  resourceBase = '../../../../source/',
  threads = 2,
  ramMb = DEFAULT_RAM_BUDGET_MB,
  simplification = 'none',
  hlod,
  temporalAntialiasing,
  responsive,
  materials,
  lightmapBake,
  hairGroups,
  partition = {},
  stdio = 'inherit',
  executable = nativeCompiler(),
}: FullCompile) {
  const result = spawnSync(
    executable,
    [
      ...(hlod === undefined ? [] : [`${HLOD_OPTION}${JSON.stringify(resolveHlod(hlod))}`]),
      ...materialJob.flags({ temporalAntialiasing, responsive, materials }),
      ...lightmapBakeJob.flags({ lightmapBake }),
      ...hairGroupsJob.flags({ hairGroups }),
      ...partitionFlags(partition),
      source,
      cache,
      'full',
      TRIANGLE_BUDGET,
      String(threads),
      String(ramMb),
      resourceBase,
      simplification,
    ],
    { cwd, stdio },
  )
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(
      `The native compiler failed on ${source} (status ${result.status}, signal ${result.signal}).`,
    )
}
