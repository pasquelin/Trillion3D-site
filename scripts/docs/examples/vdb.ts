/**
 * A writer of `.vdb` files, the sparse volume files the compiler reads (`TRILLION3D_sparse_volume`),
 * for the volumes the examples make in code. It writes format 224: a tree of blocks of 8 voxels a
 * side under tables of 16 then 32 entries a side, each block a mask of its active voxels and their
 * values as half floats, packed by zlib. A voxel of value 0 is left out.
 */
import { deflateSync } from 'node:zlib'
import { toHalf } from '#engine/packages/math/src/float/half.ts'

/** One grid: its name, and the value of each voxel `[x, y, z]` of a box that starts at 0. */
export interface VdbGrid {
  name: string
  size: readonly [number, number, number]
  value: (x: number, y: number, z: number) => number
}

const MAGIC = 0x56444220,
  VERSION = 224,
  LIBRARY = [8, 1],
  ZIP_ACTIVE = 3,
  LEAF = 8,
  LOWER = 16,
  UPPER = 32

/** The bytes of a file as they are written, each number little-endian. */
class Bytes {
  private readonly chunks: Buffer[] = []
  length = 0

  raw(bytes: Uint8Array) {
    this.chunks.push(Buffer.from(bytes))
    this.length += bytes.length
  }
  private number(size: number, write: (buffer: Buffer) => void) {
    const buffer = Buffer.alloc(size)
    write(buffer)
    this.raw(buffer)
  }
  u8 = (value: number) => this.number(1, (b) => b.writeUInt8(value))
  u32 = (value: number) => this.number(4, (b) => b.writeUInt32LE(value))
  i32 = (value: number) => this.number(4, (b) => b.writeInt32LE(value))
  i64 = (value: number) => this.number(8, (b) => b.writeBigInt64LE(BigInt(value)))
  f64 = (value: number) => this.number(8, (b) => b.writeDoubleLE(value))
  string(text: string) {
    this.u32(Buffer.byteLength(text))
    this.raw(Buffer.from(text))
  }
  join = () => Buffer.concat(this.chunks)
}

/** A mask of `count` bits, those of `on` set. */
function mask(count: number, on: Iterable<number>) {
  const bits = new Uint8Array(count / 8)
  for (const bit of on) bits[bit >> 3] |= 1 << (bit & 7)
  return bits
}

/** The rank of the entry `x, y, z` in a table of `side` entries: `z` runs the fastest. */
const rank = (side: number, x: number, y: number, z: number) => (x * side + y) * side + z

/** The active voxels of a block by their rank, and their values. */
type Leaf = { on: number[]; values: number[] }

/** The blocks of `grid` that hold a voxel, by their rank in the one table of 16 a side. */
function leavesOf({ name, size, value }: VdbGrid) {
  if (size.some((side) => side > LEAF * LOWER))
    throw new Error(`${name}: at most ${LEAF * LOWER} voxels a side`)
  const leaves = new Map<number, Leaf>()
  for (let x = 0; x < size[0]; x++)
    for (let y = 0; y < size[1]; y++)
      for (let z = 0; z < size[2]; z++) {
        const held = value(x, y, z)
        if (held === 0) continue
        const at = rank(LOWER, x >> 3, y >> 3, z >> 3)
        const leaf = leaves.get(at) ?? { on: [], values: [] }
        leaves.set(at, leaf)
        leaf.on.push(rank(LEAF, x & 7, y & 7, z & 7))
        leaf.values.push(held)
      }
  // A block's ranks grow as its voxels are met, each axis in turn; the blocks are put in order.
  return [...leaves].sort(([a], [b]) => a - b)
}

/** A table of `side` entries a side whose children are `children`, with no value of its own. */
function table(out: Bytes, side: number, children: readonly number[]) {
  const entries = side ** 3
  out.raw(mask(entries, children))
  out.raw(mask(entries, []))
  out.u8(0)
}

/** Writes `grid` after the words that name it; `voxel` is the side of a voxel, in metres. */
function writeGrid(out: Bytes, grid: VdbGrid, voxel: number) {
  const leaves = leavesOf(grid)
  out.string(grid.name)
  out.string('Tree_float_5_4_3_HalfFloat')
  out.string('')
  const body = new Bytes()
  body.u32(ZIP_ACTIVE)
  body.u32(0)
  body.string('UniformScaleMap')
  for (const each of [voxel, voxel, 1 / voxel, 1 / voxel ** 2, 0.5 / voxel])
    for (let axis = 0; axis < 3; axis++) body.f64(each)
  body.u32(1)
  // The background, 0, then a root of no tile and one child at the origin.
  for (const word of [0, 0, 1, 0, 0, 0]) body.u32(word)
  table(body, UPPER, [0])
  table(
    body,
    LOWER,
    leaves.map(([at]) => at),
  )
  for (const [, { on }] of leaves) body.raw(mask(LEAF ** 3, on))
  const buffers = body.length
  for (const [, { on, values }] of leaves) {
    body.raw(mask(LEAF ** 3, on))
    body.u8(0)
    const plain = Buffer.from(Uint16Array.from(values, toHalf).buffer),
      packed = deflateSync(plain, { level: 9 }),
      smaller = packed.length < plain.length
    body.i64(smaller ? packed.length : -plain.length)
    body.raw(smaller ? packed : plain)
  }
  const start = out.length + 24
  for (const offset of [0, buffers, body.length]) out.i64(start + offset)
  out.raw(body.join())
}

/** The bytes of a file of `grids`, `voxel` the side of a voxel in metres. */
export function vdbFile(grids: readonly VdbGrid[], voxel: number) {
  const out = new Bytes()
  for (const word of [MAGIC, 0, VERSION, ...LIBRARY]) out.u32(word)
  out.u8(1)
  out.raw(Buffer.from('00000000-0000-4000-8000-000000000000'))
  out.u32(0)
  out.u32(grids.length)
  for (const grid of grids) writeGrid(out, grid, voxel)
  return out.join()
}
