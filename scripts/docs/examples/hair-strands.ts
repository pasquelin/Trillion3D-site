import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { HairGroupsOption } from '#engine/packages/sdk-core/src/contracts/hairGroupsOptions.ts'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import type { Triple } from '../../../site/examples/groom/bust.ts'
import { growCrop, growStrands } from '../../../site/examples/groom/strands.ts'
import { seeded } from '../../../site/examples/kit/random.ts'
import { fromGeometry, merge, moved } from './mesh.ts'
import { snap } from './random.ts'
import { usdMesh } from './usdz.ts'

// The hair scenes: heads of hair as a USD text layer keeps them — millimetres, Y up —, one
// `BasisCurves` prim whose curves are the strands the examples' groom grows
// (`site/examples/groom/`), and the plinths the heads of the page stand on. The compiler packs the
// curves into the scene's groom, in the place the file gives them.

/** The groom of one head: its strands, how far aside the head stands and, where the file cuts its
 *  curves into groups, the number of its own. */
interface Groom {
  strands: Triple[][]
  aside: number
  group?: number
}

/** A length in metres, in the layer's millimetres, to a tenth. */
const millimetres = (value: number) => Math.round(snap(value) * 10_000) / 10 + 0

/** The layer `name` of `grooms`, their strands `width` thick, and a plinth at each of `stands`:
 *  millimetres. */
function hairLayer(name: string, grooms: Groom[], width: number, stands: number[]) {
  const curves = grooms.flatMap(({ strands, aside, group }) =>
    strands.map((strand) => ({ strand, aside, group })),
  )
  const points = curves.flatMap(({ strand, aside }) =>
    strand.map(([x, y, z]) => `(${millimetres(x) + aside},${millimetres(y)},${millimetres(z)})`),
  )
  const groups = grooms.some(({ group }) => group !== undefined)
    ? `
        int[] primvars:groom_group_id = [${curves.map(({ group = 0 }) => group).join(', ')}] (
            interpolation = "uniform"
        )`
    : ''
  const plinth = fromGeometry(geometry.cylinder(130, 150, 600, 64))
  const plinths = merge(stands.map((x) => moved(plinth, [x, -230, 0])))
  return `#usda 1.0
(
    defaultPrim = "${name}"
    metersPerUnit = 0.001
    upAxis = "Y"
    doc = "A head of hair grown in code for the Trillion3D examples. Self-made, CC0."
)

def Xform "${name}"
{
    def Material "Lacquer"
    {
        token outputs:surface.connect = </${name}/Lacquer/Surface.outputs:surface>
        def Shader "Surface"
        {
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor = (0.011, 0.01, 0.012)
            float inputs:roughness = 0.35
            token outputs:surface
        }
    }

    def Xform "Stand"
    {
${usdMesh('Plinths', plinths, `/${name}/Lacquer`)}    }

    def BasisCurves "Hair"
    {
        uniform token type = "cubic"
        uniform token basis = "catmullRom"
        uniform token wrap = "pinned"
        int[] curveVertexCounts = [${curves.map(({ strand }) => strand.length).join(', ')}]
        point3f[] points = [${points.join(',')}]
        float[] widths = [${curves.map(() => width).join(', ')}] (
            interpolation = "uniform"
        )${groups}
    }
}
`
}

/** The roots spread over the head, half of them below the hairline and left bare: a real head has
 *  ten times as many hairs, each a third as thick. */
const STRANDS = 20_000

/** `hair-in-strands`: one head of long hair, beside the plinth of a head in cards. */
export async function writeHairStrands(directory: string) {
  const strands = growStrands(STRANDS, seeded(7))
  const layer = hairLayer('HairInStrands', [{ strands, aside: -290 }], 0.22, [-290, 290])
  await writeFile(resolve(directory, 'hair.usda'), layer)
}

/** How the compiler takes the groups of `hair-in-groups`, by their numbers in the file: what a group
 *  leaves out, and all of group 0, follows the page's own settings. */
export const CROP_GROUPS: HairGroupsOption = {
  1: { stableRasterization: true },
  2: { scatterSceneLighting: true },
}

/** `hair-in-groups`: the same short cut on three heads, each head's hairs a group of the file. */
export async function writeHairGroups(directory: string) {
  const strands = growCrop(36_000, seeded(11))
  const asides = [-460, 0, 460]
  const grooms = asides.map((aside, group) => ({ strands, aside, group }))
  await writeFile(resolve(directory, 'hair.usda'), hairLayer('HairInGroups', grooms, 0.12, asides))
}
