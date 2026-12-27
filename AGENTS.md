# Trillion3D Site — agent rules

**The goal:** the site shows the Trillion3D engine, the product: every capability on a page that
runs, the reference and the lessons at the engine's pin, every word in every language. A page
demonstrates the engine and never tunes it (CONTRIBUTING.md "The site").

[CONTRIBUTING.md](CONTRIBUTING.md) wins over this file. Its "Contribution workflow" is the GitHub
path, which opens on the boss's word (rule 8). The mission, the image rules and the code rules are
the engine's, read at the pin: `.engine/CONTRIBUTING.md`.

What stands is written here; an order the boss gives in a session holds for that mission and wins
over this file. He judges the site he sees, and decides the missions, a push, a release. Every
technical choice is the lead session's alone: take the best, say it in one line, go on. Speak to
him in short, simple French: what he will see, what is proven and what is not; a step that did not
run is never called done. The repository is English.

**The machine** is one computer and one GPU for every session and the boss's own work; overload
has crashed it. One heavy job at a time (a site build, a cook of the scene caches, the gate,
Chrome), and none while another session times the GPU. One Chrome, one tab with the engine in it,
closed when read. No tree is left under `.worktrees/`: one at most, for the time of its mission.
What another session holds (a branch, files it named, the server the boss reads the site on) is
asked of it, never taken.

**Sub-agents** write pages, code and translations, each a bounded lot with its files named, and
hand back the commands to run (rule 4). Ten at most; none for what the lead does in a few steps,
none to wait; they launch none (a review skill's own reviewer excepted). Every launch names the
model: `opus` for code and its reviews; `sonnet` for research, mechanical work (a rebase, a fix
already described) and every word a person reads, pages, lessons and translations; `haiku` only
for small tasks that judge nothing (a list, a count, a sort). Never the lead's top model
(`fable`), so never a fork, nor a forking skill called by the lead. Each agent touches only its
files and commits nothing: none stages, stashes, resets, switches or rebases.

1. **The engine is consumed, never copied.** The site reads it at the commit `package.json` pins
   (`trillion3d.commit`), checked out under `.engine/` by `pnpm run engine`, as `#engine/<path>` in
   the sources and `ENGINE` in the scripts; nothing under `.engine/` is edited. An engine defect is
   asked of an engine session and cured there, never patched or worked around here. The reference
   and the lessons follow the engine: a public API change moves the pin and regenerates the
   reference, in every language. A pin GitHub does not hold yet is fetched before any `pnpm`
   command, which would ask GitHub for it:
   `git -C .engine fetch --depth 1 --filter=blob:none <local engine repository> <commit>`, then
   `git -C .engine checkout --detach --force FETCH_HEAD`. The physics library is a
   submodule: a pin that moves it needs GitHub, or its commit fetched the same way.
2. **Nothing outside this repository is read**, but the engine checkout: no neighbouring folder, no
   host path.
3. **No loss**: the built site is the same site, page for page and word for word, after any change
   but one that says what it adds.
4. **Builds, checks, Chrome and timings are the lead's alone, and few.** Reading the code finds a
   cause; a run only confirms a change already built. While a lot is written, its own test file is
   the only test run. The lots written and reviewed are stacked on one branch, which takes the gate
   once, on the head that merges: `pnpm run validate`. What passed is not run again unless its code
   changed. A page whose drawing is new or changed has its thumbnail taken in the same commit
   (`scripts/docs/examples-thumbnails.ts`): every changed page in one Chrome run, each card looked
   at, no debug overlay on it. Timings and the install proof (`scripts/site-first-load.ts`,
   `scripts/prove-install-page.ts`) are run by hand after the merge, alone, and never block one.
   The engine's benches stay in the engine repository.
5. **Built files are never committed**: `dist/`, the scene caches and the API files are rebuilt on
   demand.
6. Kill only your own processes, by PID; never `pkill`, `killall` or a pattern.
7. A commit goes on a branch `<issue>-<short-name>` cut from local `develop` (the commit hook
   refuses any other), never on `develop` or `main`. The site the boss reads is the main
   checkout's: what merged is rebuilt there before it is called done.
8. **Before a merge**, on the diff that merges: `/claude-full-review`; then the gate (rule 4). A clean branch merges fast-forward onto `develop` at once and
   is deleted; a merge the boss asks for goes at once, the unproven said in one line. Push, pull
   requests and the release that publishes the site wait for his word.
9. All wording in the repository is in English. Commits carry no trailer, co-author, tool name or
   forced identity.
10. **The deploy never cooks nor compresses the scene caches**: it downloads the release of their
    key, the hash of the engine pin, of every scene's sources and options and of the brotli
    settings, each cache object with its `.br` copy (README, "Deploy"). When one of them changes,
    run `pnpm run publish:caches` on the Mac, with its GPU, before the push to `main`: a heavy job,
    one at a time under the engine's heavy-step lock. Without it the deploy fails at once and names
    the command.

A rule keeps its number: other files may cite it. Before you stop, nothing of yours is left: trees,
merged branches, your processes, Chrome tabs and scratch files go; unmerged work stays on its
branch, named in your last word to the boss.

## The way to write: ASD-STE100

Every answer to the maintainer, every agent's report and every text of rules follows the principles
of ASD-STE100 (Simplified Technical English, the aeronautics standard), applied to the text's language:
- One sentence, one idea. An instruction: 20 words at most. An explanation: 25 words at most.
- An instruction starts with its verb ("Run…", "Check…").
- Active voice. The subject says who does what.
- One word, one meaning. Always the same word for the same thing.
- No more than 3 nouns in a row. No jargon and no acronym without an explanation.
- A paragraph: 6 sentences at most. Steps go in a list or a table.
- The result first, then the useful detail. Nothing superfluous.
