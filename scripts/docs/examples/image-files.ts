import { deflateSync, zstdCompressSync, constants } from 'node:zlib'
import { clamp } from '#engine/packages/math/src/scalar/reals.ts'
import { ceilDiv } from '#engine/packages/math/src/scalar/integers.ts'

/**
 * Image files written byte by byte, for the example scenes that show what the compiler reads
 * beyond the browser's formats: Truevision TGA, TIFF, Photoshop PSD, DirectDraw DDS, Khronos KTX 2.0
 * and OpenEXR. Each writer follows its format's public specification and writes what a production
 * tool writes for the same picture: run-length rows, deflated strips, GPU blocks (BC1, BC7),
 * Zstandard supercompression, a layered document with its flattened composite, half floats in ZIP blocks.
 * Nothing here is lossy but the GPU blocks, whose loss is the point of those formats. No writer
 * names a machine or a date, so the same picture writes the same bytes.
 */

/** A picture of 8-bit RGBA texels, straight alpha, top row first, colours sRGB-encoded. */
export interface Rgba8 {
  width: number
  height: number
  data: Uint8Array
}

/** A picture of linear floating-point RGB texels, top row first: light, not display values. */
export interface RgbFloat {
  width: number
  height: number
  data: Float32Array
}

/** Bytes written little- or big-endian into a growing list. */
class Bytes {
  private readonly parts: number[] = []
  private readonly big: boolean
  constructor(big = false) {
    this.big = big
  }
  get length() {
    return this.parts.length
  }
  u8(...values: number[]) {
    for (const value of values) this.parts.push(value & 255)
    return this
  }
  private word(value: number, size: number) {
    const bytes = Array.from({ length: size }, (_, k) =>
      Number((BigInt(value) >> BigInt(8 * k)) & 255n),
    )
    this.parts.push(...(this.big ? bytes.reverse() : bytes))
    return this
  }
  u16(value: number) {
    return this.word(value & 0xffff, 2)
  }
  i16(value: number) {
    return this.word(value & 0xffff, 2)
  }
  u32(value: number) {
    return this.word(value >>> 0, 4)
  }
  i32(value: number) {
    return this.word(value >>> 0, 4)
  }
  u64(value: number) {
    return this.word(value, 8)
  }
  f32(value: number) {
    const view = new DataView(new ArrayBuffer(4))
    view.setFloat32(0, value, !this.big)
    return this.u8(...new Uint8Array(view.buffer))
  }
  text(value: string) {
    return this.u8(...Array.from(value, (c) => c.charCodeAt(0)))
  }
  bytes(values: ArrayLike<number>) {
    for (let i = 0; i < values.length; i++) this.parts.push(values[i])
    return this
  }
  pad(multiple: number) {
    while (this.parts.length % multiple) this.parts.push(0)
    return this
  }
  done() {
    return Uint8Array.from(this.parts)
  }
}

/** PackBits, Photoshop's run-length code (TIFF's too): a run of two or more equal bytes is
 *  a count byte `1 - n` and the byte, anything else a count byte `n - 1` and its `n` bytes. */
function packBits(row: Uint8Array) {
  const out: number[] = []
  let i = 0
  while (i < row.length) {
    let run = 1
    while (i + run < row.length && run < 128 && row[i + run] === row[i]) run++
    if (run >= 2) {
      out.push((1 - run) & 255, row[i])
      i += run
      continue
    }
    const start = i
    while (i < row.length && i - start < 128 && !(i + 1 < row.length && row[i + 1] === row[i])) i++
    if (i === start) i++
    out.push(i - start - 1, ...row.subarray(start, i))
  }
  return Uint8Array.from(out)
}

/** One channel of `image` (0 red to 3 alpha), row `y`. */
const channelRow = (image: Rgba8, channel: number, y: number) =>
  Uint8Array.from(
    { length: image.width },
    (_, x) => image.data[(y * image.width + x) * 4 + channel],
  )

/**
 * A Truevision TGA 2.0, run-length encoded true colour (image type 10), 32 bits a texel with its
 * 8-bit alpha, rows from the top (descriptor bit 5): what game pipelines long exchanged textures
 * with an alpha channel in. A packet never crosses a row, as the 2.0 specification asks.
 */
