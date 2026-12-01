// Two-phase Rubik's Cube solver (Kociemba) with iterative length deepening,
// written from scratch for the make.fun rubiks-cube-solver-01 bounty.
//
// Reads /input/<id>/cube.txt (54 facelets, Kociemba order U R F D L B) and
// writes /output/<id>/solution.txt for every instance in one run.
// No dependencies, Node built-ins only. The search is budgeted by node
// counts, never by the clock, so two runs on the same input produce
// byte-identical output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cubie cube
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7)
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR (0..11)
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];
// Move index: face * 3 + (turns - 1); turns 1 = CW, 2 = half, 3 = CCW.
const MOVES = [];
for (let f = 0; f < 6; f++) {
  let cur = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  for (let t = 0; t < 3; t++) { cur = multiply(cur, BASIC[f]); MOVES.push(cur); }
}
function multiply(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const j = b.cp[i]; cp[i] = a.cp[j]; co[i] = (a.co[j] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const j = b.ep[i]; ep[i] = a.ep[j]; eo[i] = (a.eo[j] + b.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
function applyMove(c, m) {
  const mc = MOVES[m], cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const j = mc.cp[i]; cp[i] = c.cp[j]; co[i] = (c.co[j] + mc.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const j = mc.ep[i]; ep[i] = c.ep[j]; eo[i] = (c.eo[j] + mc.eo[i]) & 1; }
  return { cp, co, ep, eo };
}
function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) co[i] = (3 - c.co[cp[i]]) % 3;
  for (let i = 0; i < 12; i++) ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) eo[i] = c.eo[ep[i]];
  return { cp, co, ep, eo };
}

// ------------------------------------------------------------ facelet input
const FACES = 'URFDLB';
const fc = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fc('U', 9), fc('R', 1), fc('F', 3)], [fc('U', 7), fc('F', 1), fc('L', 3)],
  [fc('U', 1), fc('L', 1), fc('B', 3)], [fc('U', 3), fc('B', 1), fc('R', 3)],
  [fc('D', 3), fc('F', 9), fc('R', 7)], [fc('D', 1), fc('L', 9), fc('F', 7)],
  [fc('D', 7), fc('B', 9), fc('L', 7)], [fc('D', 9), fc('R', 9), fc('B', 7)],
];
const EDGE_FACELET = [
  [fc('U', 6), fc('R', 2)], [fc('U', 8), fc('F', 2)], [fc('U', 4), fc('L', 2)], [fc('U', 2), fc('B', 2)],
  [fc('D', 6), fc('R', 8)], [fc('D', 2), fc('F', 8)], [fc('D', 4), fc('L', 8)], [fc('D', 8), fc('B', 8)],
  [fc('F', 6), fc('R', 4)], [fc('F', 4), fc('L', 6)], [fc('B', 6), fc('L', 4)], [fc('B', 4), fc('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
const cornerByColors = new Map(), edgeByColors = new Map();
CORNER_COLOR.forEach((s, i) => cornerByColors.set([...s].sort().join(''), i));
EDGE_COLOR.forEach((s, i) => edgeByColors.set([...s].sort().join(''), i));

function fromFacelets(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const cols = CORNER_FACELET[i].map((p) => s[p]);
    const cubie = cornerByColors.get([...cols].sort().join(''));
    if (cubie === undefined) return null;
    cp[i] = cubie;
    const primary = CORNER_COLOR[cubie][0];
    co[i] = cols.indexOf(primary);
  }
  for (let i = 0; i < 12; i++) {
    const cols = EDGE_FACELET[i].map((p) => s[p]);
    const cubie = edgeByColors.get([...cols].sort().join(''));
    if (cubie === undefined) return null;
    ep[i] = cubie;
    eo[i] = cols[0] === EDGE_COLOR[cubie][0] ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

// ------------------------------------------------------------- coordinates
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
function Cnk(n, k) { if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return r; }
function getTwist(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function getFlip(c) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i]; return f; }
function getSlice(c) {
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4);
}
const SLICE_SOLVED = 494; // colex rank of positions {8,9,10,11}
function getCornPerm(c) {
  let rank = 0;
  for (let i = 0; i < 8; i++) { let cnt = 0; for (let j = i + 1; j < 8; j++) if (c.cp[j] < c.cp[i]) cnt++; rank += cnt * FACT[7 - i]; }
  return rank;
}
function getEdgePerm(c) {
  let rank = 0;
  for (let i = 0; i < 8; i++) { let cnt = 0; for (let j = i + 1; j < 8; j++) if (c.ep[j] < c.ep[i]) cnt++; rank += cnt * FACT[7 - i]; }
  return rank;
}
function getSlicePerm(c) {
  let rank = 0;
  const p = [c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8];
  for (let i = 0; i < 4; i++) { let cnt = 0; for (let j = i + 1; j < 4; j++) if (p[j] < p[i]) cnt++; rank += cnt * FACT[3 - i]; }
  return rank;
}
// Representative cubies for building move tables.
function repTwist(t) {
  const c = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  let sum = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; t = (t / 3) | 0; sum += c.co[i]; }
  c.co[7] = (3 - (sum % 3)) % 3;
  return c;
}
function repFlip(f) {
  const c = repTwist(0);
  let sum = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = f & 1; f >>= 1; sum += c.eo[i]; }
  c.eo[11] = sum & 1;
  return c;
}
function repSlice(s) {
  const c = repTwist(0);
  const pos = [];
  let r = s;
  for (let k = 4; k >= 1; k--) { let p = k - 1; while (Cnk(p + 1, k) <= r) p++; pos.unshift(p); r -= Cnk(p, k); }
  const inSlice = new Set(pos);
  let se = 8, ne = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = inSlice.has(i) ? se++ : ne++;
  return c;
}
function permFromRank(rank, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const perm = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const d = (rank / f) | 0;
    rank -= d * f;
    perm[i] = avail.splice(d, 1)[0];
  }
  return perm;
}
function repCornPerm(rank) { const c = repTwist(0); c.cp = permFromRank(rank, 8); return c; }
function repEdgePerm(rank) { const c = repTwist(0); const p = permFromRank(rank, 8); for (let i = 0; i < 8; i++) c.ep[i] = p[i]; return c; }
function repSlicePerm(rank) { const c = repTwist(0); const p = permFromRank(rank, 4); for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i]; return c; }

