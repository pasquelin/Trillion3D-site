/**
 * The car chase, served beside the engine and the kit as `runtime/chase.js`: the game of
 * `a-coastal-city.html` and of the lots that grow it, as a module tree the page imports. Like the
 * kit, it bundles nothing of the engine: each piece builds with the engine families the page hands
 * it, and the few `packages/math` helpers it reads are the chunk the engine shares.
 *
 * - `cityPlan.ts`: the plan written beside the cooked city — its ground, roads, lanes, signals,
 *   views and starts.
 * - `look.ts`: the sky, the sun, the fog and the film's passes the city is drawn in
 *   (`lensKernel.ts`, the lens's own picture for the convolution bloom).
 * - `sea.ts`, `signals.ts`: what the page makes of the plan — the bay, the traffic signals.
 * - `car.ts`: the player's car and its streaming source.
 * - `shots.ts`, `film.ts`: the menu's flight and the opening film, cut from shots and played by the
 *   engine's sequence player through film cameras.
 * - `cameras.ts`, `roadside.ts`: the chase, hood and cinema cameras.
 * - `gamepad.ts`: a gamepad's pedals, wheel and buttons.
 * - `game.ts`: the three acts — the menu, the film, the drive — on the kit's menu.
 */
export { cinematicLook } from './look.ts'
export { chaseCar, coastalChase, readCityPlan } from './game.ts'
