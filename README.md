# nonogram-solver

Nonogram solver for make.fun's "Build the best nonogram solver, 2 December 2026" bounty, $150 in USDC.

Exact line solving (forward/backward DP) to a fixed point, then probing (each unknown cell tried both ways, contradictions ruled out), then depth-first search branching on whole line placements (smallest placement count first), with single-cell branching as a fallback. Deterministic: every limit is a fixed amount of work, never the wall clock, never randomness.

Local practice score: 600,000 (solves 6 of 10 practice puzzles; the house baseline scores 200,000).

## Run it

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads every `puzzle.txt` under the input dir and writes `solution.txt` (one `#`/`.` grid per puzzle) under the output dir.

Entered on [make.fun](https://make.fun/bounty/nonogram-solver-01-run-20261202?ref=zpha5r25).