// -------------------------------------------------------------- move tables
const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_CORN = 40320, N_EDGE = 40320, N_SPERM = 24;
const twistMove = new Uint16Array(N_TWIST * 18);
const flipMove = new Uint16Array(N_FLIP * 18);
const sliceMove = new Uint16Array(N_SLICE * 18);
const cornMove = new Uint32Array(N_CORN * 18);
const edgeMove = new Uint32Array(N_EDGE * 10);   // phase-2 moves only
const spermMove = new Uint8Array(N_SPERM * 10);  // phase-2 moves only
const P2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];   // U,U2,U',R2,F2,D,D2,D',L2,B2
function buildMoveTables() {
  for (let t = 0; t < N_TWIST; t++) { const c = repTwist(t); for (let m = 0; m < 18; m++) twistMove[t * 18 + m] = getTwist(applyMove(c, m)); }
  for (let f = 0; f < N_FLIP; f++) { const c = repFlip(f); for (let m = 0; m < 18; m++) flipMove[f * 18 + m] = getFlip(applyMove(c, m)); }
  for (let s = 0; s < N_SLICE; s++) { const c = repSlice(s); for (let m = 0; m < 18; m++) sliceMove[s * 18 + m] = getSlice(applyMove(c, m)); }
  for (let p = 0; p < N_CORN; p++) { const c = repCornPerm(p); for (let m = 0; m < 18; m++) cornMove[p * 18 + m] = getCornPerm(applyMove(c, m)); }
  for (let p = 0; p < N_EDGE; p++) { const c = repEdgePerm(p); for (let k = 0; k < 10; k++) edgeMove[p * 10 + k] = getEdgePerm(applyMove(c, P2[k])); }
  for (let p = 0; p < N_SPERM; p++) { const c = repSlicePerm(p); for (let k = 0; k < 10; k++) spermMove[p * 10 + k] = getSlicePerm(applyMove(c, P2[k])); }
}

