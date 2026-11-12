import { createHash } from 'node:crypto'
import { DEG2RAD } from '#engine/packages/math/src/constants.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Paint, Rocket, Surface, Vec3 } from './interchange.ts'

/**
 * The rocket of `interchange.ts` in the two binary formats of `a-rocket-from-five-tools`: a
 * Blender file and an Alembic archive. Neither is made by its tool nor by a library of it: each is
 * written here by script from the format's own published structure — Blender's blocks and the
 * `DNA1` block by which a `.blend` describes its structures, Alembic's Ogawa tree of groups and
 * data —, holding only what the rocket needs. Neither has been opened in Blender or an Alembic tool:
 * this compiler is the only reader they have met.
 */

const surfaceOf = (model: Rocket, name: string): Surface => {
  const found = model.surfaces.find((surface) => surface.name === name)
  if (!found) throw new Error(`no surface ${name}`)
  return found
}

// ---------------------------------------------------------------------------------------------
// Blender
// ---------------------------------------------------------------------------------------------

/** A field of a structure as the SDNA names it: its type, and its name with its `*` and `[n]`. */
type Field = readonly [type: string, name: string]

/** The base types and their sizes, bytes; `void` is only ever pointed to. */
const BASE_TYPES: [string, number][] = [
  ['char', 1],
  ['short', 2],
  ['int', 4],
  ['float', 4],
  ['void', 0],
]

/**
 * The structures this file describes in its `DNA1` block, laid out field after field, every
 * pointer on eight bytes. They are those of a Blender 4 scene the rocket needs, under the names
 * Blender writes — `totvert`, `poly_offset_indices`, `master_collection`… —, and nothing more: a
 * reader of a `.blend` looks every field up by its name, which is what the format is built for.
 */
const STRUCTS: [string, Field[]][] = [
  [
    'Link',
    [
      ['Link', '*next'],
      ['Link', '*prev'],
    ],
  ],
  [
    'ListBase',
    [
      ['void', '*first'],
      ['void', '*last'],
    ],
  ],
  [
    'ID',
    [
      ['void', '*next'],
      ['void', '*prev'],
      ['char', 'name[66]'],
      ['short', 'flag'],
      ['char', '_pad[4]'],
    ],
  ],
  [
    'FileGlobal',
    [
      ['char', 'subvstr[4]'],
      ['short', 'subversion'],
      ['short', 'minversion'],
      ['short', 'minsubversion'],
      ['char', '_pad[6]'],
      ['Scene', '*curscene'],
      ['void', '*cur_view_layer'],
    ],
  ],
  [
    'UnitSettings',
    [
      ['float', 'scale_length'],
      ['char', 'system'],
      ['char', 'system_rotation'],
      ['short', 'flag'],
    ],
  ],
  [
    'Scene',
    [
      ['ID', 'id'],
      ['Collection', '*master_collection'],
      ['ListBase', 'view_layers'],
      ['UnitSettings', 'unit'],
    ],
  ],
  [
    'Collection',
    [
      ['ID', 'id'],
      ['ListBase', 'gobject'],
      ['ListBase', 'children'],
    ],
  ],
  [
    'CollectionObject',
    [
      ['CollectionObject', '*next'],
      ['CollectionObject', '*prev'],
      ['Object', '*ob'],
    ],
  ],
  [
    'CustomDataLayer',
    [
      ['int', 'type'],
      ['int', 'offset'],
      ['int', 'flag'],
      ['int', 'active'],
      ['char', 'name[68]'],
      ['char', '_pad[4]'],
      ['void', '*data'],
    ],
  ],
  [
    'CustomData',
    [
      ['CustomDataLayer', '*layers'],
      ['int', 'totlayer'],
      ['int', 'maxlayer'],
    ],
  ],
  [
    'Mesh',
    [
      ['ID', 'id'],
      ['Material', '**mat'],
      ['int', 'totvert'],
      ['int', 'totedge'],
      ['int', 'totpoly'],
      ['int', 'totloop'],
      ['short', 'totcol'],
      ['char', '_pad[6]'],
      ['CustomData', 'vdata'],
      ['CustomData', 'edata'],
      ['CustomData', 'pdata'],
      ['CustomData', 'ldata'],
      ['int', '*poly_offset_indices'],
    ],
  ],
  [
    'Material',
    [
      ['ID', 'id'],
      ['float', 'r'],
      ['float', 'g'],
      ['float', 'b'],
      ['float', 'a'],
      ['float', 'metallic'],
      ['float', 'roughness'],
      ['bNodeTree', '*nodetree'],
      ['short', 'use_nodes'],
      ['char', 'blend_method'],
      ['char', '_pad[5]'],
    ],
  ],
  [
    'bNodeTree',
    [
      ['ID', 'id'],
      ['ListBase', 'nodes'],
      ['ListBase', 'links'],
      ['char', 'idname[64]'],
    ],
  ],
  [
    'bNodeSocket',
    [
      ['bNodeSocket', '*next'],
      ['bNodeSocket', '*prev'],
      ['char', 'name[64]'],
      ['char', 'identifier[64]'],
      ['void', '*default_value'],
      ['short', 'type'],
      ['short', 'flag'],
      ['char', '_pad[4]'],
    ],
  ],
  ['bNodeSocketValueRGBA', [['float', 'value[4]']]],
  [
    'bNodeSocketValueFloat',
    [
      ['int', 'subtype'],
      ['float', 'value'],
      ['float', 'min'],
      ['float', 'max'],
    ],
  ],
  [
    'bNode',
    [
      ['bNode', '*next'],
      ['bNode', '*prev'],
      ['ListBase', 'inputs'],
      ['ListBase', 'outputs'],
      ['char', 'name[64]'],
      ['char', 'idname[64]'],
      ['int', 'flag'],
      ['char', '_pad[4]'],
      ['float', 'locx'],
      ['float', 'locy'],
    ],
  ],
  [
    'bNodeLink',
    [
      ['bNodeLink', '*next'],
      ['bNodeLink', '*prev'],
      ['bNode', '*fromnode'],
      ['bNode', '*tonode'],
      ['bNodeSocket', '*fromsock'],
      ['bNodeSocket', '*tosock'],
    ],
  ],
  [
    'Object',
    [
      ['ID', 'id'],
      ['void', '*data'],
      ['Object', '*parent'],
      ['Material', '**mat'],
      ['char', '*matbits'],
      ['short', 'type'],
      ['short', 'totcol'],
      ['short', 'rotmode'],
      ['char', '_pad[2]'],
      ['float', 'loc[3]'],
      ['float', 'dloc[3]'],
      ['float', 'rot[3]'],
      ['float', 'drot[3]'],
      ['float', 'size[3]'],
      ['float', 'dscale[3]'],
      ['float', 'quat[4]'],
      ['float', 'dquat[4]'],
      ['float', 'parentinv[4][4]'],
      ['ListBase', 'modifiers'],
      ['Collection', '*instance_collection'],
    ],
  ],
]