export function tga(image: Rgba8) {
  const out = new Bytes()
  out.u8(0, 0, 10).u8(0, 0, 0, 0, 0).u16(0).u16(0).u16(image.width).u16(image.height)
  out.u8(32, 8 | 0x20)
  const texel = (x: number, y: number) => {
    const at = (y * image.width + x) * 4
    return [image.data[at + 2], image.data[at + 1], image.data[at], image.data[at + 3]]
  }
  const same = (a: number[], b: number[]) => a.every((value, k) => value === b[k])
  for (let y = 0; y < image.height; y++) {
    let x = 0
    while (x < image.width) {
      let run = 1
      while (x + run < image.width && run < 128 && same(texel(x + run, y), texel(x, y))) run++
      if (run >= 2) {
        out.u8(0x80 | (run - 1)).u8(...texel(x, y))
        x += run
        continue
      }
      const start = x
      while (
        x < image.width &&
        x - start < 128 &&
        !(x + 1 < image.width && same(texel(x + 1, y), texel(x, y)))
      )
        x++
      if (x === start) x++
      out.u8(x - start - 1)
      for (let k = start; k < x; k++) out.u8(...texel(k, y))
    }
  }
  // The 2.0 footer: no extension area, no developer area, then the signature.
  out.u32(0).u32(0).text('TRUEVISION-XFILE.').u8(0)
  return out.done()
}

/**
 * A baseline TIFF 6.0, little-endian, 8-bit RGB (or RGBA, its fourth sample declared unassociated
 * alpha), interleaved, in strips of 16 rows, each strip deflated (Adobe Deflate, compression 8, a
 * zlib stream): what a scanner or a print workflow hands over. PackBits would find few runs in
 * interleaved colour; deflate finds the repeats of whole texels.
 */
export function tiff(image: Rgba8, alpha = false) {
  const samples = alpha ? 4 : 3,
    rowsPerStrip = 16,
    strips: Uint8Array[] = []
  for (let top = 0; top < image.height; top += rowsPerStrip) {
    const rows = Math.min(image.height, top + rowsPerStrip) - top,
      raw = new Uint8Array(rows * image.width * samples)
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < image.width; x++)
        for (let k = 0; k < samples; k++)
          raw[(y * image.width + x) * samples + k] =
            image.data[((top + y) * image.width + x) * 4 + k]
    strips.push(new Uint8Array(deflateSync(raw, { level: 9 })))
  }
  // Layout: header, then the strips, then the values too long for their entry, then the IFD.
  const out = new Bytes()
  out.text('II').u16(42)
  const header = 8
  const stripOffsets: number[] = []
  let at = header
  for (const strip of strips) {
    stripOffsets.push(at)
    at += strip.length + (strip.length % 2)
  }
  const bitsAt = at,
    xResAt = bitsAt + 8,
    yResAt = xResAt + 8,
    offsetsAt = yResAt + 8,
    countsAt = offsetsAt + strips.length * 4,
    ifdAt = countsAt + strips.length * 4
  out.u32(ifdAt)
  for (const strip of strips) out.bytes(strip).pad(2)
  out.u16(8).u16(8).u16(8).u16(8)
  out.u32(72).u32(1).u32(72).u32(1)
  for (const offset of stripOffsets) out.u32(offset)
  for (const strip of strips) out.u32(strip.length)
  type Entry = [tag: number, type: number, count: number, value: number]
  const SHORT = 3,
    LONG = 4,
    RATIONAL = 5
  const entries: Entry[] = [
    [256, LONG, 1, image.width],
    [257, LONG, 1, image.height],
    [258, SHORT, samples, bitsAt],
    [259, SHORT, 1, 8],
    [262, SHORT, 1, 2],
    [273, LONG, strips.length, strips.length === 1 ? stripOffsets[0] : offsetsAt],
    [277, SHORT, 1, samples],
    [278, LONG, 1, rowsPerStrip],
    [279, LONG, strips.length, strips.length === 1 ? strips[0].length : countsAt],
    [282, RATIONAL, 1, xResAt],
    [283, RATIONAL, 1, yResAt],
    [284, SHORT, 1, 1],
    [296, SHORT, 1, 2],
    ...(alpha ? [[338, SHORT, 1, 2] as Entry] : []),
  ]
  out.u16(entries.length)
  for (const [tag, type, count, value] of entries) {
    out.u16(tag).u16(type).u32(count)
    // A single SHORT sits left-aligned in the entry's four bytes; anything else is a LONG or an offset.
    if (type === SHORT && count === 1) out.u16(value).u16(0)
    else out.u32(value)
  }
  out.u32(0)
  return out.done()
}

