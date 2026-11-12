import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { Paint, Rocket, Surface, Vec3 } from './interchange.ts'

/**
 * The rocket of `interchange.ts` in the three text formats of `a-rocket-from-five-tools`: an FBX
 * laid out as a DCC exports one, a Maya ASCII scene, and a Unity project placing that FBX in a
 * scene with materials of its own — written by script, every number in the file's own unit and
 * frame; nothing in them is read back from another format. The `.ma` departs from what Maya itself
 * writes in two places, both said where they are written (`mayaMesh`): this compiler's reader
 * refuses or mis-shades Maya's own form there today (reported).
 */

/** A number as a text format prints it: six decimals at most, no trailing zero, no `-0`. */
const num = (value: number) => String(Math.round(value * 1e6) / 1e6 + 0)
const list = (values: readonly number[]) => values.map(num).join(',')

/** The writer's name, which each file records where its format keeps one. */
const WRITER = 'Trillion3D site, scripts/docs/examples/interchange-text.ts'

const surfaceOf = (model: Rocket, name: string): Surface => {
  const found = model.surfaces.find((surface) => surface.name === name)
  if (!found) throw new Error(`no surface ${name}`)
  return found
}
const scaled = (v: Vec3, by: number): Vec3 => [v[0] * by, v[1] * by, v[2] * by]

async function written(path: string, text: string) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

// ---------------------------------------------------------------------------------------------
// FBX
// ---------------------------------------------------------------------------------------------

/** An FBX array property, `*count { a: … }`, as the ASCII form writes one. */
const fbxArray = (name: string, values: readonly number[], depth: string) =>
  `${depth}${name}: *${values.length} {\n${depth}\ta: ${list(values)}\n${depth}} `

/**
 * The rocket as an ASCII FBX 7.4, in centimetres and Y up as Maya and 3ds Max export it: a
 * `Geometry` per surface — its points, its polygons (the last corner of each written `-(i + 1)`),
 * a normal and a UV per polygon corner and one material for all —, a `Model` per part posed by its
 * `Lcl Translation` and `Lcl Rotation`, the groups `Null`s, a Phong `Material` per paint, and the
 * `Connections` that hang each on its parent. The three fins are one geometry connected to three
 * models: FBX instancing.
 */