/** A field's element count: the product of its `[n]`. */
const elements = (name: string) =>
  [...name.matchAll(/\[(\d+)\]/g)].reduce((total, [, n]) => total * Number(n), 1)
/** A field's bare name, as a reader asks for it. */
const bare = (name: string) => name.replace(/[*[\]\d]/g, '').replace(/^\(|\)$/g, '') || name

/** Every type's size, the base types' and each structure's, its fields summed in order. */
function sizes() {
  const size = new Map<string, number>(BASE_TYPES)
  for (const [name, fields] of STRUCTS)
    size.set(
      name,
      fields.reduce(
        (sum, [type, field]) => sum + (field.includes('*') ? 8 : size.get(type)!) * elements(field),
        0,
      ),
    )
  return size
}
const SIZE = sizes()

/** The `DNA1` block's body: `SDNA`, then the names, the types, their lengths and the structures. */
function sdna() {
  const types = [...BASE_TYPES.map(([name]) => name), ...STRUCTS.map(([name]) => name)]
  const names = [...new Set(STRUCTS.flatMap(([, fields]) => fields.map(([, name]) => name)))]
  const out: number[] = [...Buffer.from('SDNA')]
  const align = () => {
    while (out.length % 4) out.push(0)
  }
  const u32 = (value: number) =>
    out.push(value & 255, (value >> 8) & 255, (value >> 16) & 255, value >>> 24)
  const u16 = (value: number) => out.push(value & 255, value >> 8)
  const section = (tag: string, strings: string[]) => {
    out.push(...Buffer.from(tag))
    u32(strings.length)
    for (const text of strings) out.push(...Buffer.from(text), 0)
    align()
  }
  section('NAME', names)
  section('TYPE', types)
  out.push(...Buffer.from('TLEN'))
  for (const type of types) u16(SIZE.get(type) ?? 0)
  align()
  out.push(...Buffer.from('STRC'))
  u32(STRUCTS.length)
  for (const [name, fields] of STRUCTS) {
    u16(types.indexOf(name))
    u16(fields.length)
    for (const [type, field] of fields) {
      u16(types.indexOf(type))
      u16(names.indexOf(field))
    }
  }
  return {
    bytes: Buffer.from(out),
    index: (struct: string) => types.indexOf(struct) - BASE_TYPES.length,
  }
}