/** A layer of a Photoshop document: its name and its picture, the size of the canvas. */
export interface PsdLayer {
  name: string
  image: Rgba8
}

/** The channels of `image` in Photoshop's RLE: the byte count of every row of every channel, then
 *  the rows packed by PackBits, channel after channel. */
function psdRle(image: Rgba8, channels: readonly number[]) {
  const rows = channels.flatMap((channel) =>
    Array.from({ length: image.height }, (_, y) => packBits(channelRow(image, channel, y))),
  )
  const out = new Bytes(true)
  for (const row of rows) out.u16(row.length)
  for (const row of rows) out.bytes(row)
  return out.done()
}

/**
 * A Photoshop document (PSD, version 1), RGB at 8 bits a channel: its layers, each with its own
 * transparency, bottom first, and the flattened composite Photoshop saves after them (opaque here),
 * every plane in Photoshop's RLE. A reader that recomposes no layer — the compiler — reads the
 * composite; an editor opens the layers.
 */
export function psd(composite: Rgba8, layers: readonly PsdLayer[]) {
  const { width, height } = composite
  const records = new Bytes(true),
    planes = new Bytes(true)
  for (const { name, image } of layers) {
    // Each channel: its compression word and its RLE rows. Ids: 0 to 2 colour, -1 transparency,
    // in that order — the data follow the records' order, and a reader that takes them as red,
    // green, blue, alpha by place reads them right too. A channel of an odd length takes a byte
    // of padding, counted in its length: a reader that walks by the lengths and one that keeps
    // every channel on an even offset then agree.
    const channels = [
      [0, 0],
      [1, 1],
      [2, 2],
      [-1, 3],
    ].map(([id, channel]) => {
      const rle = psdRle(image, [channel])
      const data = new Uint8Array(rle.length + (rle.length % 2))
      data.set(rle)
      return { id, data }
    })
    records.i32(0).i32(0).i32(height).i32(width).u16(channels.length)
    for (const { id, data } of channels) records.i16(id).u32(2 + data.length)
    records.text('8BIM').text('norm').u8(255, 0, 0, 0)
    const title = name.slice(0, 31)
    const named = 1 + title.length,
      padded = named + ((4 - (named % 4)) % 4)
    records
      .u32(4 + 4 + padded)
      .u32(0)
      .u32(0)
      .u8(title.length)
      .text(title)
    for (let k = named; k < padded; k++) records.u8(0)
    for (const { data } of channels) planes.u16(1).bytes(data)
  }
  const info = new Bytes(true)
  info.i16(layers.length).bytes(records.done()).bytes(planes.done())
  const infoBytes = info.done()
  const infoLength = infoBytes.length + (infoBytes.length % 2)
  const out = new Bytes(true)
  out.text('8BPS').u16(1).u8(0, 0, 0, 0, 0, 0).u16(3).u32(height).u32(width).u16(8).u16(3)
  out.u32(0) // colour mode data
  out.u32(0) // image resources
  out
    .u32(4 + infoLength + 4)
    .u32(infoLength)
    .bytes(infoBytes)
    .pad(2)
    .u32(0)
  out.u16(1).bytes(psdRle(composite, [0, 1, 2]))
  return out.done()
}

/** `image` as its 4 × 4 blocks, left to right then top to bottom, each sixteen RGBA texels. */
function* blocksOf(image: Rgba8) {
  const block = new Uint8Array(64)
  for (let by = 0; by < image.height; by += 4)
    for (let bx = 0; bx < image.width; bx += 4) {
      for (let k = 0; k < 16; k++) {
        const x = Math.min(image.width - 1, bx + (k % 4)),
          y = Math.min(image.height - 1, by + (k >> 2))
        block.set(
          image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4),
          k * 4,
        )
      }
      yield block
    }
}

