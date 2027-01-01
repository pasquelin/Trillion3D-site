import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { layout, writeGround } from './island-world.ts'

interface Gltf {
  nodes: { name?: string; mesh?: number }[]
  meshes: {
    primitives: { attributes: { POSITION: number }; indices: number; material: number }[]
  }[]
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[]
  bufferViews: { byteOffset?: number }[]
}

/** The ground's triangles, `[ax, az, bx, bz, cx, cz, material]` each. */
async function groundTriangles(directory: string) {
  const gltf = JSON.parse(await readFile(join(directory, 'models/island.gltf'), 'utf8')) as Gltf
  const { buffer, byteOffset } = await readFile(join(directory, 'models/island.bin'))
  const start = (accessor: number) => {
    const { bufferView, byteOffset: own = 0 } = gltf.accessors[accessor]
    return byteOffset + (gltf.bufferViews[bufferView].byteOffset ?? 0) + own
  }
  return gltf.nodes
    .filter(({ name, mesh }) => mesh !== undefined && !name?.startsWith('road'))
    .flatMap(({ mesh }) => gltf.meshes[mesh!].primitives)
    .flatMap(({ attributes, indices, material }) => {
      const view = new DataView(buffer),
        { componentType, count } = gltf.accessors[indices],
        wide = componentType === 5125
      const [position, index] = [start(attributes.POSITION), start(indices)]
      const point = (k: number) => {
        const vertex = wide
          ? view.getUint32(index + 4 * k, true)
          : view.getUint16(index + 2 * k, true)
        return [0, 8].map((axis) => view.getFloat32(position + 12 * vertex + axis, true))
      }
      return Array.from({ length: count / 3 }, (_, t) => [
        ...point(3 * t),
        ...point(3 * t + 1),
        ...point(3 * t + 2),
        material,
      ])
    })
}

test('a field is the ground itself in its crop: one surface, nothing for the ground to pierce', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'island-'))
  t.after(() => rm(directory, { recursive: true }))
  const { fields, roads } = layout()
  await writeGround(directory, fields, roads)
  const triangles = await groundTriangles(directory)
  /** The materials of the surfaces over `(x, z)`. */
  const over = (x: number, z: number) =>
    triangles
      .filter(([ax, az, bx, bz, cx, cz]) => {
        const sides = [
          (bx - ax) * (z - az) - (bz - az) * (x - ax),
          (cx - bx) * (z - bz) - (cz - bz) * (x - bx),
          (ax - cx) * (z - cz) - (az - cz) * (x - cx),
        ]
        return sides.every((side) => side > 0) || sides.every((side) => side < 0)
      })
      .map((triangle) => triangle[6])
  assert.ok(fields.length > 40)
  for (const [k, { at, half, angle, crop }] of fields.entries()) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)]
    // Off the grid's lines, and 3 m inside the corners, which a 4 m grid rounds.
    for (const [a, b] of [
      [0.013, 0.017],
      [0.71, -0.013],
      [-0.7, 0.69],
    ]) {
      const [u, v] = [a * (half[0] - 3), b * (half[1] - 3)],
        [x, z] = [at[0] + u * c + v * s, at[1] - u * s + v * c]
      const first = fields.find((field) => {
        const [dx, dz] = [x - field.at[0], z - field.at[1]],
          [fc, fs] = [Math.cos(field.angle), Math.sin(field.angle)]
        return (
          Math.abs(dx * fc - dz * fs) < field.half[0] && Math.abs(dx * fs + dz * fc) < field.half[1]
        )
      })
      assert.deepEqual(over(x, z), [first?.crop ?? crop], `field ${k + 1} at ${x}, ${z}`)
    }
  }
})
