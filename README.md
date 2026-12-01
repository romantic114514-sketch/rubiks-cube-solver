# rubiks-solver — a two-phase solver that out-searches the house baseline

Entry for make.fun's **rubiks-cube-solver-01** bounty (see `RULES-SUMMARY.md`
for the contest rules in brief). One file, `main.ts`, no dependencies:
Node 22 runs it as-is with `node /bot/main.ts`.

## What it does

For every instance under `/input/<id>/` it reads `cube.txt` (54 facelets,
Kociemba order U R F D L B) and writes a solving move string to
`/output/<id>/solution.txt` (half-turn metric). Local runs can override the
mounts with `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR`, as the kit's starter
does.

## How it works

A from-scratch implementation of Kociemba's two-phase algorithm:

- **Coordinates & tables.** Cubie model (corners URF…DRB, edges UR…BR).
  Phase 1 searches (twist, flip, slice); phase 2 searches (corner perm,
  UD-edge perm, slice perm). Move tables and BFS pruning tables
  (slice×twist, slice×flip, cornPerm×slicePerm, edgePerm×slicePerm) are
  generated at startup in about a second; nothing is loaded from disk or
  network.
- **Search.** IDA* over the phase-1 depth; whenever phase 1 reaches the
  goal coordinates, a depth-limited phase-2 search completes the cube
  within the remaining length. A move-sequence reducer then merges
  same-face neighbours (opposite faces commute, so `A B A'` collapses too).
- **Length deepening.** After a first solution (≤ 22 moves), the solver
  keeps re-searching with the limit set one below the best length found,
  in six views of the cube: the identity, the inverse, and the two other
  choices of U/D axis (via conjugation by the 120° diagonal rotations,
  which fixes the solved state) — each normal and inverse.
- **Determinism.** All budgets are node counts, never the clock, and every
  loop order is fixed, so two runs on the same input are byte-identical
  (verified). A per-cube node cap keeps the whole set far inside the
  60-second wall: ~6 s for the practice set on the build machine,
  ~130 MB peak memory against the 512 MB limit.

## Results (practice set, official kit scorer)

- **This entry: 703,035** — solutions of 16–20 moves, mean 18.7.
- House baseline (two-phase 1.0.0, in the kit): 564,967 — 21–22 moves.
- On three freshly generated sets of the same distribution (16–18-move
  scrambles): 784,957 / 787,162 / 793,262 vs the baseline's 655,266 on the
  first of those sets. Details in `VERIFY.md`.

## Files

- `main.ts` — the solver (the entry).
- `LICENSE` — MIT (the kit starter's, kept verbatim).
- `README.md` — this file.
- `RULES-SUMMARY.md`, `VERIFY.md` — working notes; not needed by the entry
  and can be dropped from the submitted snapshot to save tie-break bytes.
