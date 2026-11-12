import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { bufferPacker } from './gltf.ts'
import type { GltfDocument } from './gltf-types.ts'
import { snapped, solid, type Mesh } from './mesh.ts'
import { snap } from './random.ts'

/** Half the cushion's width, the height of its seam over the floor and the puff of its top over
 *  the seam, in metres; the squares of its grid a side, on the top and on the bottom. */
const HALF = 0.28,
  SEAM = 0.035,
  PUFF = 0.13,
  GRID = 48

/** How much a cushion's filling lifts a point of a face at `(u, v)`, both −1 to 1 across it: all
 *  of it in the middle, none at the seam, round near the seam as a filled cover is. */
const puff = (u: number, v: number) => ((1 - u * u) * (1 - v * v)) ** 0.45

/** Where a point at `(u, v)` of the cushion stands across the floor: each side drawn in at its
 *  middle by the seam, so the corners stand out as a cushion's do. */
const across = (u: number, v: number): [number, number] => [
  HALF * u * (1 - 0.07 * (1 - v * v)),
  HALF * v * (1 - 0.07 * (1 - u * u)),
]

/**
 * The cushion's two faces, each a grid of its own sewn to the other along the seam, so that the
 * seam stays a crease: the top puffed `PUFF` over the seam, the bottom resting on the floor at its
 * middle, `SEAM` under the seam. `top(u, v)` and `bottom(u, v)` give each point; the faces are
 * listed top first, row by row.
 */
function faces(
  top: (u: number, v: number) => [number, number, number],
  bottom: (u: number, v: number) => [number, number, number],
): Mesh {
  const positions: number[] = [],
    indices: number[] = []
  const row = GRID + 1
  for (const [face, place] of [top, bottom].entries()) {
    const first = positions.length / 3
    for (let j = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++)
        positions.push(...place((2 * i) / GRID - 1, (2 * j) / GRID - 1))
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        const a = first + j * row + i,
          b = a + 1,
          c = a + row + 1,
          d = a + row
        // The top seen from above and the bottom from below turn counter-clockwise.
        if (face === 0) indices.push(a, c, b, a, d, c)
        else indices.push(a, b, c, a, c, d)
      }
  }
  return solid(positions, indices)
}

/** The cushion at rest. */
const rest = () =>
  faces(
    (u, v) => {
      const [x, z] = across(u, v)
      return [x, SEAM + PUFF * puff(u, v), z]
    },
    (u, v) => {
      const [x, z] = across(u, v)
      return [x, SEAM * (1 - puff(u, v)), z]
    },
  )

/** Pressed in its middle by a hand: a round dent down to a third of its puff, the filling pushed
 *  out round it, the bottom left on the floor. */
const pressed = () =>
  faces(
    (u, v) => {
      const [x, z] = across(u, v),
        hand = Math.exp(-(u * u + v * v) / 0.3)
      return [x, SEAM + PUFF * puff(u, v) * (1 - 0.66 * hand + 0.16 * (1 - hand)), z]
    },
    (u, v) => {
      const [x, z] = across(u, v)
      return [x, SEAM * (1 - puff(u, v)), z]
    },
  )

/** Wrung: each point turned about the vertical by its height, the top's middle a third of a
 *  turn round its seam and the seam a little round the bottom, and the top pressed down a
 *  little as the cover tightens. */
const twisted = () => {
  const turned = (x: number, y: number, z: number): [number, number, number] => {
    const angle = 0.65 * (y / (SEAM + PUFF))
    return [x * Math.cos(angle) - z * Math.sin(angle), y, x * Math.sin(angle) + z * Math.cos(angle)]
  }
  return faces(
    (u, v) => {
      const [x, z] = across(u, v)
      return turned(x, SEAM + PUFF * puff(u, v) * 0.85, z)
    },
    (u, v) => {
      const [x, z] = across(u, v)
      return turned(x, SEAM * (1 - puff(u, v)), z)
    },
  )
}

/** What `target` moves each vertex of `base` by, its positions then its normals, on the grid. */
function offsets(base: Mesh, target: Mesh) {
  const difference = (to: number[], from: number[]) => to.map((value, k) => snap(value - from[k]))
  return {
    positions: difference(target.positions, base.positions),
    normals: difference(target.normals, base.normals),
  }
}

/** A weight's rise and fall over `[from, to]` seconds, eased in and out, none outside. */
const bump = (t: number, from: number, to: number) =>
  t <= from || t >= to ? 0 : Math.sin((Math.PI * (t - from)) / (to - from)) ** 2

/**
 * `cushion`: a velvet cushion of 56 cm, as one glTF mesh with two morph targets — `pressed`, a
 * hand's dent in its middle, and `twisted`, the cushion wrung about the vertical — each moving
 * its positions and its normals, and a clip of six seconds that moves the node's two weights
 * (`weights`): pressed and let go, wrung and let go, then both together. Every target leaves the
 * middle of the bottom where it rests, so a cushion morphed stays on what it stands on.
 */
export async function writeCushion(directory: string) {
  const base = snapped(rest())
  const targets = [pressed(), twisted()].map((target) => offsets(base, target))
  const pack = bufferPacker(0)
  const primitive = pack.primitive(base, 0, false)
  const morphs = targets.map(({ positions, normals }) => ({
    POSITION: pack.accessor(positions, 3),
    NORMAL: pack.accessor(normals, 3),
  }))
  const times: number[] = [],
    weights: number[] = []
  for (let k = 0; k <= 60; k++) {
    const t = k / 10
    times.push(t)
    weights.push(
      snap(bump(t, 0, 2) + 0.8 * bump(t, 4, 6)),
      snap(bump(t, 2, 4) + 0.8 * bump(t, 4, 6)),
    )
  }
  const input = pack.accessor(times, 1, 'key'),
    output = pack.accessor(weights, 1, 'key')
  const document: GltfDocument = {
    asset: { version: '2.0', generator: 'Trillion3D example writer', copyright: 'CC0 1.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Cushion', mesh: 0 }],
    meshes: [{ name: 'cushion', primitives: [{ ...primitive, targets: morphs }], weights: [0, 0] }],
    materials: [
      {
        name: 'Velvet',
        pbrMetallicRoughness: {
          baseColorFactor: [0.06, 0.2, 0.22, 1],
          metallicFactor: 0,
          roughnessFactor: 0.8,
        },
        // Velvet's pile catches the light at grazing angles: a sheen of its own colour.
        extensions: {
          KHR_materials_sheen: { sheenColorFactor: [0.45, 0.72, 0.7], sheenRoughnessFactor: 0.4 },
        },
      },
    ],
    extensionsUsed: ['KHR_materials_sheen'],
    animations: [
      {
        name: 'press and wring',
        channels: [{ sampler: 0, target: { node: 0, path: 'weights' } }],
        samplers: [{ input, output, interpolation: 'LINEAR' }],
      },
    ],
    buffers: [{ uri: 'cushion.bin', byteLength: pack.byteLength() }],
    bufferViews: pack.views,
    accessors: pack.accessors,
  }
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'cushion.bin'), Buffer.concat(pack.chunks))
  await writeFile(resolve(directory, 'cushion.gltf'), JSON.stringify(document))
}