/** A value to lay in a structure: a number, a pointer, a string in a char array, a list of numbers,
 *  or the values of a nested structure. */
type Value = number | bigint | string | readonly number[] | { [field: string]: Value }

/** The bytes of one `struct`, its fields from `values` (zero where none is given). */
function pack(struct: string, values: { [field: string]: Value }): Buffer {
  const fields = STRUCTS.find(([name]) => name === struct)![1]
  const out = Buffer.alloc(SIZE.get(struct)!)
  let at = 0
  for (const [type, field] of fields) {
    const count = elements(field),
      pointer = field.includes('*')
    const unit = pointer ? 8 : SIZE.get(type)!
    const value = values[bare(field)]
    if (value !== undefined) {
      if (pointer) out.writeBigUInt64LE(BigInt(value as number | bigint), at)
      else if (typeof value === 'string') out.write(value, at, count - 1, 'utf8')
      else if (typeof value === 'object' && !Array.isArray(value))
        pack(type, value as { [field: string]: Value }).copy(out, at)
      else {
        const numbers = typeof value === 'object' ? (value as readonly number[]) : [value as number]
        numbers.forEach((n, k) => {
          const offset = at + k * unit
          if (type === 'float') out.writeFloatLE(n, offset)
          else if (type === 'short') out.writeInt16LE(n, offset)
          else if (type === 'int') out.writeInt32LE(n, offset)
          else out.writeInt8(n, offset)
        })
      }
    }
    at += unit * count
  }
  return out
}

/** Blender's frame from the rocket's: Blender stands Z up, its front toward −Y. */
const zUp = ([x, y, z]: Vec3): Vec3 => [x, -z, y]

/** Custom data layer types as Blender numbers them: 32-bit integers, 3 and 2 floats, booleans. */
const CD_PROP_INT32 = 11,
  CD_PROP_FLOAT3 = 48,
  CD_PROP_FLOAT2 = 49,
  CD_PROP_BOOL = 50
/** Object types: an empty, a mesh. */
const OB_EMPTY = 0,
  OB_MESH = 1
/** Rotation mode: Euler angles, X then Y then Z. */
const ROT_MODE_XYZ = 1
/** The bit that marks a node tree's active output. */
const NODE_DO_OUTPUT = 1 << 6
/** Socket types: a float, a colour, a shader. */
const SOCK_FLOAT = 0,
  SOCK_RGBA = 2,
  SOCK_SHADER = 3

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/**
 * The rocket as a `.blend`, Blender 4's layout: the twelve-byte header (`BLENDER`, 64-bit pointers
 * `-`, little-endian `v`, version), then blocks — the global block naming the scene, the scene
 * and its master collection listing the objects, an `OB` block per part (an empty for a group, a
 * mesh object else, parented, posed by location and Euler rotation), an `ME` block per surface
 * with its named attribute layers (`position`, `.corner_vert`, `sharp_face`, `UVMap`) and face
 * offsets, an `MA` block per paint with its node tree, a `Principled BSDF` wired to the active
 * `Material Output` —, then `DNA1` and `ENDB`. Every pointer is the address the block "had";
 * Blender stands Z up, so every point and place is turned into its frame. The three fins are three
 * objects of one mesh.
 */