// ----------------------------------------------------------- pruning tables
function bfsPrune(size, root, neighbors) {
  const dist = new Int16Array(size).fill(-1);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  dist[root] = 0; queue[tail++] = root;
  while (head < tail) {
    const cur = queue[head++], d = dist[cur] + 1;
    for (const nb of neighbors(cur)) if (dist[nb] < 0) { dist[nb] = d; queue[tail++] = nb; }
  }
  return dist;
}
let pruneSliceTwist, pruneSliceFlip, pruneCornSperm, pruneEdgeSperm;
function buildPruneTables() {
  pruneSliceTwist = bfsPrune(N_SLICE * N_TWIST, SLICE_SOLVED * N_TWIST, (idx) => {
    const s = (idx / N_TWIST) | 0, t = idx % N_TWIST, out = [];
    for (let m = 0; m < 18; m++) out.push(sliceMove[s * 18 + m] * N_TWIST + twistMove[t * 18 + m]);
    return out;
  });
  pruneSliceFlip = bfsPrune(N_SLICE * N_FLIP, SLICE_SOLVED * N_FLIP, (idx) => {
    const s = (idx / N_FLIP) | 0, f = idx % N_FLIP, out = [];
    for (let m = 0; m < 18; m++) out.push(sliceMove[s * 18 + m] * N_FLIP + flipMove[f * 18 + m]);
    return out;
  });
  pruneCornSperm = bfsPrune(N_CORN * N_SPERM, 0, (idx) => {
    const c = (idx / N_SPERM) | 0, sp = idx % N_SPERM, out = [];
    for (let k = 0; k < 10; k++) out.push(cornMove[c * 18 + P2[k]] * N_SPERM + spermMove[sp * 10 + k]);
    return out;
  });
  pruneEdgeSperm = bfsPrune(N_EDGE * N_SPERM, 0, (idx) => {
    const e = (idx / N_SPERM) | 0, sp = idx % N_SPERM, out = [];
    for (let k = 0; k < 10; k++) out.push(edgeMove[e * 10 + k] * N_SPERM + spermMove[sp * 10 + k]);
    return out;
  });
}

// ------------------------------------------------------------------- search
let nodes = 0, nodeBudget = 0, aborted = false, lastNodes = 0;
const path1 = [], path2 = [];
let solution = null;

function dfs2Exact(depthLeft, corn, edge, sperm, prevAxis, prevRank) {
  if (aborted) return false;
  if (++nodes > nodeBudget) { aborted = true; return false; }
  if (corn === 0 && edge === 0 && sperm === 0) { solution = path1.concat(path2); return true; }
  if (depthLeft === 0) return false;
  const h = Math.max(pruneCornSperm[corn * N_SPERM + sperm], pruneEdgeSperm[edge * N_SPERM + sperm]);
  if (h > depthLeft) return false;
  for (let k = 0; k < 10; k++) {
    const m = P2[k], face = (m / 3) | 0, axis = face % 3, rank = face < 3 ? 0 : 1;
    if (axis === prevAxis && rank <= prevRank) continue;
    path2.push(m);
    if (dfs2Exact(depthLeft - 1, cornMove[corn * 18 + m], edgeMove[edge * 10 + k], spermMove[sperm * 10 + k], axis, rank)) return true;
    path2.pop();
    if (aborted) return false;
  }
  return false;
}
// Phase 2 as one depth-limited pass over the remaining length; the first
// move is exempt from the canonical same-axis rule against phase 1's last
// move (the phase boundary is not a real move boundary, and the reducer
// cleans up after).
function dfs2(totalLeft, corn, edge, sperm) {
  path2.length = 0;
  return dfs2Exact(totalLeft, corn, edge, sperm, -1, -1);
}

let baseCube = null;
// IDA* over the phase-1 depth: depthLeft caps phase-1 moves in this pass,
// totalLeft caps the whole solution. The phase-1 goal is tested at every
// node, so a shorter phase 1 found inside a deeper pass is still used.
function dfs1(depthLeft, totalLeft, twist, flip, slice, prevAxis, prevRank) {
  if (aborted) return false;
  if (++nodes > nodeBudget) { aborted = true; return false; }
  if (twist === 0 && flip === 0 && slice === SLICE_SOLVED) {
    // Phase 1 done: rebuild the cubie cube and try to finish in phase 2.
    let c = baseCube;
    for (const m of path1) c = applyMove(c, m);
    path2.length = 0;
    if (dfs2(totalLeft, getCornPerm(c), getEdgePerm(c), getSlicePerm(c))) return true;
    if (aborted) return false;
    // Otherwise keep extending phase 1 below.
  }
  if (depthLeft === 0) return false;
  const h = Math.max(pruneSliceTwist[slice * N_TWIST + twist], pruneSliceFlip[slice * N_FLIP + flip]);
  if (h > depthLeft) return false;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0, axis = face % 3, rank = face < 3 ? 0 : 1;
    if (axis === prevAxis && rank <= prevRank) continue;
    path1.push(m);
    if (dfs1(depthLeft - 1, totalLeft - 1, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], axis, rank)) return true;
    path1.pop();
    if (aborted) return false;
  }
  return false;
}