export function fbxText(model: Rocket) {
  const CM = 100
  let next = 1_000_000
  const ids = new Map<string, number>()
  const id = (key: string) => {
    if (!ids.has(key)) ids.set(key, next++)
    return ids.get(key)!
  }
  const objects: string[] = [],
    links: string[] = []
  const used = new Set(model.parts.map((part) => part.surface).filter(Boolean) as string[])
  for (const name of used) {
    const surface = surfaceOf(model, name)
    const corners = surface.faces.flatMap((face) =>
      face.map((point, k) => (k === face.length - 1 ? -point - 1 : point)),
    )
    objects.push(
      `\tGeometry: ${id(`geometry:${name}`)}, "Geometry::${name}", "Mesh" {`,
      fbxArray(
        'Vertices',
        surface.points.flatMap((point) => scaled(point, CM)),
        '\t\t',
      ),
      fbxArray('PolygonVertexIndex', corners, '\t\t'),
      '\t\tGeometryVersion: 124',
      '\t\tLayerElementNormal: 0 {',
      '\t\t\tVersion: 102',
      '\t\t\tName: ""',
      '\t\t\tMappingInformationType: "ByPolygonVertex"',
      '\t\t\tReferenceInformationType: "Direct"',
      fbxArray('Normals', surface.normals.flat(2), '\t\t\t'),
      '\t\t}',
      '\t\tLayerElementUV: 0 {',
      '\t\t\tVersion: 101',
      '\t\t\tName: "UVMap"',
      '\t\t\tMappingInformationType: "ByPolygonVertex"',
      '\t\t\tReferenceInformationType: "IndexToDirect"',
      fbxArray('UV', surface.uvs.flat(), '\t\t\t'),
      fbxArray('UVIndex', surface.faceUvs.flat(), '\t\t\t'),
      '\t\t}',
      '\t\tLayerElementMaterial: 0 {',
      '\t\t\tVersion: 101',
      '\t\t\tName: ""',
      '\t\t\tMappingInformationType: "AllSame"',
      '\t\t\tReferenceInformationType: "IndexToDirect"',
      fbxArray('Materials', [0], '\t\t\t'),
      '\t\t}',
      '\t\tLayer: 0 {',
      '\t\t\tVersion: 100',
      ...['LayerElementNormal', 'LayerElementUV', 'LayerElementMaterial'].flatMap((type) => [
        '\t\t\tLayerElement:  {',
        `\t\t\t\tType: "${type}"`,
        '\t\t\t\tTypedIndex: 0',
        '\t\t\t}',
      ]),
      '\t\t}',
      '\t}',
    )
  }
  for (const part of model.parts) {
    const kind = part.surface ? 'Mesh' : 'Null'
    const [x, y, z] = scaled(part.translation, CM)
    objects.push(
      `\tModel: ${id(`model:${part.name}`)}, "Model::${part.name}", "${kind}" {`,
      '\t\tVersion: 232',
      '\t\tProperties70:  {',
      `\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${list([x, y, z])}`,
      `\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",0,${num(part.turn)},0`,
      '\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1',
      '\t\t\tP: "DefaultAttributeIndex", "int", "Integer", "",0',
      '\t\t}',
      '\t\tShading: T',
      '\t\tCulling: "CullingOff"',
      '\t}',
    )
    links.push(
      `\tC: "OO",${id(`model:${part.name}`)},${part.parent ? id(`model:${part.parent}`) : 0}`,
    )
    if (part.surface)
      links.push(`\tC: "OO",${id(`geometry:${part.surface}`)},${id(`model:${part.name}`)}`)
    else {
      objects.push(
        `\tNodeAttribute: ${id(`null:${part.name}`)}, "NodeAttribute::", "Null" {`,
        '\t\tTypeFlags: "Null"',
        '\t}',
      )
      links.push(`\tC: "OO",${id(`null:${part.name}`)},${id(`model:${part.name}`)}`)
    }
    if (part.paint)
      links.push(`\tC: "OO",${id(`material:${part.paint}`)},${id(`model:${part.name}`)}`)
  }
  // A Phong material, the FBX SDK's own: diffuse, specular, a shininess exponent and a reflection
  // factor. Phong has no metal: the reflection factor holds the paint's, which a reader may take or
  // leave. The exponent is the one DCC exporters write for a roughness r, 100 (1 − r)², which a
  // reader takes back as 1 − √(shininess / 100).
  for (const paint of model.paints) {
    const shininess = num(100 * (1 - paint.roughness) ** 2)
    const specular = paint.metallic > 0 ? paint.color : ([0.5, 0.5, 0.5] as Vec3)
    objects.push(
      `\tMaterial: ${id(`material:${paint.name}`)}, "Material::${paint.name}", "" {`,
      '\t\tVersion: 102',
      '\t\tShadingModel: "phong"',
      '\t\tMultiLayer: 0',
      '\t\tProperties70:  {',
      `\t\t\tP: "DiffuseColor", "Color", "", "A",${list(paint.color)}`,
      '\t\t\tP: "DiffuseFactor", "Number", "", "A",1',
      `\t\t\tP: "SpecularColor", "Color", "", "A",${list(specular)}`,
      '\t\t\tP: "SpecularFactor", "Number", "", "A",1',
      `\t\t\tP: "Shininess", "Number", "", "A",${shininess}`,
      `\t\t\tP: "ShininessExponent", "Number", "", "A",${shininess}`,
      `\t\t\tP: "ReflectionFactor", "Number", "", "A",${num(paint.metallic)}`,
      '\t\t}',
      '\t}',
    )
  }
  const counts = {
    Model: model.parts.length,
    NodeAttribute: model.parts.filter((part) => !part.surface).length,
    Geometry: used.size,
    Material: model.paints.length,
  }
  return [
    '; FBX 7.4.0 project file',
    '; ----------------------------------------------------',
    '',
    'FBXHeaderExtension:  {',
    '\tFBXHeaderVersion: 1003',
    '\tFBXVersion: 7400',
    `\tCreator: "${WRITER}"`,
    '}',
    'GlobalSettings:  {',
    '\tVersion: 1000',
    '\tProperties70:  {',
    '\t\tP: "UpAxis", "int", "Integer", "",1',
    '\t\tP: "UpAxisSign", "int", "Integer", "",1',
    '\t\tP: "FrontAxis", "int", "Integer", "",2',
    '\t\tP: "FrontAxisSign", "int", "Integer", "",1',
    '\t\tP: "CoordAxis", "int", "Integer", "",0',
    '\t\tP: "CoordAxisSign", "int", "Integer", "",1',
    '\t\tP: "OriginalUpAxis", "int", "Integer", "",1',
    '\t\tP: "OriginalUpAxisSign", "int", "Integer", "",1',
    // One unit is one centimetre: the scale factor counts centimetres per unit.
    '\t\tP: "UnitScaleFactor", "double", "Number", "",1',
    '\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",1',
    '\t}',
    '}',
    'Definitions:  {',
    '\tVersion: 100',
    `\tCount: ${Object.values(counts).reduce((sum, count) => sum + count, 0)}`,
    ...Object.entries(counts).map(
      ([type, count]) => `\tObjectType: "${type}" {\n\t\tCount: ${count}\n\t}`,
    ),
    '}',
    'Objects:  {',
    ...objects,
    '}',
    'Connections:  {',
    ...links,
    '}',
    '',
  ].join('\n')
}

