/**
 * The engine's tools for agents and checks, as the few pages that use them import them
 * (`runtime/tools.js`): the `trillion3d/llm` entry — the tool definitions and the system prompt an
 * agent drives a world with, the worlds' settings schemas — and `compareImages`, the measured
 * difference of two images. Kept out of `runtime/engine.js`, which every page loads: the schemas
 * weigh some 880 KB.
 */
export * from '#engine/packages/sdk/llm.ts'
export { compareImages } from '#engine/packages/sdk-core/src/diagnostic/compareImages.ts'