export function blendBytes(model: Rocket) {
  const dna = sdna()
  const blocks: Buffer[] = []
  let address = 0x10_0000n
  const next = () => (address += 0x100n)
  const block = (code: string, struct: string | null, old: bigint, data: Buffer, count = 1) => {
    const header = Buffer.alloc(24)
    header.write(code.padEnd(4, '\0'), 0, 4, 'latin1')
    header.writeUInt32LE(data.length, 4)
    header.writeBigUInt64LE(old, 8)
    header.writeUInt32LE(struct ? dna.index(struct) : 0, 16)
    header.writeUInt32LE(count, 20)
    blocks.push(header, data)
  }
  const floats = (values: readonly number[]) => {
    const out = Buffer.alloc(values.length * 4)
    values.forEach((value, k) => out.writeFloatLE(value, k * 4))
    return out
  }
  const ints = (values: readonly number[]) => {
    const out = Buffer.alloc(values.length * 4)
    values.forEach((value, k) => out.writeInt32LE(value, k * 4))
    return out
  }
  const pointers = (values: readonly bigint[]) => {
    const out = Buffer.alloc(values.length * 8)
    values.forEach((value, k) => out.writeBigUInt64LE(value, k * 8))
    return out
  }

  // Addresses, given first: blocks point at each other in any order.
  const scene = next(),
    master = next()
  const objectAt = new Map(model.parts.map((part) => [part.name, next()]))
  const meshAt = new Map(model.surfaces.map((surface) => [surface.name, next()]))
  const materialAt = new Map(model.paints.map((paint) => [paint.name, next()]))
  const links = model.parts.map(() => next())

  block(
    'GLOB',
    'FileGlobal',
    next(),
    pack('FileGlobal', { subvstr: '   0', subversion: 0, curscene: scene }),
  )
  block(
    'SC',
    'Scene',
    scene,
    pack('Scene', {
      id: { name: 'SCScene' },
      master_collection: master,
      unit: { scale_length: 1, system: 1 },
    }),
  )
  block(
    'DATA',
    'Collection',
    master,
    pack('Collection', {
      id: { name: 'GRScene Collection' },
      gobject: { first: links[0], last: links[links.length - 1] },
    }),
  )
  model.parts.forEach((part, k) =>
    block(
      'DATA',
      'CollectionObject',
      links[k],
      pack('CollectionObject', {
        next: links[k + 1] ?? 0n,
        prev: links[k - 1] ?? 0n,
        ob: objectAt.get(part.name)!,
      }),
    ),
  )

  for (const part of model.parts) {
    block(
      'OB',
      'Object',
      objectAt.get(part.name)!,
      pack('Object', {
        id: { name: `OB${part.name}` },
        data: part.surface ? meshAt.get(part.surface)! : 0n,
        parent: part.parent ? objectAt.get(part.parent)! : 0n,
        type: part.surface ? OB_MESH : OB_EMPTY,
        rotmode: ROT_MODE_XYZ,
        loc: zUp(part.translation),
        // A turn about the rocket's up axis is one about Blender's Z, the same way round.
        rot: [0, 0, part.turn * DEG2RAD],
        size: [1, 1, 1],
        dscale: [1, 1, 1],
        quat: [1, 0, 0, 0],
        dquat: [1, 0, 0, 0],
        parentinv: IDENTITY,
      }),
    )
  }

  const used = new Map(
    model.parts.filter((part) => part.surface).map((part) => [part.surface!, part.paint!]),
  )
  for (const [name, paint] of used) {
    const surface = surfaceOf(model, name)
    const corners = surface.faces.flat()
    const offsets = [0]
    for (const face of surface.faces) offsets.push(offsets[offsets.length - 1] + face.length)
    const at = {
      mat: next(),
      offsets: next(),
      layers: [next(), next(), next()],
      data: [next(), next(), next(), next()],
    }
    const layer = (type: number, layerName: string, data: bigint) =>
      pack('CustomDataLayer', { type, name: layerName, data })
    const flat = !surface.smooth
    block(
      'ME',
      'Mesh',
      meshAt.get(name)!,
      pack('Mesh', {
        id: { name: `ME${name}` },
        mat: at.mat,
        totvert: surface.points.length,
        totpoly: surface.faces.length,
        totloop: corners.length,
        totcol: 1,
        vdata: { layers: at.layers[0], totlayer: 1, maxlayer: 1 },
        pdata: flat ? { layers: at.layers[1], totlayer: 1, maxlayer: 1 } : {},
        ldata: { layers: at.layers[2], totlayer: 2, maxlayer: 2 },
        poly_offset_indices: at.offsets,
      }),
    )
    block('DATA', null, at.mat, pointers([materialAt.get(paint)!]))
    block('DATA', 'CustomDataLayer', at.layers[0], layer(CD_PROP_FLOAT3, 'position', at.data[0]))
    block('DATA', null, at.data[0], floats(surface.points.flatMap(zUp)))
    if (flat) {
      // Every face of a hard surface is drawn flat: Blender's `sharp_face`, true.
      block('DATA', 'CustomDataLayer', at.layers[1], layer(CD_PROP_BOOL, 'sharp_face', at.data[1]))
      block('DATA', null, at.data[1], Buffer.alloc(surface.faces.length, 1))
    }
    block(
      'DATA',
      'CustomDataLayer',
      at.layers[2],
      Buffer.concat([
        layer(CD_PROP_INT32, '.corner_vert', at.data[2]),
        layer(CD_PROP_FLOAT2, 'UVMap', at.data[3]),
      ]),
      2,
    )
    block('DATA', null, at.data[2], ints(corners))
    block('DATA', null, at.data[3], floats(surface.faceUvs.flat().flatMap((uv) => surface.uvs[uv])))
    block('DATA', null, at.offsets, ints(offsets))
  }

  for (const paint of model.paints) blendMaterial(paint, materialAt.get(paint.name)!, next, block)
  block('DNA1', null, 0n, dna.bytes)
  block('ENDB', null, 0n, Buffer.alloc(0))
  return Buffer.concat([Buffer.from('BLENDER-v402'), ...blocks])
}

