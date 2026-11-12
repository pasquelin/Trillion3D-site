import { SceneGltf } from './gltf-scene.ts'
import { spruce } from './forest.ts'

/**
 * `a-forest-of-one-tree`: the valley's spruce (`forest.ts`) alone, its foot at the origin, in
 * daylight colours — one compiled model of two meshes, its bark and its needles, that the page
 * draws tens of thousands of times as one object (`object.instances`). The spruce is not
 * spatially loaded (`spatiallyLoaded: false`): left to the default, the compile places so small a
 * model in one partition cell, and a mesh a cell places keeps its file's material, where the page
 * dresses every copy in a swaying one (`setMaterial`).
 */
export async function writeOneTree(directory: string) {
  const gltf = new SceneGltf()
  // Base colours are linear, as glTF stores them: a dark bark and dark needles, as a spruce's are.
  const bark = gltf.material('bark', [0.09, 0.06, 0.04], { roughness: 0.95 }),
    needles = gltf.material('needles', [0.035, 0.085, 0.04], { roughness: 0.85 })
  const { trunk, tiers } = spruce()
  const mesh = gltf.mesh('spruce', [
    [trunk, bark],
    [tiers, needles],
  ])
  gltf.node({ name: 'spruce', mesh, extras: { spatiallyLoaded: false } }, true)
  await gltf.write(directory, 'spruce')
}