export async function writeFbx(model: Rocket, directory: string) {
  await written(resolve(directory, 'rocket.fbx'), fbxText(model))
}

// ---------------------------------------------------------------------------------------------
// Maya ASCII
// ---------------------------------------------------------------------------------------------

/** A Maya `setAttr` of many values, wrapped as Maya wraps them, several values a line. */
function setMany(
  attribute: string,
  count: number,
  type: string,
  values: readonly number[],
  stride: number,
) {
  const lines: string[] = []
  for (let at = 0; at < values.length; at += stride * 4)
    lines.push(
      `\t\t${values
        .slice(at, at + stride * 4)
        .map(num)
        .join(' ')}`,
    )
  const typed = type ? ` -type "${type}"` : ''
  return `\tsetAttr -s ${count} "${attribute}[0:${count - 1}]"${typed}\n${lines.join('\n')};`
}

/** A mesh's normals `.n`, in either of the two layouts this compiler's reader takes: one a point on
 *  a smooth surface, where every corner of a point shares it, else one a face corner, in face
 *  order. Maya itself writes one a face corner on every mesh; but the reader then gives each corner
 *  a vertex of its own, and the build, which rebuilds normals over the corners that share a vertex,
 *  facets the surface (reported). One a point keeps the smooth surfaces smooth. */
function normals(surface: Surface, corners: number) {
  if (!surface.smooth) return setMany('.n', corners, 'float3', surface.normals.flat(2), 3)
  const shared: number[] = new Array(surface.points.length * 3).fill(0)
  surface.faces.forEach((face, f) =>
    face.forEach((point, k) => shared.splice(point * 3, 3, ...surface.normals[f][k])),
  )
  return setMany('.n', surface.points.length, 'float3', shared, 3)
}

/**
 * A `mesh` node's attributes in Maya's layout: the UV set, the points `.vt`, the edges `.ed` — each
 * its two points and its smoothing, 1 for a soft edge and 0 for a hard one, as Maya writes them (a
 * cube's edges 0, a sphere's 1; this compiler's reader takes a non-zero third number for a hard
 * edge, reported, but reads it only when `.n` is absent, which it never is here) —, the normals
 * `.n` (`normals`), and the faces `.fc`, each a loop of signed edges (`-(i + 1)` walks edge `i`
 * backwards) and the UVs of its corners.
 */
