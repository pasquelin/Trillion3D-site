import { writeAnimals } from './animals.ts'
import { writeAvenue } from './avenue.ts'
import { writeBentRoad } from './bent-road.ts'
import { writeCafeFront } from './cafe-front.ts'
import { writeChalet } from './chalet.ts'
import { writeChessObj } from './chess-obj.ts'
import { writeChessSet } from './chess-set.ts'
import { writeCoastalCity } from './coastal-city.ts'
import { writeCookedBlocks } from './cooked-blocks.ts'
import { writeCourtyard } from './courtyard.ts'
import { writeCushion } from './cushion.ts'
import { writeDetailsBaked } from './details-baked.ts'
import { writeDistrict } from './district.ts'
import { writeFlag } from './flag.ts'
import { writeForest } from './forest.ts'
import { writeGlazedVase } from './glazed-vase.ts'
import { writeHairGroups, writeHairStrands } from './hair-strands.ts'
import { writeHamlets } from './hamlets.ts'
import { writeHandMadeMips } from './hand-made-mips.ts'
import { interchangeScenes } from './interchange.ts'
import { writeMirrorRoom } from './mirror-room.ts'
import { writeOneTree } from './one-tree.ts'
import { writeRing } from './ring.ts'
import { writeRoomLitInAdvance } from './room-lit-in-advance.ts'
import { writeSmoke } from './smoke.ts'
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
  // An invented port city of 2 × 2 km for a car chase, a world file of some six thousand actors
  // and the plan its page drives by (`coastal-city.ts`).
  'coastal-city': inCode(writeCoastalCity),
  'particles-responsive': inCode(writeSparks),
  'a-room-lit-in-advance': inCode(writeRoomLitInAdvance),
  'reflections-from-the-scene': inCode(writeMirrorRoom),
  'a-model-with-its-details-baked': inCode(writeDetailsBaked),
  'hand-made-mip-levels': inCode(writeHandMadeMips),
  'pictures-the-compiler-reads': inCode(writeCafeFront),
  'two-materials-one-mesh': inCode(writeGlazedVase),
  'a-road-bent-by-the-compiler': inCode(writeBentRoad),
  // One hamlet three times over, each copy stood in for far away by another HLOD layer.
  'hlod-layers': inCode(writeHamlets),
  // A velvet cushion of two morph targets, pressed and wrung, and the clip of their weights.
  cushion: inCode(writeCushion),
  // A horse and a crane, each a smooth mesh skinned to a skeleton that is no person's, breathing:
  // the compiler fits each a creature's ragdoll.
  animals: inCode(writeAnimals),
  // Hair, each strand a curve of a USD layer: a long head, and a short cut in three groups.
  'hair-in-strands': inCode(writeHairStrands),
  'hair-in-groups': inCode(writeHairGroups),
  // A bronze censer and its smoke, 24 volume files that play as one.
  'smoke-from-a-volume-file': inCode(writeSmoke),
  // One rocket in five files, FBX, Maya ASCII, .blend, Alembic, a Unity project: one scene each.
  ...interchangeScenes,
}
