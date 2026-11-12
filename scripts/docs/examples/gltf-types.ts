import type { PhysicsOption } from '#engine/packages/sdk-core/src/physics/options.ts'

/** The glTF shapes the example recipe writes, and the material row its scenes list. */

/** One material row, `[name, baseColor, metallic, roughness]`, as the example scenes list them;
 * a fifth field carries any other glTF material field the row needs. */
export type MaterialRow = readonly [
  name: string,
  baseColorFactor: readonly [number, number, number, number],
  metallicFactor: number,
  roughnessFactor: number,
  extra?: Partial<GltfMaterial>,
]

export interface BufferView {
  buffer: number
  byteOffset: number
  byteLength: number
  target?: number
}

export interface Accessor {
  bufferView: number
  componentType: number
  type: string
  count: number
  min?: readonly number[]
  max?: readonly number[]
}

export interface Primitive {
  material: number
  attributes: {
    POSITION: number
    NORMAL: number
    TEXCOORD_0?: number
    /** A skinned primitive's four joints a vertex, ranks in its node's skin, and their weights. */
    JOINTS_0?: number
    WEIGHTS_0?: number
  }
  indices: number
  /** Morph targets: each a displacement of every vertex, blended by the node's weights. */
  targets?: { POSITION: number }[]
}

/** An animation: each channel moves one node's `path` along the keys of its sampler. */
export interface GltfAnimation {
  name: string
  channels: { sampler: number; target: { node: number; path: string } }[]
  samplers: { input: number; output: number; interpolation: 'LINEAR' | 'STEP' }[]
}

export interface GltfMaterial {
  name: string
  doubleSided?: boolean
  pbrMetallicRoughness: {
    baseColorFactor?: readonly [number, number, number, number]
    metallicFactor?: number
    roughnessFactor?: number
    baseColorTexture?: { index: number }
  }
  normalTexture?: { index: number; scale: number }
  emissiveFactor?: readonly [number, number, number]
  alphaMode?: string
  alphaCutoff?: number
  extensions?: Record<string, unknown>
  extras?: Record<string, unknown>
}

/** The shape read from and written to `geometry.gltf`, the fields this recipe touches. */
export interface GltfDocument {
  asset: { version: string; generator: string; copyright?: string }
  scene?: number
  scenes: { nodes: number[] }[]
  nodes: GltfNode[]
  meshes: { name: string; primitives: Primitive[]; weights?: number[] }[]
  materials: GltfMaterial[]
  buffers: { uri: string; byteLength: number }[]
  bufferViews: BufferView[]
  accessors: Accessor[]
  images?: { uri: string }[]
  textures?: { sampler: number; source: number }[]
  samplers?: { magFilter: number; minFilter: number; wrapS: number; wrapT: number }[]
  animations?: GltfAnimation[]
  /** The skins: each the joint nodes a skinned mesh bends with, and their inverse bind matrices. */
  skins?: { name: string; joints: number[]; inverseBindMatrices: number; skeleton?: number }[]
  /** The document's physics: the `KHR_physics_rigid_bodies` matters, `KHR_implicit_shapes`. */
  extensions?: Record<string, unknown>
  extensionsUsed?: string[]
}

export interface GltfNode {
  name?: string
  mesh?: number
  /** The skin its mesh bends with. */
  skin?: number
  translation?: readonly number[]
  rotation?: readonly number[]
  scale?: readonly number[]
  children?: number[]
  /** What the compiler reads beside the node: a soft body's `physics` options, the HLOD group or
   *  layer its object enters (`HLOD_MARK`), whether its object streams in a partition cell
   *  (`spatiallyLoaded`, one of the object settings; `true` by default), the curve its mesh is
   *  bent along as it is cooked (`splineMesh`, the reference's spline mesh component's fields). */
  extras?: {
    physics?: PhysicsOption
    hlod?: string
    spatiallyLoaded?: boolean
    splineMesh?: Readonly<Record<string, readonly number[] | number | boolean | string>>
  }
  /** What the node declares: a rigid body (`KHR_physics_rigid_bodies`), its motion and its
   *  collider, or its mesh drawn once per pose (`EXT_mesh_gpu_instancing`). */
  extensions?: Record<string, unknown>
}