function mayaMesh(surface: Surface, scale: number) {
  const edges: [number, number][] = [],
    known = new Map<string, number>()
  const signed = (a: number, b: number) => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`
    let rank = known.get(key)
    if (rank === undefined) {
      rank = edges.push([a, b]) - 1
      known.set(key, rank)
    }
    return edges[rank][0] === a ? rank : -rank - 1
  }
  const faces = surface.faces.map((face, f) => {
    const loop = face.map((point, k) => signed(point, face[(k + 1) % face.length]))
    return `\t\tf ${face.length} ${loop.join(' ')}\n\t\tmu 0 ${face.length} ${surface.faceUvs[f].join(' ')}`
  })
  const corners = surface.faces.reduce((sum, face) => sum + face.length, 0)
  const soft = surface.smooth ? 1 : 0
  return [
    '\tsetAttr -k off ".v";',
    '\tsetAttr ".vir" yes;',
    '\tsetAttr ".vif" yes;',
    '\tsetAttr ".uvst[0].uvsn" -type "string" "map1";',
    setMany('.uvst[0].uvsp', surface.uvs.length, 'float2', surface.uvs.flat(), 2),
    '\tsetAttr ".cuvs" -type "string" "map1";',
    setMany(
      '.vt',
      surface.points.length,
      '',
      surface.points.flatMap((point) => scaled(point, scale)),
      3,
    ),
    setMany(
      '.ed',
      edges.length,
      '',
      edges.flatMap(([a, b]) => [a, b, soft]),
      3,
    ),
    normals(surface, corners),
    // Maya adds `-ch <corners>`, a capacity hint MEL does not need: this compiler's reader does not
    // know that flag and takes its number for the attribute, which loses every face (reported).
    `\tsetAttr -s ${faces.length} ".fc[0:${faces.length - 1}]" -type "polyFaces"\n${faces.join('\n')};`,
  ].join('\n')
}

/**
 * The rocket as a Maya ASCII scene in centimetres: a `transform` per part under the `Rocket` group,
 * a `mesh` shape under each that shows a surface, the second and third fins hanging the first
 * fin's shape by `parent -add` (Maya's instances), a `standardSurface` per paint and its
 * `shadingEngine`, and the `connectAttr` lines that put each shape in its paint's set.
 */
export function mayaText(model: Rocket) {
  const CM = 100
  const lines = [
    '//Maya ASCII 2024 scene',
    '//Name: rocket.ma',
    '//Codeset: UTF-8',
    'requires maya "2024";',
    'currentUnit -l centimeter -a degree -t film;',
    `fileInfo "writer" "${WRITER}";`,
  ]
  const path = (name: string): string => {
    const part = model.parts.find((candidate) => candidate.name === name)!
    return part.parent ? `${path(part.parent)}|${name}` : `|${name}`
  }
  const shapes = new Map<string, string>()
  const instanced: [string, string][] = []
  const members: [string, string][] = []
  for (const part of model.parts) {
    lines.push(
      `createNode transform -n "${part.name}"${part.parent ? ` -p "${part.parent}"` : ''};`,
    )
    if (part.translation.some((value) => value !== 0))
      lines.push(
        `\tsetAttr ".t" -type "double3" ${scaled(part.translation, CM).map(num).join(' ')} ;`,
      )
    if (part.turn) lines.push(`\tsetAttr ".r" -type "double3" 0 ${num(part.turn)} 0 ;`)
    if (!part.surface) continue
    const shape = shapes.get(part.surface)
    if (shape) {
      instanced.push([shape, part.name])
      continue
    }
    const name = `${part.name}Shape`
    shapes.set(part.surface, `${path(part.name)}|${name}`)
    lines.push(
      `createNode mesh -n "${name}" -p "${part.name}";`,
      mayaMesh(surfaceOf(model, part.surface), CM),
    )
    members.push([`${path(part.name)}|${name}`, part.paint!])
  }
  for (const [shape, host] of instanced) lines.push(`parent -s -nc -r -add "${shape}" "${host}";`)
  for (const paint of model.paints) {
    lines.push(
      `createNode standardSurface -n "${paint.name}";`,
      `\tsetAttr ".bc" -type "float3" ${paint.color.map(num).join(' ')} ;`,
      `\tsetAttr ".mt" ${num(paint.metallic)};`,
      `\tsetAttr ".sr" ${num(paint.roughness)};`,
      `createNode shadingEngine -n "${paint.name}SG";`,
      '\tsetAttr ".ihi" 0;',
      '\tsetAttr ".ro" yes;',
    )
  }
  for (const paint of model.paints)
    lines.push(`connectAttr "${paint.name}.oc" "${paint.name}SG.ss";`)
  for (const [shape, paint] of members)
    lines.push(`connectAttr "${shape}.iog" "${paint}SG.dsm" -na;`)
  lines.push('// End of rocket.ma', '')
  return lines.join('\n')
}

export async function writeMaya(model: Rocket, directory: string) {
  await written(resolve(directory, 'rocket.ma'), mayaText(model))
}

// ---------------------------------------------------------------------------------------------
// Unity
// ---------------------------------------------------------------------------------------------

/** A stable GUID for an asset, as Unity's `.meta` writes one: 32 hexadecimal digits. */
const guidOf = (asset: string) => createHash('md5').update(`interchange/${asset}`).digest('hex')

/** A stable 64-bit `fileID` for an object a model import makes, as a signed decimal. */
const fileIdOf = (key: string) =>
  BigInt.asIntN(
    64,
    BigInt(`0x${createHash('sha256').update(key).digest('hex').slice(0, 16)}`),
  ).toString()

/** Unity's class ids of the objects a model import makes for a part. */
const CLASSES = { GameObject: 1, Transform: 4, MeshRenderer: 23, MeshFilter: 33, Mesh: 43 }

const YAML_HEAD = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n'

/** sRGB encoding of a linear channel: Unity keeps a material's colours as its inspector shows them. */
const encoded = (linear: number) =>
  linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055

/** A `.mat` of Unity's built-in Standard shader (`fileID: 46`) for `paint`. */
function unityMaterial(paint: Paint) {
  const [r, g, b] = paint.color.map(encoded)
  return `${YAML_HEAD}--- !u!21 &2100000
Material:
  serializedVersion: 8
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_Name: ${paint.name}
  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}
  m_ValidKeywords: []
  m_InvalidKeywords: []
  m_LightmapFlags: 4
  m_EnableInstancingVariants: 0
  m_DoubleSidedGI: 0
  m_CustomRenderQueue: -1
  stringTagMap: {}
  disabledShaderPasses: []
  m_SavedProperties:
    serializedVersion: 3
    m_TexEnvs: []
    m_Ints: []
    m_Floats:
    - _Glossiness: ${num(1 - paint.roughness)}
    - _Metallic: ${num(paint.metallic)}
    - _Mode: 0
    m_Colors:
    - _Color: {r: ${num(r)}, g: ${num(g)}, b: ${num(b)}, a: 1}
    - _EmissionColor: {r: 0, g: 0, b: 0, a: 1}
  m_BuildTextureStacks: []
