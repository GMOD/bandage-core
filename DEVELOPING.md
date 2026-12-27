# Developing

```
pnpm install
pnpm test          # unit tests
pnpm build         # dist/ with declarations
```

- The FMMM engine and its wasm build are in
  [graph-fmmm-layout](https://github.com/GMOD/graph-fmmm-layout)
- CI also packs the core and runs the typecheck and tests of
  [panbandage](https://github.com/GMOD/panbandage) and
  [jbrowse-plugin-graphgenomeviewer](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer)
  against it. For an API change, push the consumer's matching change to a branch
  in that consumer's repo and name it as that consumer's `branch` in
  `.github/workflows/push.yml`, in the same core commit. CI tests `main` where
  the named branch is gone, so delete it once it is on the consumer's `main`. A
  change to a spec key's description needs no branch: the plugin's test of its
  generated `docs/config.md` is left out here, and the plugin runs
  `pnpm autogen` when it takes the release
- [`src/foldParity.test.ts`](src/foldParity.test.ts) folds a few hundred random
  rGFA graphs with `foldVariants` and with the gfa-to-tabix release that
  `.github/actions/gfa-to-tabix` pins, and fails when they fold differently.
  Locally the test runs the `gfa-to-tabix` on PATH or named by `GFA_TO_TABIX`,
  and skips without one or with another version than the pinned one. Under CI or
  a set `GFA_TO_TABIX`, a missing or other version fails. In the other
  direction, gfa-to-tabix's `scripts/parity-fold.sh` checks that
  `gfa-to-tabix fold` writes the same bytes as `bandage-fold | gfa-to-tabix -`,
  and its CI tests the port against a pinned bandage-core
- Release with `pnpm version patch`: it lints, tests, stamps `src/version.ts`,
  writes the changelog with git-cliff and pushes the `v*` tag. `publish.yml`
  then runs CI, consumers included, and publishes to npm with trusted publishing
  only if it passes. A consumer's branch has to be named before the tag, as the
  tag's own workflow file is the one that runs
- `pnpm autogen` rewrites the generated blocks of `docs/spec.md`, `docs/cli.md`,
  `docs/api.md` and `agent-docs/graph-grammar.md`, and the whole of
  `docs/graph-spec.schema.json`, the JSON Schema a spec's `$schema` names, and a
  test fails where one is stale. `docs/api.md` lists each export whose TSDoc has
  a `@category` tag, under the heading it names, with the TSDoc's first
  paragraph
- The docs' pictures are redrawn from their sources:
  `node scripts/render-figures.mjs` draws every spec in `figures/` after
  `pnpm build`, and `node scripts/render-diagrams.mjs` every Graphviz source in
  `img/`, which needs `dot`
- `GraphTables` mirrors graph-walks', and `typecheck/graphWalks.ts` fails the
  typecheck when the two differ
- `GraphSpec` in `src/grammar/spec.ts` is written by hand, and
  `typecheck/graphSpec.ts` fails the typecheck, at the key, when it and the type
  the reader's guards narrow to differ
