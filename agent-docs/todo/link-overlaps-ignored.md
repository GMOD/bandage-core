---
name: link-overlaps-ignored
description:
  An L line overlap such as 500M is not read, so a walk's shared sequence is
  drawn and counted twice with no warning. Handoff with a reproduction, the
  files to change in gfa-js and here, and what is left to decide.
---

# Link overlaps are ignored

An `L` line's overlap, such as `500M`, is the sequence two linked segments
share. `@gmod/gfa` drops it, so along a walk that sequence is drawn and counted
twice, and no warning says so. Reproduced on 36.0.0. No code is written yet.

|                                 | True             | Drawn            |
| ------------------------------- | ---------------- | ---------------- |
| Reference                       | 2.5 kb           | 4.0 kb           |
| Haplotype skipping two segments | 1.5 kb (−1.0 kb) | 2.0 kb (−2.0 kb) |

## Which graphs it affects

- The numbers are wrong where lengths are added up along a walk: walk row
  lengths, reference positions, the bp a deletion skips, and genes placed by
  position.
- A graph with overlaps and no walks has correct numbers, since each node is
  labelled with its own length. panbandage's `examples/assembly_graph.gfa` is
  one: all 71 of its links overlap, mostly by 47 bp, and it has no `P` or `W`
  line.
- No GFA with both overlaps and walks is in the examples of bandage-core,
  ggbandage or panbandage. Pangenome builders write `0M`.

## Reproduce

Run `pnpm build` first, then this from the repository root. The 500M figure
should not read `4.0 kb` and `2.0 kb (−2.0 kb)`.

```bash
dir=$(mktemp -d)
{
  printf 'H\tVN:Z:1.1\n'
  printf 'S\t%s\t*\tLN:i:1000\n' a b c d
  printf 'L\t%s\t+\t%s\t+\t500M\n' a b b c c d a d
  printf 'W\tref\t0\tchr1\t0\t2500\t>a>b>c>d\n'
  printf 'W\talt\t1\tc1\t0\t1500\t>a>d\n'
} > "$dir/500M.gfa"
echo '{"data":{"url":"500M.gfa"},"layout":{"mode":"anchored"},"rows":{"show":true}}' \
  > "$dir/500M.json"
node dist/cli/figure.js "$dir/500M.json" -o "$dir/500M.svg"
grep -o '>[^<]*kb[^<]*<' "$dir/500M.svg"
```

## The plan: warn first

1. **`@gmod/gfa`** (`~/src/gmod/gfa-js`, 1.1.0). `link()` in `src/parser.ts`
   stops after the second strand and drops the overlap field. Add an overlap
   column in bp to `Gfa['links']`, beside `from`, `to` and `strands`. `*` and a
   missing field are 0. A CIGAR's length differs between the two segments where
   it has insertions or deletions, so say in the README which one is returned.
   GFA2 `E` lines go through the same function with other fields: they state the
   overlap as begin and end positions before the alignment. Release it as a
   minor version.
2. **`src/gfa/gfaTables.ts`** here. `gfaTables` copies `from`, `to` and
   `strands` into its own `links`, so the new column has to be copied too, then
   kept on the `Graph` by `graphFromTables`. A count of overlapping links that a
   walk steps across, and the largest overlap, are enough for a warning.
3. **A fallback** in `src/grammar/resolve.ts`, beside the one for
   `graph.foldRefusal`. Add its code to `FALLBACK_CODES`
   (`src/grammar/fallbacks.ts`) and its text to `FALLBACK_KINDS`
   (`src/grammar/descriptions.ts`), then run `pnpm autogen`, which writes the
   table in `docs/spec.md`.
4. Release bandage-core, then rebundle ggbandage.

## Two mistakes to avoid

- `fallbackOf` gives a fallback the level `default` when the spec does not state
  the key at its `path`, whatever `FALLBACK_CODES` says, and `bandage-figure`
  and ggbandage's `warn_fallbacks` print only `unhonoured` and `inapplicable`.
  An overlap belongs to the file and not to a key someone stated, so a warning
  added the usual way may never be printed. Test what the command line prints,
  and what ggbandage warns, as well as the fallback itself.
- Warn only where a walk steps across an overlapping link. A warning on any
  overlap would fire on every assembly graph, whose numbers are correct.

## Left to decide

Whether to correct the lengths as well as warn. Trimming the shared bp from each
step would give the true numbers, but it moves every position drawn, and one
node can be trimmed by different amounts in different walks. The warning does
not depend on this, so ship it first, and take up trimming when someone has a
graph that needs it.

`W` lines state the span of their walk, and `@gmod/gfa` already returns it, so a
walk whose steps add up to more than its stated span could be caught without the
parser change. `P` lines state no such span unless their name has a range.
