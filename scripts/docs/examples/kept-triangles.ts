import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { appendSurfacesGltf } from './gltf.ts'
import type { GltfDocument } from './gltf-types.ts'
import { fromGeometry, merge } from './mesh.ts'

/**
 * The marble bust four times in a row, each copy a mesh of its own built with a smaller share of
 * the scan's triangles kept at its finest level (`keptTriangles`, read from the mesh's glTF
 * `extras`, `meshBuildOptions.ts`): the compiler builds each copy's whole DAG, then cuts its finest
 * detail away down to the coarsest cut holding more than that share, so the coarser levels a far
 * view draws stay the same and only the closest views lose detail. Each stands on a pedestal of
 * its own along a plaster gallery wall. The bust is the library's (`marble-bust`), its files
 * placed beside the scene (`LIBRARY_FILES`).
 */

/** The share of the scan's triangles each copy's finest level keeps, left to right. */
export const KEPT_SHARES = [1, 0.25, 0.06, 0.015] as const
/** The distance between two pedestals, metres. */
export const KEPT_SPACING = 0.9

/** The bust's mesh once per share, each with its `keptTriangles`, on pedestals along a wall. */
export async function writeKeptTriangles(models: string, directory: string) {
  const gltf: GltfDocument = JSON.parse(
    await readFile(resolve(models, 'marble-bust/marble_bust_01_1k.gltf'), 'utf8'),
  )
  const [bust] = gltf.meshes
  const [{ translation = [0, 0, 0] }] = gltf.nodes
  const at = (k: number) => (k - (KEPT_SHARES.length - 1) / 2) * KEPT_SPACING
  // The same primitives, accessors and material in every copy: only the build setting differs.
  gltf.meshes = KEPT_SHARES.map(
    (share) =>
      ({
        ...bust,
        name: `Marble bust, ${share * 100} % kept`,
        extras: { keptTriangles: share },
      }) as GltfDocument['meshes'][number],
  )
  gltf.nodes = KEPT_SHARES.map((share, k) => ({
    name: `Bust ${share * 100} %`,
    mesh: k,
    translation: [translation[0] + at(k), translation[1], translation[2]],
  }))
  gltf.scenes = [{ nodes: KEPT_SHARES.map((_, k) => k) }]
  gltf.scene = 0
  // Per material, boxes `x, y, z, width, height, depth`: the gallery's floor, its back wall and a
  // return wall at each end, four metres past the end busts, so a view along the row meets a wall
  // and never the void; the pedestals and their caps.
  const box = ([x, y, z, ...size]: readonly number[]) =>
    fromGeometry(geometry.box(size[0], size[1], size[2]).translate(x, y, z))
  const span = KEPT_SHARES.length * KEPT_SPACING + 8
  const gallery = merge([
    box([0, -1.15, 1, span, 0.3, 6]),
    box([0, 0.3, -1.85, span, 3.2, 0.3]),
    ...[-1, 1].map((end) => box([end * (span / 2 - 0.15), 0.3, 1, 0.3, 3.2, 6])),
  ])
  const pedestals = merge(
    KEPT_SHARES.flatMap((_, k) => [
      box([at(k), -0.5, 0, 0.42, 1, 0.42]),
      box([at(k), -0.02, 0, 0.5, 0.04, 0.5]),
    ]),
  )
  await appendSurfacesGltf(
    gltf,
    directory,
    'Pedestals and gallery',
    [
      ['Plaster gallery', [0.6, 0.56, 0.5, 1], 0, 0.85],
      ['Dark stone pedestal', [0.16, 0.15, 0.15, 1], 0, 0.5],
    ],
    [gallery, pedestals].entries(),
  )
}