/** The line through a block's texels that spreads them most: its mean and its direction, by a few
 *  power iterations of their covariance, over `channels` (3 colour, 4 with alpha). */
function principalLine(block: Uint8Array, channels: number) {
  const mean = [0, 0, 0, 0]
  for (let k = 0; k < 16; k++) for (let c = 0; c < channels; c++) mean[c] += block[k * 4 + c] / 16
  const cov = Array.from({ length: 4 }, () => [0, 0, 0, 0])
  for (let k = 0; k < 16; k++)
    for (let a = 0; a < channels; a++)
      for (let b = 0; b < channels; b++)
        cov[a][b] += (block[k * 4 + a] - mean[a]) * (block[k * 4 + b] - mean[b])
  let axis = [1, 1, 1, channels === 4 ? 1 : 0]
  for (let step = 0; step < 8; step++) {
    const next = [0, 0, 0, 0]
    for (let a = 0; a < channels; a++)
      for (let b = 0; b < channels; b++) next[a] += cov[a][b] * axis[b]
    const length = Math.sqrt(next.reduce((sum, value) => sum + value * value, 0))
    if (length < 1e-9) break
    axis = next.map((value) => value / length)
  }
  let [low, high] = [Infinity, -Infinity]
  for (let k = 0; k < 16; k++) {
    let t = 0
    for (let c = 0; c < channels; c++) t += (block[k * 4 + c] - mean[c]) * axis[c]
    low = Math.min(low, t)
    high = Math.max(high, t)
  }
  const at = (t: number) => mean.map((value, c) => clamp(value + t * axis[c], 0, 255))
  return [at(low), at(high)]
}

/** The squared distance of texel `k` of `block` to `colour`, over `channels`. */
const distance = (block: Uint8Array, k: number, colour: readonly number[], channels: number) => {
  let sum = 0
  for (let c = 0; c < channels; c++) sum += (block[k * 4 + c] - colour[c]) ** 2
  return sum
}

/** A colour in RGB 5:6:5, and the 8-bit colour a decoder expands it to. */
const to565 = ([r, g, b]: readonly number[]) =>
  (Math.round((r * 31) / 255) << 11) |
  (Math.round((g * 63) / 255) << 5) |
  Math.round((b * 31) / 255)
const from565 = (c: number) => {
  const [r, g, b] = [c >> 11, (c >> 5) & 63, c & 31]
  return [(r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2)]
}

/** One BC1 block (eight bytes): two 5:6:5 end colours along the block's principal line, the four
 *  colours between them, and each texel's nearest of the four. Opaque: the first end is the
 *  greater, which selects the four-colour mode. */
function bc1Block(block: Uint8Array, out: Uint8Array, at: number) {
  const [low, high] = principalLine(block, 3)
  let [c0, c1] = [to565(high), to565(low)]
  if (c0 < c1) [c0, c1] = [c1, c0]
  const [e0, e1] = [from565(c0), from565(c1)]
  const palette = [
    e0,
    e1,
    e0.map((v, c) => (2 * v + e1[c]) / 3),
    e0.map((v, c) => (v + 2 * e1[c]) / 3),
  ]
  let indices = 0
  for (let k = 0; k < 16; k++) {
    let best = 0
    if (c0 !== c1)
      for (let i = 1; i < 4; i++)
        if (distance(block, k, palette[i], 3) < distance(block, k, palette[best], 3)) best = i
    indices |= best << (2 * k)
  }
  out[at] = c0 & 255
  out[at + 1] = c0 >> 8
  out[at + 2] = c1 & 255
  out[at + 3] = c1 >> 8
  for (let k = 0; k < 4; k++) out[at + 4 + k] = (indices >>> (8 * k)) & 255
}

/** `image` in BC1 blocks, eight bytes each. */
export function bc1(image: Rgba8) {
  const out = new Uint8Array(ceilDiv(image.width, 4) * ceilDiv(image.height, 4) * 8)
  let at = 0
  for (const block of blocksOf(image)) bc1Block(block, out, at++ * 8)
  return out
}

