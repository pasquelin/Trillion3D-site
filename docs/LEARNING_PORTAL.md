# Learning portal maintenance

The learning portal, https://www.trillion3d.com, is a React application whose every page is a real
address (`/<locale>/<area>/<id>/`, the English home at the root), written in TypeScript under `site/` and built into `dist/site/`, which git
ignores, against the Trillion3D engine at the commit `package.json` pins (`trillion3d.commit`),
checked out under `.engine/` by `pnpm run engine` ([README](../README.md#the-engine)). This page is
a map: each rule lives in the header of the file named, which is the contract.

| Folder                                                        | Role                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `site/app/`                                                   | the portal: primitives `ui/`, layouts `layout/`, pages built only from both |
| `site/content/`, `site/demos/`                                | entries, API reference, examples list; per-entry demos                      |
| `site/i18n/`, `site/examples/i18n/`                           | the portal's and the examples' words, one file a language                   |
| `site/examples/`                                              | one standalone HTML file per example, and the kit (`site/examples/kit/`)    |
| `site/assets/`, `site/data/`, `site/styles/`                  | served as they are, or styles                                               |

## Build and preview

1. `pnpm build:docs` (`scripts/docs/build.ts`) writes `dist/site/`; every consumer builds the same
   tree through `buildSite()` in `scripts/docs/site.ts`. Its last step (`scripts/docs/pages.ts`)
   writes every page of every language at its address, with its title, description, canonical
   address, other languages, social card and structured data, and the sitemaps, `robots.txt` and
   `llms.txt`. The published build (`--published`) draws the portal in each page, in workers; a
   local build writes the heads alone, and the portal draws the page when it runs.
2. `pnpm docs:serve` (`scripts/docs/serve.ts`) builds, then serves `dist/site/` on
   `http://127.0.0.1:4177` (`PORT` overrides).
3. `pnpm docs:dev` (`scripts/docs/dev.ts`) serves the same tree, rebuilds what a change under
   `site/` or the engine's `.engine/packages/` reads, and reloads open pages.
4. `pnpm run build:native` builds the pinned engine's native compiler, then
   `pnpm run compile:caches` (`scripts/site-caches.ts`) compiles the scene caches git never tracks;
   `pnpm run check:site-types` holds `site/` to strict TypeScript.

### Deploy

`.github/workflows/site.yml` builds the site on every pull request and push, and publishes it on a
push to `main`; its comments state each step. A manual run publishes only from `main`:
`gh workflow run site.yml -f deploy=true --ref main`. The secrets it needs are in the
[README](../README.md#deploy). It never cooks the scene caches: it downloads those
`pnpm run publish:caches` published from the Mac, which a change of the pin, a scene or its options
asks for before the push to `main` (README, "Deploy").

## Add an example

1. Write `site/examples/<id>.html`: a `<canvas id="view">`, no import map, a module script
   importing from `../runtime/engine.js` and the kit `../runtime/kit.js` (`site/examples/kit/`).
   No visible word in the page: the words go in `site/examples/i18n/<code>.json`
   (`site/examples/kit/words.ts`). Live counters describe the current browser and scene, never a
   comparison.
2. A scene around an imported model: add the model once to `site/assets/examples/models/`, the
   scene to `scripts/docs/examples/models.ts`, the model's files (or folder) it serves unchanged
   to `LIBRARY_FILES` (`scripts/docs/examples/library.ts`; placing them writes the scene's
   `.gitignore`), credit it in `site/assets/examples/CREDITS.md`, then `pnpm build:native` and
   `node scripts/docs/examples-assets.ts <scene>`.
3. Add its entry to `site/content/gallery-roadmap.json`, in learning order within its theme, with the day it is
   `added` (`YYYY-MM-DD`, what the page's "Newest first" order sorts by); the
   entry statuses are stated in `site/app/examples/list.ts`.
4. Declare its thumbnail moment, `<meta name="thumbnail" content="3">`; it is captured by hand after the merges
   (`scripts/docs/examples-thumbnails.ts`, listed by `pnpm run check:thumbnails`), the PNG and the two
   WebP copies the pages show beside it, which need `cwebp` (`brew install webp`).

A scene too heavy to cook here lives in https://github.com/pasquelin/Trillion3D-openworld, served
under `/openworld/`.

### The charts section

Its examples are the engine's charts, small worlds made by code for one image or cadence problem,
listed by the engine's `bench/kit/charts/index.ts` and never in the site: the build serves the one
page `site/examples/charts/chart.html` at each chart's address, `examples/charts/<id>.html`
(`site/app/examples/list.ts`, `scripts/docs/site.ts`), and bundles the charts as
`runtime/charts.js`. A chart the engine adds takes, in every language, its words under
`site/examples/i18n/<code>.json` (`<id>.words`: `title`, `shows`, `right`, the engine's English),
its title in `gallery.titles`, and a word in the shared part `charts` for each new control; then its
thumbnail. `site/app/examples/charts.test.ts` fails until the site's English follows the engine's, and
while the shared part names a control or a choice no chart declares any more. The section's title is
`gallery.themes.charts` in `site/i18n/<code>.json` (« Mires » in French, "Test charts" in English).
A chart has no prompt: its world is the engine's code, and its page has no control that changes
the chart.

## Add or translate documentation

1. A guide or a note: an entry with a stable id in `site/content/entries/*.ts`, its words under
   `written.<id>` in every `site/i18n/<language>.json`. Names, signatures, module paths and code
   examples are never translated.
2. An API symbol: write its TSDoc, run `pnpm run generate:api`
   (`scripts/generate-api-reference.ts`), then add its text to every
   `site/content/reference/api.<language>.json`.
3. New interface text: a key in every dictionary, read with `useWords(locale)` (`site/app/i18n.ts`).

### Languages

A language is added by its `site/i18n/<language>.json` (with its `meta`, read by
`site/content/i18n/languages.inline.ts`), its `api.<language>.json` and its
`site/examples/i18n/<code>.json`. Two gates in `validate` hold the translations:
`pnpm run check:i18n` (`scripts/check-i18n.ts`) to English's keys, and
`pnpm run check:translations` (`scripts/check-translations.ts`) to English's text, with its
`--write` and `--accept <entry>` options.

## What the tests read from the site

- `tests/integration/documentation-portal.test.ts`: every entry's symbols are exported by the file
  it names, and every demo belongs to an entry.
- `site/app/examples/usage.test.ts`: an API entry's page names the ready examples that use it,
  read from their pages when the portal is built (`site/app/examples/usage.inline.ts`), and every
  main family names one.
- `scripts/docs/i18n.test.ts` and `scripts/docs/api-reference.test.ts`: the dictionaries keep the
  technical fields; the reference covers every export with its own summary.
- The gallery's observatory, regenerated by `pnpm docs:gallery`; the provenance of every asset in
  [ASSET_LICENSE_AUDIT.md](ASSET_LICENSE_AUDIT.md#licence-table-of-every-asset).

How the tests run: `pnpm run test:docs` (`scripts/docs/tests.ts`), every `*.test.ts` of the
repository.
