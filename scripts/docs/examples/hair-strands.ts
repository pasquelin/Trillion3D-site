import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { geometry } from '#engine/packages/sdk-core/src/world/geometry/index.ts'
import { growStrands } from '../../../site/examples/groom/strands.ts'
import { seeded } from '../../../site/examples/kit/random.ts'
import { fromGeometry, merge, moved } from './mesh.ts'
import { snap } from './random.ts'
import { usdMesh } from './usdz.ts'

/**
 * `hair-in-strands`: a head of hair as a USD text layer keeps it — millimetres, Y up —, one
 * `BasisCurves` prim whose curves are the strands the examples' groom grows
 * (`site/examples/groom/`), and the two plinths the heads of the page stand on. The compiler packs
 * the curves into the scene's groom, in the place the file gives them.
 */

/** The roots spread over the head, half of them below the hairline and left bare: a real head has
 *  ten times as many hairs, each a third as thick. */
const STRANDS = 20_000
/** A strand's width, and how far the head stands from the middle of the scene: millimetres. */
const WIDTH = 0.22,
  ASIDE = -290

/** A length in metres, in the layer's millimetres, to a tenth. */
const millimetres = (value: number) => Math.round(snap(value) * 10_000) / 10 + 0

export async function writeHairStrands(directory: string) {
  const strands = growStrands(STRANDS, seeded(7))
  const points = strands
    .flat()
    .map(([x, y, z]) => `(${millimetres(x) + ASIDE}, ${millimetres(y)}, ${millimetres(z)})`)
  const plinth = moved(fromGeometry(geometry.cylinder(130, 150, 600, 64)), [ASIDE, -230, 0])
  const plinths = merge([plinth, moved(plinth, [-2 * ASIDE, 0, 0])])
  const layer = `#usda 1.0
(
    defaultPrim = "HairInStrands"
    metersPerUnit = 0.001
    upAxis = "Y"
    doc = "A head of hair grown in code for the Trillion3D examples. Self-made, CC0."
)

def Xform "HairInStrands"
{
    def Material "Lacquer"
    {
        token outputs:surface.connect = </HairInStrands/Lacquer/Surface.outputs:surface>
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
${usdMesh('Plinths', plinths, '/HairInStrands/Lacquer')}    }

    def BasisCurves "Hair"
    {
        uniform token type = "cubic"
        uniform token basis = "catmullRom"
        uniform token wrap = "pinned"
        int[] curveVertexCounts = [${strands.map((strand) => strand.length).join(', ')}]
        point3f[] points = [${points.join(', ')}]
        float[] widths = [${strands.map(() => WIDTH).join(', ')}] (
            interpolation = "uniform"
        )
    }
}
`
  await writeFile(resolve(directory, 'hair.usda'), layer)
}