`
}

/** A `.meta` for an asset Unity imports with its default importer. */
const plainMeta = (asset: string, importer: string, extra = '') =>
  `fileFormatVersion: 2\nguid: ${guidOf(asset)}\n${importer}:\n${extra}  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`

/**
 * The FBX's `.meta`: its `ModelImporter` settings — the file's unit kept (`useFileScale`), no
 * extra scale —, and the table that names each object the import makes by the `fileID` a scene
 * cites it by (`internalIDToNameTable`).
 */
function modelMeta(model: Rocket) {
  const rows: string[] = []
  for (const part of model.parts) {
    const classes = part.surface ? Object.entries(CLASSES) : Object.entries(CLASSES).slice(0, 2)
    for (const [kind, classId] of classes) {
      const name = kind === 'Mesh' ? part.surface! : part.name
      rows.push(`  - first:\n      ${classId}: ${fileIdOf(`${kind}:${name}`)}\n    second: ${name}`)
    }
  }
  return `fileFormatVersion: 2
guid: ${guidOf('Assets/Models/Rocket.fbx')}
ModelImporter:
  serializedVersion: 22200
  internalIDToNameTable:
${[...new Set(rows)].join('\n')}
  externalObjects: {}
  materials:
    materialImportMode: 2
    materialName: 0
    materialSearch: 1
    materialLocation: 1
  meshes:
    lODScreenPercentages: []
    globalScale: 1
    meshCompression: 0
    addColliders: 0
    useSRGBMaterialColor: 1
    sortHierarchyByName: 1
    importVisibility: 1
    importBlendShapes: 1
    importCameras: 1
    importLights: 1
    swapUVChannels: 0
    generateSecondaryUV: 0
    useFileUnits: 1
    keepQuads: 0
    weldVertices: 1
    bakeAxisConversion: 0
    useFileScale: 1
  importAnimation: 0
  userData:
  assetBundleName:
  assetBundleVariant:
