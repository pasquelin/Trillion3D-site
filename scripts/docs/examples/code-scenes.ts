import { writeAvenue } from './avenue.ts'
import { writeChalet } from './chalet.ts'
import { writeChessObj } from './chess-obj.ts'
import { writeChessSet } from './chess-set.ts'
import { writeCookedBlocks } from './cooked-blocks.ts'
import { writeCourtyard } from './courtyard.ts'
import { writeDistrict } from './district.ts'
import { writeFlag } from './flag.ts'
import { writeForest } from './forest.ts'
import { writeMannequin } from './mannequin.ts'
import { writeOneTree } from './one-tree.ts'
import { writeRing } from './ring.ts'
import { writeSparks } from './sparks.ts'
import { writeTerrain } from './terrain.ts'
import { writeTerrainTiles } from './terrain-tiles.ts'

/** A scene modelled in code: it reads no model, its writer draws every file of its folder. */
const inCode =
  (write: (directory: string) => Promise<void>) => (_models: string, directory: string) =>
    write(directory)

/** The example scenes modelled in code, beside the imported models of `models.ts`. */
export const codeScenes = {
  'a-model-from-obj': inCode(writeChessObj),
  'a-model-from-usdz': inCode(writeChessSet),
  'compressed-textures': inCode(writeCourtyard),
  'detail-by-pixel-error': inCode(writeAvenue),
  'ten-thousand-objects': inCode(writeRing),
  terrain: inCode(writeTerrain),
  'terrain-tiles': inCode(writeTerrainTiles),
  flag: inCode(writeFlag),
  chalet: inCode(writeChalet),
  'instanced-gltf': inCode(writeForest),
  'a-forest-of-one-tree': inCode(writeOneTree),
  'cooked-blocks': inCode(writeCookedBlocks),
  'long-district': inCode(writeDistrict),
  'particles-responsive': inCode(writeSparks),
  mannequin: inCode(writeMannequin),
}