/** BC7's sixteen interpolation weights out of 64, for its four-bit indices. */
const BC7_WEIGHTS = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64]

/** A BC7 end colour: seven bits a channel and the shared low bit `p`, the pair nearest `colour`. */
function bc7End(colour: readonly number[]) {
  let best: { p: number; q: number[]; error: number } | undefined
  for (const p of [0, 1]) {
    const q = colour.map((value) => clamp(Math.round((value - p) / 2), 0, 127))
    const error = q.reduce((sum, value, c) => sum + (value * 2 + p - colour[c]) ** 2, 0)
    if (!best || error < best.error) best = { p, q, error }
  }
  return best!
}

/** One BC7 block (sixteen bytes) in mode 6: one subset, RGBA ends of seven bits and a p-bit each,
 *  four-bit indices, the first texel's top bit implied zero (its ends swapped when it is not). */
function bc7Block(block: Uint8Array, out: Uint8Array, at: number) {
  const [low, high] = principalLine(block, 4)
  let ends = [bc7End(low), bc7End(high)]
  const [e0, e1] = ends.map(({ p, q }) => q.map((value) => value * 2 + p))
  // The sixteen colours the block can take, as the decoder interpolates them.
  const palette = BC7_WEIGHTS.map((w) =>
    e0.map((value, c) => ((64 - w) * value + w * e1[c] + 32) >> 6),
  )
  let indices = Array.from({ length: 16 }, (_, k) => {
    let best = 0,
      error = Infinity
    palette.forEach((colour, i) => {
      const d = distance(block, k, colour, 4)
      if (d < error) [best, error] = [i, d]
    })
    return best
  })
  if (indices[0] >= 8) {
    ends = [ends[1], ends[0]]
    indices = indices.map((index) => 15 - index)
  }
  let bits = 1n << 6n,
    shift = 7n
  const put = (value: number, count: number) => {
    bits |= BigInt(value) << shift
    shift += BigInt(count)
  }
  for (let c = 0; c < 4; c++) for (const end of ends) put(end.q[c], 7)
  for (const end of ends) put(end.p, 1)
  indices.forEach((index, k) => put(index, k === 0 ? 3 : 4))
  for (let k = 0; k < 16; k++) out[at + k] = Number((bits >> BigInt(8 * k)) & 255n)
}

/** `image` in BC7 blocks, sixteen bytes each. */
export function bc7(image: Rgba8) {
  const out = new Uint8Array(ceilDiv(image.width, 4) * ceilDiv(image.height, 4) * 16)
  let at = 0
  for (const block of blocksOf(image)) bc7Block(block, out, at++ * 16)
  return out
}

/** A level of `image` half its size each way (at least one texel), each texel the mean of the
 *  two by two it covers, in linear light, alpha as it is. */
export function halve(image: Rgba8): Rgba8 {
  const width = Math.max(1, image.width >> 1),
    height = Math.max(1, image.height >> 1),
    data = new Uint8Array(width * height * 4)
  const linear = (v: number) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  const encoded = (l: number) =>
    Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055))
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 4; c++) {
        let sum = 0
        for (let k = 0; k < 4; k++) {
          const sx = Math.min(image.width - 1, x * 2 + (k & 1)),
            sy = Math.min(image.height - 1, y * 2 + (k >> 1)),
            value = image.data[(sy * image.width + sx) * 4 + c]
          sum += c === 3 ? value / 255 : linear(value)
        }
        data[(y * width + x) * 4 + c] = c === 3 ? Math.round((sum / 4) * 255) : encoded(sum / 4)
      }
  return { width, height, data }
}

/**
 * A DirectDraw Surface in its first, Direct3D 9 form: the 124-byte header, a `DXT1` (BC1) pixel
 * format, then every level the caller gives, largest first, each in BC1 blocks. A DDS carries its
 * mip chain as its tool wrote it: level `k` is whatever picture the author put there, which is
 * what makes hand-made levels possible.
 */