/** A paint as a Blender material: its viewport values, and its node tree — a `Principled BSDF`
 *  whose base colour, metallic and roughness carry the paint, wired to the active output. */
function blendMaterial(
  paint: Paint,
  at: bigint,
  next: () => bigint,
  block: (code: string, struct: string | null, old: bigint, data: Buffer, count?: number) => void,
) {
  const tree = next(),
    principled = next(),
    output = next(),
    link = next()
  const inputs = [
    ['Base Color', SOCK_RGBA, 'bNodeSocketValueRGBA', { value: [...paint.color, 1] }],
    ['Metallic', SOCK_FLOAT, 'bNodeSocketValueFloat', { value: paint.metallic, max: 1 }],
    ['Roughness', SOCK_FLOAT, 'bNodeSocketValueFloat', { value: paint.roughness, max: 1 }],
    ['Alpha', SOCK_FLOAT, 'bNodeSocketValueFloat', { value: 1, max: 1 }],
  ] as const
  const sockets = inputs.map(() => [next(), next()] as const)
  const bsdf = next(),
    surface = next()
  const [r, g, b] = paint.color
  block(
    'MA',
    'Material',
    at,
    pack('Material', {
      id: { name: `MA${paint.name}` },
      r,
      g,
      b,
      a: 1,
      metallic: paint.metallic,
      roughness: paint.roughness,
      nodetree: tree,
      use_nodes: 1,
    }),
  )
  block(
    'DATA',
    'bNodeTree',
    tree,
    pack('bNodeTree', {
      id: { name: 'NTShader Nodetree' },
      nodes: { first: principled, last: output },
      links: { first: link, last: link },
      idname: 'ShaderNodeTree',
    }),
  )
  block(
    'DATA',
    'bNode',
    principled,
    pack('bNode', {
      next: output,
      inputs: { first: sockets[0][0], last: sockets[sockets.length - 1][0] },
      outputs: { first: bsdf, last: bsdf },
      name: 'Principled BSDF',
      idname: 'ShaderNodeBsdfPrincipled',
      locx: -200,
    }),
  )
  inputs.forEach(([name, type, struct, value], k) => {
    block(
      'DATA',
      'bNodeSocket',
      sockets[k][0],
      pack('bNodeSocket', {
        next: sockets[k + 1]?.[0] ?? 0n,
        prev: sockets[k - 1]?.[0] ?? 0n,
        name,
        identifier: name,
        default_value: sockets[k][1],
        type,
      }),
    )
    block('DATA', struct, sockets[k][1], pack(struct, value))
  })
  block(
    'DATA',
    'bNodeSocket',
    bsdf,
    pack('bNodeSocket', { name: 'BSDF', identifier: 'BSDF', type: SOCK_SHADER }),
  )
  block(
    'DATA',
    'bNode',
    output,
    pack('bNode', {
      prev: principled,
      inputs: { first: surface, last: surface },
      name: 'Material Output',
      idname: 'ShaderNodeOutputMaterial',
      flag: NODE_DO_OUTPUT,
      locx: 200,
    }),
  )
  block(
    'DATA',
    'bNodeSocket',
    surface,
    pack('bNodeSocket', { name: 'Surface', identifier: 'Surface', type: SOCK_SHADER }),
  )
  block(
    'DATA',
    'bNodeLink',
    link,
    pack('bNodeLink', { fromnode: principled, tonode: output, fromsock: bsdf, tosock: surface }),
  )
}

export async function writeBlend(model: Rocket, directory: string) {
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'rocket.blend'), blendBytes(model))
}

// ---------------------------------------------------------------------------------------------
// Alembic
// ---------------------------------------------------------------------------------------------

/** The high bit of an Ogawa child pointer: the child is a data block, not a group. */
const DATA_BIT = 1n << 63n

