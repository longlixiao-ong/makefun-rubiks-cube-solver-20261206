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

## Round 2 — improvements (2026-12-06, second session)

Practice result for round 1: 647,940 (rank 2973/3737), 10/10 solved,
~20 moves/cube on the practice cubes; top-50 cutoff ~794,452
(~17.4 moves), rank 1 838,982 (~16.8 moves). Target: practice
>= 800,000, i.e. ~17.4 moves. Cube model and facelet convention
unchanged (all 10 practice cubes solved proves the convention).

### What the measurements showed

- Round-1 solver re-measured on 60 fixed-seed cubes (16–18 move
  scrambles, no same-face neighbours): mean 18.55 moves, 60/60
  solved, ~27.6M nodes/cube — the 30M node budget was nearly
  exhausted, so budget looked like the bottleneck. But raising it
  to 48M only improved the mean to 18.38, and a 300M-node ceiling
  probe reached only 18.22: raw budget has steep diminishing
  returns. The search was completing, not starving.
- Per-rotation probe (20 cubes x 24 rotations): rotations cluster
  into 3 groups of 8 by which cube axis is the phase-1 UD axis
  (F/B, R/L, U/D), and one cube's groups differ by 3–8 moves
  (e.g. 14 vs 22). Equal budgets waste most nodes on axes that
  cannot win. A cheap 150k-node scan mis-ranks axes (it ranked a
  20-move axis above the 19-move axis), so scan-then-deep was
  dropped.
- Key regularity (verified on 3 cubes with full 24-rotation
  complete searches, plus geometrically from the rotation tables):
  a complete search finds the SAME optimum for all 8 rotations in
  one axis group (e.g. lengths 19/20/21 constant within each
  group). The 8 rotations in a group are symmetries of the
  phase-1 subgroup, so they explore the same H-state set. One
  representative per axis therefore covers all 24 orientations
  at 1/8 the cost.
- Node split (5 cubes): phase 1 ~83–96% of nodes, phase 2 ~4–17%;
  ~95k H states tried per cube. Phase 1 is the bottleneck.

### Changes in this round

1. **Axis search (the big win).** `solveCube` now searches one
   representative rotation per axis (rotations 0, 2, 10 = F/B, R/L,
   U/D; rotation 10 is the identity), 15M nodes each, 45M per
   cube. No scan stage. A second representative of the best axis
   exists as an option (`opts.secondRep`) but defaults off: it
   never improved a result in 125 test cubes (same axis optimum)
   and costs ~30% more wall time.
2. **Canonical opposite-face order.** Adjacent opposite-face moves
   now appear in one order only (U before D, R before L, F before
   B), since U D and D U reach the same state. Applied in both
   phase-1 and phase-2 DFS. Every state keeps a shortest
   representative (a bad-order pair swaps to good order at the
   same length; the swap can only create a U D U pattern when the
   original was D U U == U2 D, i.e. shorter).
3. **Short-circuit heuristic checks** in both DFS functions
   (return as soon as one pruning table exceeds the remaining
   depth instead of computing all three first). Same pruning
   decisions, fewer table lookups.
4. **No-allocation phase-2 coordinates.** `tryPhase2` used to
   clone the cube and replay the whole phase-1 path per H state
   (~95k calls/cube). It now applies the path in place on reused
   scratch arrays starting from the root cube. (First attempt had
   a bug: it replayed from the solved state instead of the root
   cube, which solved 0/5 cubes; caught by the smoke test and
   fixed. All solutions are still verified by replay.)
5. **Instrumentation.** `solveOne`/`solveCube` return node stats
   (phase-1 / phase-2 nodes, H states tried) used for the
   measurements above. Deterministic, no clock reads.

### Self-test data (fixed-seed PRNG, 16–18 move scrambles)

Score proxy (calibrated to practice data: 1,000,000 −
60,000 × max(0, moves − 14), per cube, averaged).

- Round 2, seed 20261206, 60 cubes: 60/60 solved, moves mean
  17.57 / median 19 / max 20, mean score proxy 774,000,
  mean excess over par (moves − (scramble − 2)) 2.57,
  ~34.4M nodes/cube, 1.92 s/cube.
- Round 2, seed 777, 60 cubes: 60/60 solved, moves mean 17.87 /
  median 19 / max 20, mean score proxy 760,000, mean excess
  over par 2.88, 1.94 s/cube.
- Round 2, fresh 10-cube end-to-end set (seed 20261207,
  `node main.ts`): 10/10 verified solved by independent replay,
  mean 18.8 moves (small-sample set; the two 60-cube seeds are
  the reliable estimate).
- End-to-end (`node main.ts`, 10 cubes, production defaults):
  24.6 s and 24.8 s for the two runs, outputs byte-identical,
  all solution files 44–56 bytes (limit 1024). Table generation
  ~2 s of that. Well inside the 60 s limit with ~2.4x headroom.
- Comparison with round 1 (same 60-cube seed 20261206):
  18.55 → 17.57 moves (−0.98), score proxy 715,000 → 774,000
  (+59,000), max moves 21 → 20. Two-seed round-2 mean is 17.72
  moves (score proxy ~767,000).
- Budget sensitivity (seed 20261206): 48M nodes 18.30 (round-1
  structure) / 60M nodes 17.55 vs 45M nodes 17.57 — the axis
  searches are essentially complete at 15M/axis, so more budget
  buys almost nothing. Second representative: identical means on
  both seeds, ~30% slower — left off by default.

### Practice estimate

If practice cubes track the self-test distribution, round 2
should score ~760,000–775,000 (vs round 1's 647,940) — clearly
above round 1 but likely just short of the 800,000 stretch goal
(~17.4 moves). The remaining gap is the two-phase-vs-optimal gap:
with each axis searched to completion, the solver already finds
the best solution expressible as phase-1 (≤12) + optimal phase-2
for that axis; beating it further would need a near-optimal
solver (pattern databases / optimal search), which does not fit
in the 60 s / 1 MiB envelope of this entry.

### Risks (updated)

- Wall clock: ~25 s locally for 10 cubes at production defaults
  (was ~15 s); the 60 s budget leaves ~2.4x headroom. Budgets
  are node counts, so the output is identical regardless of CPU
  speed — only the wall time varies. A much slower grader CPU
  could still eat the margin; the per-axis 15M / per-cube 45M
  caps were chosen to keep the local time near 25 s rather than
  chasing the last ~0.02 moves with a 60M budget.

