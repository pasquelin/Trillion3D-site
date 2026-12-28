import type { KnipConfig } from 'knip'

// The site's entries: the portal, the examples' engine, tools, kit and chase (bundled by
// `scripts/docs/build-portal.ts` and `build-runtime.ts`), the tests, and the scripts `package.json` and the workflows run, which
// knip finds itself. The engine under `.engine/` is read, never checked here.
const config: KnipConfig = {
  entry: [
    'site/app/main.tsx',
    // Compiled by its path for the build's pages (`scripts/docs/pages.ts`).
    'site/app/prerender.tsx',
    'site/examples/engine.ts',
    'site/examples/tools.ts',
    'site/examples/kit/index.ts',
    'site/examples/chase/index.ts',
    'site/examples/groom/index.ts',
    '**/*.test.ts',
    // Run by hand: the example scenes' sources and thumbnails (`docs/LEARNING_PORTAL.md`), the
    // coastal city's key art, the IES files of a lamp, the first-load measurement of the site and
    // the Install page walkthrough, a Chrome proof, and the register's days of first publication.
    'scripts/docs/examples-assets.ts',
    'scripts/docs/examples/ies-profiles.ts',
    'scripts/docs/examples-thumbnails.ts',
    'scripts/docs/coastal-city-key-art.ts',
    'scripts/site-first-load.ts',
    'scripts/prove-install-page.ts',
    'scripts/docs/published-dates.ts',
  ],
  project: ['site/**/*.{ts,tsx}', 'scripts/**/*.ts', 'tests/**/*.ts', '*.ts'],
  // Other sessions' worktrees hold their own engine checkout and their own copy of this one.
  ignore: ['.engine/**', '.worktrees/**'],
  // A type shared by the declarations of its own file is part of that file's contract.
  ignoreExportsUsedInFile: { interface: true, type: true },
  // DaisyUI is loaded by Tailwind; the build copies SVG files of flag-icons by path
  // (`scripts/docs/build-flags.ts`), importing no module of it.
  ignoreDependencies: ['daisyui', 'flag-icons'],
}

export default config
