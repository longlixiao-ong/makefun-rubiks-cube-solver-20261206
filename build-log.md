# Build log — rubiks-cube-solver-20261206

Built 2026-12-06 in a fresh session, from the Kociemba two-phase
algorithm's principles. No third-party solver code was read, copied, or
downloaded; no kit was used. All code in `main.ts` was written in this
session.

## Key decisions

- **Cubie model + coordinates.** Corner/edge permutation and
  orientation; phase-1 coordinates twist/flip/slice, phase-2 coordinates
  corner perm / UD-edge perm / slice perm. Move tables for all 18 moves
  are built by composing the 6 quarter turns.
- **Pruning tables generated at runtime** by deterministic BFS
  (slice×twist, slice×flip, twist×flip, slice×corner, slice×edge;
  ~2 s total). Nothing is shipped, so the repo stays far under 1 MiB.
- **Search structure.** IDA* iterating phase-1 depth P = 0..12,
  trying phase 2 at the H states of each depth and keeping the
  shortest verified solution. Budgets are node counts only (no clock,
  no randomness), so two runs are byte-identical.
- **24 rotations**, shortest verified solution wins. Budgets:
  1.25M nodes per rotation, 30M per cube, max 22 moves; fallback
  (identity orientation, deeper search) if a cube finds nothing.
- **Verification.** Every candidate solution is replayed on the cubie
  model and only accepted if the cube is solved; a failed cube falls
  back instead of emitting an invalid solution.

## Bugs found by self-test (all fixed)

1. Facelet tables: DBL/DRB D-facelets (D7/D9) and DF/DB D-facelets
   (D2/D8) were swapped. Caught by an independent 3D facelet-move
   cross-check and by rotation parity checks.
2. Slice coordinate: the solved state encoded as 494, not 0, so the
   BFS pruning tables measured distance to the wrong target and the
   search found nothing. Fixed the ranking so solved = 0.
3. Rotations: permuting facelets without renaming colours produces a
   state with permuted centres (parity-illegal, unsolvable). Rotations
   now permute positions *and* rename face colours.
4. Search order: a single total-depth loop dives to phase-1 depth 12
   first, where H states have phase-2 distance 12–14, and burns the
   budget. Restructured to iterate phase-1 depth (shallow H states
   first). This was the main fix: 1/30 solved before, 30/30 after.
5. Added the twist×flip pruning table (+0.8 s generation) for a
   stronger phase-1 heuristic: mean score 720 → 733 on the 30-cube
   benchmark.

## Self-test data (fixed-seed PRNG, 16–18 move scrambles, no same-face
## neighbours)

- Unit checks: move ×4 / inverse = identity (all 18); parse(encode)
  round-trip (200 cubes); cubie moves match an independent 3D facelet
  model (all 18); rotation perms are bijections, solved cube invariant
  under all 24 rotations; coordinate move tables match cube apply
  (300 random cases); pruning tables admissible (0 violations, 500
  scrambles).
- 30 cubes: 30/30 solved, moves mean 18.2 / median 19 / max 21,
  mean score 733/1000 (total 732,768).
- 60 cubes: 60/60 solved, moves mean 18.6 / median 19 / max 21,
  mean score 727/1000 (total 726,685).
- End-to-end (`node main.ts`, 10 cubes): ~15 s per run, two runs
  byte-identical, mean 18.6 moves, mean score 721/1000
  (total 721,255). Table generation ~1.7 s of that.

## Risks

- Facelet convention: the input uses the standard Kociemba order
  (faces U,R,F,D,L,B; each face read row-major from outside, U on
  top; U face with B at the top row, D face with F at the top row).
  If the official `cube.mjs` defines the net differently (e.g. D
  rows reversed), the parser would read a different cube and the
  solutions would be wrong. This could not be checked without the
  kit; the implementation follows the documented standard convention
  and the task statement's description of it.
- Wall clock: ~15 s locally for 10 cubes; the 60 s budget leaves
  ~4x headroom, but a much slower grader CPU would eat into it.
  Budgets are node counts, so the output is identical regardless of
  CPU speed — only the wall time varies.