export function ddsBc1(levels: readonly Rgba8[]) {
  const [{ width, height }] = levels
  const blocks = levels.map(bc1)
  const out = new Bytes()
  const CAPS = 0x1,
    HEIGHT = 0x2,
    WIDTH = 0x4,
    PIXELFORMAT = 0x1000,
    MIPMAPCOUNT = 0x20000,
    LINEARSIZE = 0x80000
  out.text('DDS ').u32(124)
  out.u32(CAPS | HEIGHT | WIDTH | PIXELFORMAT | LINEARSIZE | (levels.length > 1 ? MIPMAPCOUNT : 0))
  out.u32(height).u32(width).u32(blocks[0].length).u32(0).u32(levels.length)
  for (let k = 0; k < 11; k++) out.u32(0)
  // DDS_PIXELFORMAT: its size, DDPF_FOURCC, the code, and no bit masks.
  out.u32(32).u32(0x4).text('DXT1').u32(0).u32(0).u32(0).u32(0).u32(0)
  const TEXTURE = 0x1000,
    MIPMAP = 0x400000,
    COMPLEX = 0x8
  out
    .u32(TEXTURE | (levels.length > 1 ? MIPMAP | COMPLEX : 0))
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(0)
  for (const level of blocks) out.bytes(level)
  return out.done()
}

/**
 * A Khronos KTX 2.0 of one level of BC7 blocks (`VK_FORMAT_BC7_SRGB_BLOCK`), supercompressed by
 * Zstandard: the container the glTF world ships GPU textures in. Its data format descriptor
 * declares BC7, BT.709 primaries and the sRGB curve; its key-value data its orientation (`rd`:
 * rows from the top) and its writer.
 */
export function ktx2Bc7(image: Rgba8) {
  const blocks = bc7(image)
  const level = zstdCompressSync(blocks, { params: { [constants.ZSTD_c_compressionLevel]: 19 } })
  const dfd = new Bytes()
  dfd.u32(4 + 24 + 16)
  dfd
    .u32(0)
    .u16(2)
    .u16(24 + 16)
  // BC7 colour model, BT.709 primaries, sRGB transfer, straight alpha; 4 × 4 × 1 × 1 texels a block.
  dfd.u8(134, 1, 2, 0).u8(3, 3, 0, 0).u8(16, 0, 0, 0, 0, 0, 0, 0)
  // One sample of 128 bits: the block's data.
  dfd.u16(0).u8(127).u8(0).u8(0, 0, 0, 0).u32(0).u32(0xffffffff)
  const dfdBytes = dfd.done()
  const kvd = new Bytes()
  for (const [key, value] of [
    ['KTXorientation', 'rd'],
    ['KTXwriter', 'Trillion3D example writer'],
  ]) {
    kvd
      .u32(key.length + 1 + value.length + 1)
      .text(key)
      .u8(0)
      .text(value)
      .u8(0)
      .pad(4)
  }
  const kvdBytes = kvd.done()
  const dfdAt = 80 + 24,
    kvdAt = dfdAt + dfdBytes.length,
    levelAt = kvdAt + kvdBytes.length
  const out = new Bytes()
  out.u8(0xab).text('KTX 20').u8(0xbb, 0x0d, 0x0a, 0x1a, 0x0a)
  out.u32(146).u32(1).u32(image.width).u32(image.height).u32(0).u32(0).u32(1).u32(1).u32(2)
  out.u32(dfdAt).u32(dfdBytes.length).u32(kvdAt).u32(kvdBytes.length).u64(0).u64(0)
  out.u64(levelAt).u64(level.length).u64(blocks.length)
  out.bytes(dfdBytes).bytes(kvdBytes).bytes(level)
  return out.done()
}

/** The bits of `value` as a half float (IEEE 754 binary16), rounded to the nearest, ties to
 *  even; past the largest half, infinity. */
const single = new Float32Array(1),
  singleBits = new Uint32Array(single.buffer)
