---
name: describe-scale-values
description:
  docs/spec.md names the walk colour families under scale.scheme without saying
  what each looks like, and says what scale.type linear and log do in general,
  not to a tube's width.
---

# Two values docs/spec.md lists by name only

- The walk colour families under `scale.scheme`: the row names the six families,
  not what each one looks like.
- `scale.type` for `tubes.encoding.strokeWidth` (`linear`, `log`): the row says
  what each type does in general, not to a tube's width.
- Both are edits to `src/grammar/descriptions.ts`, then
  `node scripts/autogen.ts` to regenerate `docs/spec.md` and
  `docs/graph-spec.schema.json`.
