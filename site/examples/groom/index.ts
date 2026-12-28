/**
 * The groom of the hair examples, served beside the engine and the kit as `runtime/groom.js`: a wig
 * maker's bust and the hair grown on it, in cards and in strands. Like the kit, it bundles nothing
 * of the engine: it gives arrays, and a page builds them with the engine families.
 *
 * - `bust.ts`: the bust, sculpted as a signed distance and meshed, and its hairline.
 * - `grow.ts`: a strand grown from its root over the bust, and the waves set in it.
 * - `cards.ts`: the hair as cards, and the picture of strands they wear.
 * - `strands.ts`: the hair strand by strand, which `scripts/docs/examples/hair-strands.ts` writes for
 *   the compiler.
 */
export { sculptBust } from './bust.ts'
export { growCards, paintCards } from './cards.ts'