function halfBits(value: number) {
  single[0] = value
  const bits = singleBits[0],
    sign = (bits >>> 16) & 0x8000,
    stored = (bits >>> 23) & 0xff,
    exponent = stored - 127 + 15
  let fraction = bits & 0x7fffff
  if (stored === 0xff) return sign | 0x7c00 | (fraction ? 0x200 : 0)
  if (exponent >= 31) return sign | 0x7c00
  let shift = 13,
    base = sign | (exponent << 10)
  if (exponent <= 0) {
    if (exponent < -10) return sign
    // Below the smallest normal half: the leading 1 written out, the fraction shifted further.
    fraction |= 0x800000
    shift = 14 - exponent
    base = sign
  }
  const kept = fraction >>> shift,
    lost = fraction & ((1 << shift) - 1),
    halfway = 1 << (shift - 1)
  // A carry out of the fraction steps the exponent up, as rounding should.
  return base + kept + (lost > halfway || (lost === halfway && kept & 1) ? 1 : 0)
}

/** OpenEXR's ZIP filter before deflate: the bytes split into even and odd halves, then each byte
 *  replaced by its difference to the one before, plus 128. */
function exrPredicted(raw: Uint8Array) {
  const split = new Uint8Array(raw.length),
    half = (raw.length + 1) >> 1
  for (let i = 0; i < raw.length; i++) split[(i & 1 ? half : 0) + (i >> 1)] = raw[i]
  const out = new Uint8Array(raw.length)
  out[0] = split[0]
  for (let i = 1; i < raw.length; i++) out[i] = (split[i] - split[i - 1] + 128 + 256) & 255
  return out
}

/**
 * An OpenEXR 2.0 image, scan lines, one part: the channels B, G and R as half floats, in ZIP
 * blocks of sixteen lines, the light stored as it is — any value, far above 1. The header carries
 * the attributes every reader asks for; the offset table points at each block.
 */
export function exr(image: RgbFloat) {
  const { width, height } = image
  const header = new Bytes()
  header.u8(0x76, 0x2f, 0x31, 0x01).u32(2)
  const attribute = (name: string, type: string, value: Bytes) => {
    const bytes = value.done()
    header.text(name).u8(0).text(type).u8(0).u32(bytes.length).bytes(bytes)
  }
  const channels = new Bytes()
  for (const name of ['B', 'G', 'R']) channels.text(name).u8(0).i32(1).u8(0, 0, 0, 0).i32(1).i32(1)
  channels.u8(0)
  attribute('channels', 'chlist', channels)
  attribute('compression', 'compression', new Bytes().u8(3))
  attribute(
    'dataWindow',
    'box2i',
    new Bytes()
      .i32(0)
      .i32(0)
      .i32(width - 1)
      .i32(height - 1),
  )
  attribute(
    'displayWindow',
    'box2i',
    new Bytes()
      .i32(0)
      .i32(0)
      .i32(width - 1)
      .i32(height - 1),
  )
  attribute('lineOrder', 'lineOrder', new Bytes().u8(0))
  attribute('pixelAspectRatio', 'float', new Bytes().f32(1))
  attribute('screenWindowCenter', 'v2f', new Bytes().f32(0).f32(0))
  attribute('screenWindowWidth', 'float', new Bytes().f32(1))
  header.u8(0)
  const LINES = 16
  const chunks: Uint8Array[] = []
  for (let top = 0; top < height; top += LINES) {
    const lines = Math.min(LINES, height - top)
    const halves = new Uint16Array(lines * width * 3)
    for (let y = 0; y < lines; y++)
      for (const [slot, channel] of [
        [0, 2],
        [1, 1],
        [2, 0],
      ])
        for (let x = 0; x < width; x++)
          halves[(y * 3 + slot) * width + x] = halfBits(
            image.data[((top + y) * width + x) * 3 + channel],
          )
    const raw = new Uint8Array(halves.buffer)
    const packed = deflateSync(exrPredicted(raw), { level: 9 })
    const data = packed.length < raw.length ? packed : raw
    chunks.push(new Bytes().i32(top).i32(data.length).bytes(data).done())
  }
  const headerBytes = header.done()
  const out = new Bytes()
  out.bytes(headerBytes)
  let at = headerBytes.length + chunks.length * 8
  for (const chunk of chunks) {
    out.u64(at)
    at += chunk.length
  }
  for (const chunk of chunks) out.bytes(chunk)
  return out.done()
}
