# Rubik's Cube Solver — make.fun bounty

A 3x3x3 Rubik's Cube solver written from scratch for the make.fun
competition `rubiks-cube-solver-01-run-20261206` (prize $150).

`main.ts` (Node 22, no dependencies, no network) reads the 10 cubes of a
set from `/input/i001..i010/cube.txt` (54-letter facelet strings, Kociemba
order, faces U,R,F,D,L,B) and writes one solution per cube to
`/output/<id>/solution.txt` — a space-separated move string, at most 22
moves. One run solves all 10 cubes in ~15 seconds, well inside the 60 s
wall budget, and two runs produce byte-identical output.

## How it works

Kociemba's two-phase algorithm, implemented from the algorithm's
principles (no third-party solver code):

- **Cubie model** — corner/edge permutation + orientation, with the 18
  quarter/half/anti-quarter moves built by composing the 6 quarter turns.
- **Coordinates** — phase 1: corner twist (2187), edge flip (2048),
  UD-slice positions (495); phase 2: corner permutation (40320), UD-edge
  permutation (40320), slice permutation (24).
- **Pruning tables, generated at runtime** by deterministic BFS
  (~2 s): slice×twist, slice×flip, twist×flip, slice×corner,
  slice×edge. No lookup tables are shipped, so the repo stays small.
- **Search** — IDA* over phase-1 depth (0–12, the proven maximum to
  reach the `<U,D,R2,L2,F2,B2>` subgroup), trying phase 2 at the H states
  of each depth and keeping the shortest solution. Every budget is a
  node count, never a clock reading, so the search is fully
  deterministic. Each candidate solution is replayed on the cube model
  and only accepted if it really solves the cube.
- **24 orientations** — the cube is solved in all 24 rotations and the
  shortest verified solution wins. Rotations reorient the cube by
  permuting facelets *and* renaming the face colours, which is what
  makes the reoriented state a legal cube state.

## Self-test results (fixed-seed random scrambles, 16–18 moves)

- 30 cubes: 30/30 solved, mean 18.2 moves (median 19, max 21),
  mean score 733 / 1000 per cube.
- End-to-end run (`node main.ts` on 10 cubes): ~15 s, two runs
  byte-identical, mean 18.6 moves, mean score 721 / 1000.
- Scoring: `200 + 800 * min(1, par/moves)^2` per cube, par = scramble
  length − 2 (14–16). The house baseline (two-phase 1.0.0) typically
  scores ~600–650 per cube.

## Layout

- `main.ts` — the whole solver (single file, plain JavaScript in a
  `.ts` file so Node's type stripping accepts it as-is).
- `build-log.md` — build decisions and self-test data.
- `LICENSE` — MIT.

## Run it

```
node main.ts
```

Reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt`.