`
}

/** A GameObject and its Transform, and the components that follow them, as a scene holds them. */
function unityObject(
  id: number,
  name: string,
  position: Vec3,
  rotation: readonly number[],
  components: string[],
) {
  const [x, y, z] = position,
    [qx, qy, qz, qw] = rotation
  return `--- !u!1 &${id}
GameObject:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  serializedVersion: 6
  m_Component:
  - component: {fileID: ${id + 1}}
${components.map((_, k) => `  - component: {fileID: ${id + 2 + k}}`).join('\n')}
  m_Layer: 0
  m_Name: ${name}
  m_TagString: Untagged
  m_Icon: {fileID: 0}
  m_NavMeshLayer: 0
  m_StaticEditorFlags: 0
  m_IsActive: 1
--- !u!4 &${id + 1}
Transform:
  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: {fileID: 0}
  m_PrefabInstance: {fileID: 0}
  m_PrefabAsset: {fileID: 0}
  m_GameObject: {fileID: ${id}}
  serializedVersion: 2
  m_LocalRotation: {x: ${num(qx)}, y: ${num(qy)}, z: ${num(qz)}, w: ${num(qw)}}
  m_LocalPosition: {x: ${num(x)}, y: ${num(y)}, z: ${num(z)}}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_ConstrainProportionsScale: 0
  m_Children: []
  m_Father: {fileID: 0}
${components.map((body, k) => body.replace('&ID', `&${id + 2 + k}`).replace('GAMEOBJECT', String(id))).join('')}`
}

/**
 * The scene: a camera and a sun, as every new Unity scene starts, and the rocket model placed as a
 * prefab instance of its FBX — at the origin, every renderer's material slot given a material of
 * the project (`m_Materials.Array.data[0]`), as one drags a model in and paints it in Unity.
 */
function unityScene(model: Rocket) {
  const fbx = guidOf('Assets/Models/Rocket.fbx')
  const target = (kind: keyof typeof CLASSES, name: string) =>
    `{fileID: ${fileIdOf(`${kind}:${name}`)}, guid: ${fbx}, type: 3}`
  const change = (on: string, path: string, value: string, reference = '{fileID: 0}') =>
    `    - target: ${on}\n      propertyPath: ${path}\n      value: ${value}\n      objectReference: ${reference}`
  const root = target('Transform', 'Rocket')
  const changes = [
    change(target('GameObject', 'Rocket'), 'm_Name', 'Rocket'),
    ...['x', 'y', 'z'].map((axis) => change(root, `m_LocalPosition.${axis}`, '0')),
    ...['x', 'y', 'z'].map((axis) => change(root, `m_LocalRotation.${axis}`, '0')),
    change(root, 'm_LocalRotation.w', '1'),
    ...model.parts
      .filter((part) => part.paint)
      .map((part) =>
        change(
          target('MeshRenderer', part.name),
          'm_Materials.Array.data[0]',
          '',
          `{fileID: 2100000, guid: ${guidOf(`Assets/Materials/${part.paint}.mat`)}, type: 2}`,
        ),
      ),
  ]
  const camera = `--- !u!20 &ID