function attempt(cube, limit, budget) {
  nodes = 0; nodeBudget = budget; aborted = false; solution = null;
  path1.length = 0; path2.length = 0;
  baseCube = cube;
  const tw = getTwist(cube), fl = getFlip(cube), sl = getSlice(cube);
  const lb = Math.max(pruneSliceTwist[sl * N_TWIST + tw], pruneSliceFlip[sl * N_FLIP + fl]);
  let out = null;
  for (let d1 = lb; d1 <= limit; d1++) {
    path1.length = 0;
    if (dfs1(d1, limit, tw, fl, sl, -1, -1)) { out = solution; break; }
    if (aborted) break;
  }
  lastNodes = nodes;
  return out;
}

// ------------------------------------------------------------------ reducer
// Merge same-face neighbours; opposite faces commute, so A B A' with B the
// opposite face of A collapses too. Repeat to a fixed point.
function reduceMoves(moves) {
  let arr = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    const out = [];
    for (const m of arr) {
      const face = (m / 3) | 0, turns = (m % 3) + 1;
      const last = out[out.length - 1];
      if (last !== undefined && ((last / 3) | 0) === face) {
        const t = (((last % 3) + 1 + turns) % 4);
        out.pop();
        if (t !== 0) out.push(face * 3 + t - 1);
        changed = true;
      } else out.push(m);
    }
    arr = out;
    outer: for (let i = 0; i + 2 < arr.length; i++) {
      const f0 = (arr[i] / 3) | 0, f1 = (arr[i + 1] / 3) | 0, f2 = (arr[i + 2] / 3) | 0;
      if (f0 === f2 && f1 === (f0 + 3) % 6) {
        const t = (((arr[i] % 3) + 1 + (arr[i + 2] % 3) + 1) % 4);
        const mid = arr[i + 1];
        arr.splice(i, 3, ...(t === 0 ? [mid] : [f0 * 3 + t - 1, mid]));
        changed = true;
        break outer;
      }
    }
  }
  return arr;
}
function invertMoves(moves) {
  const out = [];
  for (let i = moves.length - 1; i >= 0; i--) {
    const face = (moves[i] / 3) | 0, turns = (moves[i] % 3) + 1;
    out.push(face * 3 + (4 - turns) - 1);
  }
  return out;
}