/** Alembic's plain data types, by the number it writes for each. */
const POD = { bool: 0, uint8: 1, uint32: 5, int32: 6, float32: 10, float64: 11 } as const

/** A property to write: a compound of others, or a scalar or an array of one sample. */
type Property =
  | { kind: 'compound'; name: string; meta: string; children: Property[] }
  | {
      kind: 'scalar' | 'array'
      name: string
      meta: string
      pod: number
      extent: number
      bytes: Buffer
    }

/** An object of the hierarchy: its name, its metadata (which names its schema), its properties
 *  and its children. */
interface AbcObject {
  name: string
  meta: string
  properties: Property[]
  children: AbcObject[]
}

/**
 * An Ogawa file, written as Alembic's writer does: blocks appended as they are made, a group after
 * its children, the header's root pointer and its frozen flag set once everything is down. A data
 * block is its length then its bytes, a group its child count then its children's pointers.
 */
class Ogawa {
  chunks: Buffer[] = [Buffer.alloc(16)]
  size = 16
  append(bytes: Buffer) {
    const at = BigInt(this.size)
    this.chunks.push(bytes)
    this.size += bytes.length
    return at
  }
  data(bytes: Buffer) {
    if (!bytes.length) return DATA_BIT
    const head = Buffer.alloc(8)
    head.writeBigUInt64LE(BigInt(bytes.length))
    return this.append(Buffer.concat([head, bytes])) | DATA_BIT
  }
  group(children: readonly bigint[]) {
    if (!children.length) return 0n
    const out = Buffer.alloc(8 + 8 * children.length)
    out.writeBigUInt64LE(BigInt(children.length))
    children.forEach((child, k) => out.writeBigUInt64LE(child, 8 + 8 * k))
    return this.append(out)
  }
  close(root: bigint) {
    const header = this.chunks[0]
    header.write('Ogawa', 0, 'latin1')
    header[5] = 0xff
    header.writeUInt16BE(1, 6)
    header.writeBigUInt64LE(root, 8)
    return Buffer.concat(this.chunks)
  }
}

/** The sixteen-byte key every sample opens with: a digest of its bytes. */
const key = (bytes: Buffer) => createHash('md5').update(bytes).digest()

/** Metadata strings cited by rank from the archive's table, the first 1: rank 0 is the empty one,
 *  and 255 announces one written in place. */
class MetaTable {
  entries: string[] = []
  rank(meta: string) {
    if (!meta) return 0
    if (meta.length > 255) return 255
    let at = this.entries.indexOf(meta)
    if (at < 0) at = this.entries.push(meta) - 1
    return at + 1
  }
  bytes() {
    return Buffer.concat(
      this.entries.map((meta) => Buffer.concat([Buffer.from([meta.length]), Buffer.from(meta)])),
    )
  }
}

/** A sized integer of a header, one, two or four bytes as `hint` says. */
function sized(value: number, hint: number) {
  const out = Buffer.alloc(1 << hint)
  if (hint === 0) out.writeUInt8(value)
  else if (hint === 1) out.writeUInt16LE(value)
  else out.writeUInt32LE(value)
  return out
}

/** Writes a compound's properties — each property's group, then the block of their headers — and
 *  returns the compound's group. */
function writeCompound(file: Ogawa, table: MetaTable, properties: readonly Property[]): bigint {
  const children: bigint[] = [],
    headers: Buffer[] = []
  for (const property of properties) {
    const rank = table.rank(property.meta)
    const inline = rank === 255 ? property.meta : ''
    if (property.kind === 'compound') {
      children.push(writeCompound(file, table, property.children))
      const hint = Math.max(property.name.length, inline.length) > 255 ? 2 : 0
      headers.push(
        Buffer.concat([
          sized((hint << 2) | (rank << 20), 2),
          sized(property.name.length, hint),
          Buffer.from(property.name),
          ...(inline ? [sized(inline.length, hint), Buffer.from(inline)] : []),
        ]),
      )
      continue
    }
    const values = file.data(Buffer.concat([key(property.bytes), property.bytes]))
    const samples =
      property.kind === 'array'
        ? [
            values,
            file.data(
              Buffer.from(
                new BigUint64Array([BigInt(property.bytes.length / 4 / property.extent)]).buffer,
              ),
            ),
          ]
        : [values]
    children.push(file.group(samples))
    const hint = Math.max(property.name.length, inline.length) > 255 ? 2 : 0
    // Kind (scalar 1, array 2), size hint, data type, extent and metadata rank; then the sample
    // count, the name and an inline metadata.
    const info =
      (property.kind === 'scalar' ? 1 : 2) |
      (hint << 2) |
      (property.pod << 4) |
      (property.extent << 12) |
      (rank << 20)
    headers.push(
      Buffer.concat([
        sized(info >>> 0, 2),
        sized(1, hint),
        sized(property.name.length, hint),
        Buffer.from(property.name),
        ...(inline ? [sized(inline.length, hint), Buffer.from(inline)] : []),
      ]),
    )
  }
  children.push(file.data(Buffer.concat(headers)))
  return file.group(children)
}