Camera:
  m_ObjectHideFlags: 0
  m_GameObject: {fileID: GAMEOBJECT}
  m_Enabled: 1
  serializedVersion: 2
  m_ClearFlags: 1
  m_BackGroundColor: {r: 0.19215687, g: 0.3019608, b: 0.4745098, a: 0}
  near clip plane: 0.3
  far clip plane: 1000
  field of view: 60
  orthographic: 0
`
  const sun = `--- !u!108 &ID
Light:
  m_ObjectHideFlags: 0
  m_GameObject: {fileID: GAMEOBJECT}
  m_Enabled: 1
  serializedVersion: 10
  m_Type: 1
  m_Color: {r: 1, g: 0.95686275, b: 0.8392157, a: 1}
  m_Intensity: 1
  m_Shadows:
    m_Type: 2
`
  return `${YAML_HEAD}${unityObject(100, 'Main Camera', [0, 1, -10], [0, 0, 0, 1], [camera])}${unityObject(
    200,
    'Directional Light',
    [0, 3, 0],
    [0.40821788, -0.23456968, 0.10938163, 0.8754261],
    [sun],
  )}--- !u!1001 &300
PrefabInstance:
  m_ObjectHideFlags: 0
  serializedVersion: 2
  m_Modification:
    serializedVersion: 3
    m_TransformParent: {fileID: 0}
    m_Modifications:
${changes.join('\n')}
    m_RemovedComponents: []
    m_RemovedGameObjects: []
    m_AddedGameObjects: []
    m_AddedComponents: []
  m_SourcePrefab: {fileID: 100100000, guid: ${fbx}, type: 3}
`
}

/**
 * A Unity project as its `Assets` folder holds it: the FBX of the rocket in `Models` with its
 * `.meta`, a `.mat` per paint in `Materials`, and the scene `LaunchPad.unity` in `Scenes`. The
 * compiler indexes every `.meta` by its GUID and walks the scene; the model is read by the FBX
 * driver, the materials by the Unity one, which replace those the FBX carried, slot by slot.
 */
export async function writeUnity(model: Rocket, directory: string) {
  const assets = resolve(directory, 'Assets')
  await written(resolve(assets, 'Models/Rocket.fbx'), fbxText(model))
  await written(resolve(assets, 'Models/Rocket.fbx.meta'), modelMeta(model))
  for (const paint of model.paints) {
    const file = `Materials/${paint.name}.mat`
    await written(resolve(assets, file), unityMaterial(paint))
    await written(
      resolve(assets, `${file}.meta`),
      plainMeta(`Assets/${file}`, 'NativeFormatImporter', '  mainObjectFileID: 2100000\n'),
    )
  }
  await written(resolve(assets, 'Scenes/LaunchPad.unity'), unityScene(model))
  await written(
    resolve(assets, 'Scenes/LaunchPad.unity.meta'),
    plainMeta('Assets/Scenes/LaunchPad.unity', 'DefaultImporter'),
  )
  for (const folder of ['Models', 'Materials', 'Scenes'])
    await written(
      resolve(assets, `${folder}.meta`),
      `fileFormatVersion: 2\nguid: ${guidOf(`Assets/${folder}`)}\nfolderAsset: yes\nDefaultImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n`,
    )
}
