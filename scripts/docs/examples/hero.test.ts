// Hero's two ways up from the floor, worked out in memory on the library's model and played as
// the engine plays a clip — each joint's turn along the shorter arc between two keys, each place
// along a line — on that model's skeleton: no joint goes under the floor, nor lower than its part
// stands resting on it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import {
  multiplyQuaternion,
  normalizeQuaternion,
  rotateByQuaternion,
  slerpQuaternion,
} from '#engine/packages/math/src/quaternion/quaternion.ts'
import type { GltfDocument } from './gltf-types.ts'
import { floorClearances, heroClips } from './hero.ts'
import { MODEL_LIBRARY } from './library.ts'

const gltf: GltfDocument = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../..', MODEL_LIBRARY, 'hero/hero.gltf'), 'utf8'),
)
const clearances = floorClearances(gltf)
const { clips } = heroClips(gltf)
const parents = new Map<number, number>()
gltf.nodes.forEach((node, at) => node.children?.forEach((child) => parents.set(child, at)))
const joints = gltf.skins![0].joints

/** How often the clips are sampled: four times the rate they are keyed at, at least, so between
 *  their keys. */
const SAMPLES_A_SECOND = 120
/** How far under its height a joint may dip between two keys, in metres: the arcs the engine
 *  plays between them, a few millimetres off the keys' own path. */
const TOLERANCE = 0.005

/** `values`, `size` numbers a key at `times`, at `time`: a turn along the shorter arc, else along
 *  a line. */
function sampled(times: readonly number[], values: readonly number[], size: number, time: number) {
  let key = 0
  while (key < times.length - 2 && times[key + 1] <= time) key++
  const span = times[key + 1] - times[key],
    share = span > 0 ? Math.min(1, Math.max(0, (time - times[key]) / span)) : 0
  if (size === 4) {
    // The slerp writes its turn into the buffer and returns whether the arc was a line.
    const turn = new Float64Array(4)
    slerpQuaternion(turn, values, 4 * key, values, 4 * (key + 1), share)
    return normalizeQuaternion(turn)
  }
  return Float64Array.from({ length: size }, (_, k) => {
    const from = values[size * key + k]
    return from + (values[size * (key + 1) + k] - from) * share
  })
}

/** The height of each node over the floor in `clip` at `time`, by its index. */
function heightsAt({ times, tracks }: (typeof clips)[number], time: number) {
  const turns = new Map<number, ArrayLike<number>>(),
    places = new Map<number, ArrayLike<number>>()
  for (const [node, path, values] of tracks)
    (path === 'rotation' ? turns : places).set(
      node,
      sampled(times, values, path === 'rotation' ? 4 : 3, time),
    )
  const placed = new Map<number, { turn: Float64Array; at: number[] }>()
  const place = (at: number): { turn: Float64Array; at: number[] } => {
    const known = placed.get(at)
    if (known) return known
    const node = gltf.nodes[at]
    const turn = turns.get(at) ?? node.rotation ?? [0, 0, 0, 1],
      offset = places.get(at) ?? node.translation ?? [0, 0, 0]
    const up = parents.get(at)
    let result
    if (up === undefined) result = { turn: Float64Array.from(turn), at: Array.from(offset) }
    else {
      const parent = place(up)
      const shift = rotateByQuaternion(
        new Float64Array(3),
        parent.turn,
        offset[0],
        offset[1],
        offset[2],
      )
      result = {
        turn: multiplyQuaternion(new Float64Array(4), parent.turn, turn),
        at: [0, 1, 2].map((k) => parent.at[k] + shift[k]),
      }
    }
    placed.set(at, result)
    return result
  }
  return (at: number) => place(at).at[1]
}

for (const name of ['getUpFaceUp', 'getUpFaceDown'])
  test(`${name} keeps every joint of Hero over the floor`, () => {
    const clip = clips.find((candidate) => candidate.name === name)
    assert.ok(clip, `Hero has a clip ${name}`)
    const end = clip.times.at(-1)!
    // Each joint's deepest dip under its height, and when.
    const dips = new Map<number, { depth: number; time: number }>()
    for (let sample = 0; sample / SAMPLES_A_SECOND <= end + 1e-9; sample++) {
      const time = Math.min(end, sample / SAMPLES_A_SECOND),
        height = heightsAt(clip, time)
      for (const joint of joints) {
        const depth = clearances[joint] - height(joint)
        if (depth > TOLERANCE && depth > (dips.get(joint)?.depth ?? 0))
          dips.set(joint, { depth, time })
      }
    }
    assert.deepEqual(
      [...dips].map(
        ([joint, { depth, time }]) =>
          `${gltf.nodes[joint].name}: ${Math.round(depth * 1000)} mm under its ` +
          `${Math.round(clearances[joint] * 1000)} mm at ${time.toFixed(2)} s`,
      ),
      [],
    )
  })