/** Writes an object — its properties' group, its children's, then the block naming the children —
 *  and returns its group. */
function writeObject(file: Ogawa, table: MetaTable, object: AbcObject): bigint {
  const children = [writeCompound(file, table, object.properties)]
  const headers: Buffer[] = []
  for (const child of object.children) {
    children.push(writeObject(file, table, child))
    const rank = table.rank(child.meta)
    const length = Buffer.alloc(4)
    length.writeUInt32LE(child.name.length)
    const inline =
      rank === 255
        ? [Buffer.from(new Uint32Array([child.meta.length]).buffer), Buffer.from(child.meta)]
        : []
    headers.push(length, Buffer.from(child.name), Buffer.from([rank]), ...inline)
  }
  // The block ends on the digests of the object's properties and of its children.
  const body = Buffer.concat(headers)
  children.push(file.data(Buffer.concat([body, key(body), key(Buffer.from(object.name))])))
  return file.group(children)
}

const f32 = (values: readonly number[]) => Buffer.from(new Float32Array(values).buffer)
const f64 = (values: readonly number[]) => Buffer.from(new Float64Array(values).buffer)
const i32 = (values: readonly number[]) => Buffer.from(new Int32Array(values).buffer)
const u32 = (values: readonly number[]) => Buffer.from(new Uint32Array(values).buffer)

/** The box of a surface's points: Alembic's `.selfBnds`, min then max. */
function bounds(points: readonly Vec3[]) {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const point of points)
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis], point[axis])
      max[axis] = Math.max(max[axis], point[axis])
    }
  return [...min, ...max]
}

const XFORM = 'schema=AbcGeom_Xform_v3;schemaObjTitle=AbcGeom_Xform_v3:.xform'
const POLYMESH =
  'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1;schemaObjTitle=AbcGeom_PolyMesh_v1:.geom'
const FACESET =
  'schema=AbcGeom_FaceSet_v1;schemaBaseType=AbcGeom_GeomBase_v1;schemaObjTitle=AbcGeom_FaceSet_v1:.faceset'

/** An `Xform`: whether it inherits its parent's frame, and its operation stack — a translation
 *  (operation 1) then a turn about Y (operation 5), the last applied first, as Alembic composes. */
function xform(name: string, translation: Vec3, turn: number, children: AbcObject[]): AbcObject {
  const ops: number[] = [],
    vals: number[] = []
  if (translation.some((value) => value !== 0)) {
    ops.push(1 << 4)
    vals.push(...translation)
  }
  if (turn) {
    ops.push(5 << 4)
    vals.push(turn)
  }
  const inner: Property[] = [
    {
      kind: 'scalar',
      name: '.inherits',
      meta: '',
      pod: POD.bool,
      extent: 1,
      bytes: Buffer.from([1]),
    },
  ]
  if (ops.length)
    inner.push(
      {
        kind: 'scalar',
        name: '.ops',
        meta: '',
        pod: POD.uint8,
        extent: ops.length,
        bytes: Buffer.from(ops),
      },
      {
        kind: 'scalar',
        name: '.vals',
        meta: '',
        pod: POD.float64,
        extent: vals.length,
        bytes: f64(vals),
      },
    )
  return {
    name,
    meta: XFORM,
    properties: [
      { kind: 'compound', name: '.xform', meta: 'schema=AbcGeom_Xform_v3', children: inner },
    ],
    children,
  }
}

/**
 * A `PolyMesh`: its points `P`, its faces as `.faceCounts` and `.faceIndices` — clockwise seen
 * from outside, Alembic's winding, so each face is written backwards —, a normal per face corner
 * `N`, as Maya's `AbcExport` writes it, the UVs indexed per face corner `uv`, and one
 * `FaceSet` child naming its material. Alembic has a schema for materials (`AbcMaterial`), which
 * this archive does not write and this compiler does not read: the face set's name is all the
 * paint that travels.
 */