// ------------------------------------------------------- whole-cube views
// Two-phase favours the U/D axis. Rotating the cube by 120 degrees about
// the URF-DBL diagonal (and its square) gives two more axis choices; with
// the inverse of each, the solver sees six views of the same cube and keeps
// the shortest solution found in any of them.
const CORNER_POS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
const EDGE_POS = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
const DIR = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
const dirKey = (d) => d[0] + ',' + d[1] + ',' + d[2];
const FACE_OF_DIR = {};
for (const f of FACES) FACE_OF_DIR[dirKey(DIR[f])] = f;
const posIndex = (table, p) => table.findIndex((q) => q[0] === p[0] && q[1] === p[1] && q[2] === p[2]);
const faceOfFacelet = (p) => FACES[(p / 9) | 0];
function rotateState(c, rot) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const j = posIndex(CORNER_POS, rot(CORNER_POS[i]));
    const d2 = rot(DIR[faceOfFacelet(CORNER_FACELET[i][c.co[i]])]);
    cp[j] = c.cp[i];
    co[j] = CORNER_FACELET[j].findIndex((fl) => FACE_OF_DIR[dirKey(d2)] === faceOfFacelet(fl));
  }
  for (let i = 0; i < 12; i++) {
    const j = posIndex(EDGE_POS, rot(EDGE_POS[i]));
    const d2 = rot(DIR[faceOfFacelet(EDGE_FACELET[i][c.eo[i]])]);
    ep[j] = c.ep[i];
    eo[j] = FACE_OF_DIR[dirKey(d2)] === faceOfFacelet(EDGE_FACELET[j][0]) ? 0 : 1;
  }
  return { cp, co, ep, eo };
}
const ROT_A = ([x, y, z]) => [z, x, y];
const ROT_A2 = ([x, y, z]) => [y, z, x];
// The axis change must be a conjugation C -> Q^-1 C Q (which fixes the
// solved state), not a physical rotation of the cube. Q is the rotation
// operator as a cubie cube, obtained by rotating the solved cube; the face
// map for carrying solutions back is computed numerically from Q itself,
// so the two are consistent by construction.
function sameCube(a, b) {
  for (let i = 0; i < 8; i++) if (a.cp[i] !== b.cp[i] || a.co[i] !== b.co[i]) return false;
  for (let i = 0; i < 12; i++) if (a.ep[i] !== b.ep[i] || a.eo[i] !== b.eo[i]) return false;
  return true;
}
function conjugationFaceMap(Q) {
  const Qi = inverseCube(Q);
  const map = new Array(6);
  for (let f = 0; f < 6; f++) {
    const qc = multiply(multiply(Q, MOVES[f * 3]), Qi);
    for (let g = 0; g < 6; g++) if (sameCube(qc, MOVES[g * 3])) { map[f] = g; break; }
  }
  return map;
}
const IDENTITY_CUBE = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
const ROTS = [null];
for (const rot of [ROT_A, ROT_A2]) {
  const q = rotateState(IDENTITY_CUBE, rot);
  ROTS.push({ q, qinv: inverseCube(q), faceMap: conjugationFaceMap(q) });
}
function mapMoves(moves, faceMap) {
  return moves.map((m) => faceMap[(m / 3) | 0] * 3 + (m % 3));
}

// --------------------------------------------------------------- solve driver
const FIRST_BUDGET = 400000;
const IMPROVE_BUDGET = 1200000;
const CUBE_NODE_CAP = 12000000;
const LENGTH_FLOOR = 15;
function solveCube(cube) {
  let best = null, spent = 0;
  for (const r of ROTS) {
    for (const inv of [false, true]) {
      if (spent >= CUBE_NODE_CAP || (best && best.length <= 16)) break;
      let view = r ? multiply(multiply(r.qinv, cube), r.q) : cube;
      if (inv) view = inverseCube(view);
      const normalize = (sol) => {
        let mv = inv ? invertMoves(sol) : sol;
        if (r) mv = mapMoves(mv, r.faceMap);
        return reduceMoves(mv);
      };
      let sol = attempt(view, 22, Math.min(FIRST_BUDGET, CUBE_NODE_CAP - spent));
      spent += lastNodes;
      if (!sol && spent < CUBE_NODE_CAP) { sol = attempt(view, 24, Math.min(FIRST_BUDGET, CUBE_NODE_CAP - spent)); spent += lastNodes; }
      if (!sol) continue;
      let cand = normalize(sol);
      if (!best || cand.length < best.length) best = cand;
      while (best.length > LENGTH_FLOOR && spent < CUBE_NODE_CAP) {
        const s = attempt(view, best.length - 1, Math.min(IMPROVE_BUDGET, CUBE_NODE_CAP - spent));
        spent += lastNodes;
        if (!s) break;
        cand = normalize(s);
        if (cand.length < best.length) best = cand; else break;
      }
    }
    if (spent >= CUBE_NODE_CAP || (best && best.length <= 16)) break;
  }
  return best;
}

const MOVE_NAME = [];
for (let f = 0; f < 6; f++) for (let t = 0; t < 3; t++) MOVE_NAME.push(FACES[f] + (t === 0 ? '' : t === 1 ? '2' : "'"));

// ---------------------------------------------------------------------- main
buildMoveTables();
buildPruneTables();
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const isSolved = cube.cp.every((v, i) => v === i) && cube.ep.every((v, i) => v === i)
    && cube.co.every((v) => v === 0) && cube.eo.every((v) => v === 0);
  const moves = isSolved ? [] : solveCube(cube);
  if (moves === null) throw new Error(`no solution found for ${id}`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAME[m]).join(' ') + '\n');
}
