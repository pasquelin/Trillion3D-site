/**
 * The example kit, served beside the engine as `runtime/kit.js`: what an example page needs
 * around its render and nothing of the engine — a settings panel it declares in a few lines,
 * a corner of the frame's measured counters on the page's first world, a game's loading screen
 * (`loadingCover.ts`), its menu and pause while the mouse is free,
 * the point the pointer shows on the ground, a click told from a drag, a press and a hover whose
 * answer comes a frame later, a video file the viewer picks, and a seeded sequence that places
 * the same scene on every run, noise to make sounds
 * from, and a card that names the error an example stops on, and a banner at the top of the
 * frame for the line of what to do and the news the example gives (`banner.ts`). Its words, and the page's own, are read in
 * the reader's language before the example runs (`words.ts`), and the engine's loading indicator
 * is given its words in that language (`setLoadingWords`). And the pieces several examples
 * build, made with the engine families the page hands them: vehicles to drive (`vehicles.ts`) and
 * pictures painted pixel by pixel (`painted.ts`). The
 * engine's instruments are the stats panel's (`stats.ts`): its `why` tab, opened on the engine
 * workbench page (`workbench`) and on any example asked `?workbench`. The page's scene goes to
 * the hosting page as glTF when it asks, for an editor project (`projectExport.ts`); a frame its
 * host hides draws nothing, as a hidden document (`hostVisibility.ts`).
 */
import { setLoadingWords } from '#engine/packages/sdk-browser/src/session/world/loading/pageWords.ts'
import { announceWhatToDo } from './banner.ts'
import { watchFailures } from './failure.ts'
import { statsOnPageWorlds, workbenchOnPageWorlds } from './stats.ts'
import { loadingWords, loadWords } from './words.ts'
import './hostVisibility.ts'
import './projectExport.ts'

watchFailures()
statsOnPageWorlds()
workbenchOnPageWorlds()
await loadWords(document)
// The engine's loading indicator over every world of the page, in the page's language: given once
// the words are read, before the page's own code makes its first world (it waits on this module).
// The module is the engine's own, a chunk both runtime files share: one set of words a page.
setLoadingWords(loadingWords())
announceWhatToDo()

export { announce } from './banner.ts'
export { controls, viewModes, type ControlSpec, type ControlValues } from './controls.ts'
export {
  addSource,
  irradianceAt,
  luminance,
  panoramaDirection,
  projectBands,
  srgbByte,
  turnBands,
} from './irradiance.ts'
export { loadingCover } from './loadingCover.ts'
export { playPickedVideo } from './media.ts'
export { leafTexture, matcapBall } from './painted.ts'
export { circling, ease, flights, mix, opening } from './opening.ts'
export { physicsReadouts } from './physicsReadouts.ts'
export { perFrame } from './perFrame.ts'
export {
  canvasRay,
  hover,
  latestOnly,
  onClick,
  onPress,
  pointerOnPlane,
  pointerRay,
} from './pointer.ts'
export { seeded, sineHash, valueNoise } from './random.ts'
export { stage } from './stage.ts'
export { readout } from './readout.ts'
export { vehicles } from './vehicles.ts'
export { brownNoise, whiteNoise } from './sound.ts'
export { stats, workbench } from './stats.ts'
export { tour } from './tour.ts'
export { healthCheck, showVerdict } from './verdict.ts'
export { exampleId, language, words } from './words.ts'
export { isCapture, play, type Game, type PlayOptions } from './play.ts'
export type { GameKey, GameOption } from './gameMenu.ts'