function polyMesh(name: string, surface: Surface, paint: string): AbcObject {
  const faces = surface.faces.map((face) => [...face].reverse())
  const normals = surface.normals.map((corners) => [...corners].reverse())
  const uvIndices = surface.faceUvs.map((corners) => [...corners].reverse())
  const geom: Property[] = [
    {
      kind: 'scalar',
      name: '.selfBnds',
      meta: 'interpretation=box',
      pod: POD.float64,
      extent: 6,
      bytes: f64(bounds(surface.points)),
    },
    {
      kind: 'array',
      name: 'P',
      meta: 'geoScope=vtx;interpretation=point',
      pod: POD.float32,
      extent: 3,
      bytes: f32(surface.points.flat()),
    },
    {
      kind: 'array',
      name: '.faceIndices',
      meta: '',
      pod: POD.int32,
      extent: 1,
      bytes: i32(faces.flat()),
    },
    {
      kind: 'array',
      name: '.faceCounts',
      meta: '',
      pod: POD.int32,
      extent: 1,
      bytes: i32(faces.map((face) => face.length)),
    },
    {
      kind: 'array',
      name: 'N',
      meta: 'arrayExtent=1;geoScope=fvr;interpretation=normal;isGeomParam=true;podExtent=3;podName=float32_t',
      pod: POD.float32,
      extent: 3,
      bytes: f32(normals.flat(2)),
    },
    {
      kind: 'compound',
      name: 'uv',
      meta: 'arrayExtent=1;geoScope=fvr;interpretation=vector;isGeomParam=true;podExtent=2;podName=float32_t',
      children: [
        {
          kind: 'array',
          name: '.vals',
          meta: 'interpretation=vector',
          pod: POD.float32,
          extent: 2,
          bytes: f32(surface.uvs.flat()),
        },
        {
          kind: 'array',
          name: '.indices',
          meta: '',
          pod: POD.uint32,
          extent: 1,
          bytes: u32(uvIndices.flat()),
        },
      ],
    },
  ]
  const faceset: AbcObject = {
    name: paint,
    meta: FACESET,
    properties: [
      {
        kind: 'compound',
        name: '.faceset',
        meta: 'schema=AbcGeom_FaceSet_v1;schemaBaseType=AbcGeom_GeomBase_v1',
        children: [
          {
            kind: 'array',
            name: '.faces',
            meta: '',
            pod: POD.int32,
            extent: 1,
            bytes: i32(faces.map((_, f) => f)),
          },
        ],
      },
    ],
    children: [],
  }
  return {
    name,
    meta: POLYMESH,
    properties: [
      {
        kind: 'compound',
        name: '.geom',
        meta: 'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1',
        children: geom,
      },
    ],
    children: [faceset],
  }
}

/**
 * The rocket as an Alembic archive on Ogawa, in metres and Y up as Alembic has no unit of its own:
 * the root group's six blocks (two versions, the top object, the archive's metadata, its time
 * samplings, the metadata table), an `Xform` per part and, under each that shows a surface, a
 * `PolyMesh` shape. The fins' shapes are three copies of the same bytes: the compiler, which reads
 * repeated content as one mesh, makes them instances again.
 */
export function alembicBytes(model: Rocket) {
  const objectOf = (name: string): AbcObject => {
    const part = model.parts.find((candidate) => candidate.name === name)!
    const children = model.parts
      .filter((child) => child.parent === name)
      .map((child) => objectOf(child.name))
    if (part.surface)
      children.unshift(polyMesh(`${name}Shape`, surfaceOf(model, part.surface), part.paint!))
    return xform(name, part.translation, part.turn, children)
  }
  const roots = model.parts.filter((part) => !part.parent).map((part) => objectOf(part.name))
  const file = new Ogawa(),
    table = new MetaTable()
  const top = writeObject(file, table, { name: '', meta: '', properties: [], children: roots })
  // One time sampling, the identity: one sample at time 0, a cycle of one second.
  const sampling = Buffer.concat([u32([1]), f64([1]), u32([1]), f64([0])])
  const root = file.group([
    file.data(i32([0])),
    file.data(i32([10700])),
    top,
    file.data(
      Buffer.from(
        `_ai_Application=${'Trillion3D site, scripts/docs/examples/interchange-binary.ts'};_ai_Description=A toy rocket`,
      ),
    ),
    file.data(sampling),
    file.data(table.bytes()),
  ])
  return file.close(root)
}

export async function writeAlembic(model: Rocket, directory: string) {
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, 'rocket.abc'), alembicBytes(model))
}
