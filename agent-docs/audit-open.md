# Audit leftovers: open items

Status on 2026-12-09, after 28.0.0. None of these is being worked on. Delete
this page once each is shipped or dropped.

Done since the audit (on main, not yet pushed): `pnpm smoke` runs the built CLIs
in CI and `preversion` (1040eebe), and a pass by span that covers no step of the
walk takes no palette slot, no bundle count and no pass-table row (892c41d8).

## Two P lines that differ only in an unspanned range draw as one walk

- `src/pathAnchoring.test.ts` states it as a `test.fails`: `hg#1#ctg:1001-2000`
  and `hg#1#ctg:5001-6000` should be two walks, each with its row and its lift.
- `pathVisits` keeps them apart, as `recordWalk` reads them. Walk rows and the
  lift group by `pathOrigin(...).name`, the name without its range, so the two
  draw as one row, and lifting the second is reported as `walk-repeated`.
- The grouping is spread over roughly 60 calls in some 20 files. A third of
  those calls are in table readers that get no graph to ask, so the fix is not a
  single helper. It needs a change of its own: carry the record name through to
  where rows and lifts are grouped.

## Two values docs/spec.md still lists by name only

- The walk colour families under `scale.scheme`: the description says "a walk
  family" without naming what each family looks like.
- `scale.type` for `tubes.encoding.strokeWidth` (`linear`, `log`): the
  `scale.type` row says what each type does in general, not what each one does
  to a tube's width.
- Both are edits to `src/grammar/descriptions.ts`, then
  `node scripts/autogen.ts` to regenerate `docs/spec.md` and
  `docs/graph-spec.schema.json`.

## Not checked

- `pnpm smoke` catches an error that a built chunk throws as it loads (checked
  by adding one by hand). The import cycle found while releasing 28.0.0 was
  fixed before it was committed, so the smoke test has not been run against that
  exact break.
