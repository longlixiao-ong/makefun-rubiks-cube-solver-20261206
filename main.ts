// Rubik's Cube solver for the make.fun bounty rubiks-cube-solver-01-run-20261206.
// Written from scratch in this session from the Kociemba two-phase algorithm
// (cubie model + coordinate search + pruning tables generated at runtime).
// Plain JavaScript in a .ts file (erasable-syntax safe): Node 22/24 runs it as-is.
// Only Node built-in modules. No clock reads, no randomness, no network:
// every search budget is counted in nodes, so two runs output identical bytes.
//
// Facelet string: 54 letters, Kociemba order, faces U,R,F,D,L,B.
// Each face is read row-major as seen from outside that face, U on top for
// side faces; the U face is viewed from above with B at the top row, the D
// face from below with F at the top row. Solved = 9xU + 9xR + 9xF + 9xD + 9xL + 9xB.

import * as fs from "node:fs";
import * as path from "node:path";

// ---------------------------------------------------------------- faces/moves
const U = 0, R = 1, F = 2, D = 3, L = 4, B = 5;
const FACE_LETTER = ["U", "R", "F", "D", "L", "B"];
// Opposite face of each face (U<->D, R<->L, F<->B).
const OPP = [3, 4, 5, 0, 1, 2];
// Move index = face * 3 + power, power 0 = 90 deg clockwise, 1 = 180, 2 = 270 (').
const MOVE_NAME = [
  "U", "U2", "U'", "R", "R2", "R'",
  "F", "F2", "F'", "D", "D2", "D'",
  "L", "L2", "L'", "B", "B2", "B'",
];
const MOVE_FACE = [];
for (let m = 0; m < 18; m++) MOVE_FACE.push((m / 3) | 0);
const MOVE_POWER = [];
for (let m = 0; m < 18; m++) MOVE_POWER.push(m % 3);
// Inverse move: same face, power 2 - power.
const MOVE_INV = [];
for (let m = 0; m < 18; m++) MOVE_INV.push(MOVE_FACE[m] * 3 + (2 - MOVE_POWER[m]));

// Phase 2 may only use U/D quarter+half turns and half turns of R/L/F/B.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];

// ------------------------------------------------------- cubie move tables
// Corners: 0=URF 1=UFL 2=ULB 3=UBR 4=DFR 5=DLF 6=DBL 7=DRB.
// Edges:   0=UR 1=UF 2=UL 3=UB 4=DR 5=DF 6=DL 7=DB 8=FR 9=FL 10=BL 11=BR.
// cpX[i] = cubie that moves INTO position i under a clockwise quarter turn
// of face X; coX[i] = orientation added (mod 3) to that cubie; same for edges.
const CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO = [
  [0, 0, 0, 0, 0, 0, 0, 0], // U
  [2, 0, 0, 1, 1, 0, 0, 2], // R
  [1, 2, 0, 0, 2, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 1, 2, 0, 0, 2, 1, 0], // L
  [0, 0, 1, 2, 0, 0, 2, 1], // B
];
const EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // U
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // R
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // L
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1], // B
];

// All 18 moves, built by composing the 6 quarter turns.
const CP18 = [], CO18 = [], EP18 = [], EO18 = [];
for (let f = 0; f < 6; f++) {
  // power 0: single quarter turn; power 1: apply twice; power 2: three times.
  let cp = [0, 1, 2, 3, 4, 5, 6, 7];
  let co = [0, 0, 0, 0, 0, 0, 0, 0];
  let ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let p = 0; p < 3; p++) {
    const ncp = new Array(8), nco = new Array(8);
    const nep = new Array(12), neo = new Array(12);
    for (let i = 0; i < 8; i++) {
      ncp[i] = cp[CP[f][i]];
      nco[i] = (co[CP[f][i]] + CO[f][i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      nep[i] = ep[EP[f][i]];
      neo[i] = eo[EP[f][i]] ^ EO[f][i];
    }
    cp = ncp; co = nco; ep = nep; eo = neo;
    CP18.push(cp.slice()); CO18.push(co.slice());
    EP18.push(ep.slice()); EO18.push(eo.slice());
  }
}

// A cube state: { cp, co, ep, eo } as plain arrays.
function solvedCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
// Apply one move (0..17) in place.
function applyMove(c, m) {
  const cp = c.cp, co = c.co, ep = c.ep, eo = c.eo;
  const mcp = CP18[m], mco = CO18[m], mep = EP18[m], meo = EO18[m];
  const ncp = new Array(8), nco = new Array(8);
  const nep = new Array(12), neo = new Array(12);
  for (let i = 0; i < 8; i++) {
    ncp[i] = cp[mcp[i]];
    nco[i] = (co[mcp[i]] + mco[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    nep[i] = ep[mep[i]];
    neo[i] = eo[mep[i]] ^ meo[i];
  }
  c.cp = ncp; c.co = nco; c.ep = nep; c.eo = neo;
  return c;
}
function applyMoves(c, moves) {
  for (let i = 0; i < moves.length; i++) applyMove(c, moves[i]);
  return c;
}

// ------------------------------------------------------------ facelet mapping
// cornerFacelet[i] lists the 3 facelet indices of corner position i, the
// first being its U/D facelet. edgeFacelet[i] lists the 2 facelet indices
// of edge position i, the first being its U/D facelet (or F/B for slice edges).
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
// Colors of each cubie in the order of its home facelets above.
const CORNER_COLOR = [
  ["U", "R", "F"], ["U", "F", "L"], ["U", "L", "B"], ["U", "B", "R"],
  ["D", "F", "R"], ["D", "L", "F"], ["D", "B", "L"], ["D", "R", "B"],
];
const EDGE_COLOR = [
  ["U", "R"], ["U", "F"], ["U", "L"], ["U", "B"],
  ["D", "R"], ["D", "F"], ["D", "L"], ["D", "B"],
  ["F", "R"], ["F", "L"], ["B", "L"], ["B", "R"],
];
// Identify a cubie by its color set (sorted letters joined).
function colorKey(colors) {
  return colors.slice().sort().join("");
}
const CORNER_BY_COLORS = new Map();
const EDGE_BY_COLORS = new Map();
for (let i = 0; i < 8; i++) CORNER_BY_COLORS.set(colorKey(CORNER_COLOR[i]), i);
for (let i = 0; i < 12; i++) EDGE_BY_COLORS.set(colorKey(EDGE_COLOR[i]), i);

// Parse a 54-letter facelet string into a cubie cube.
function parseFacelets(s) {
  if (typeof s !== "string" || s.length < 54) throw new Error("bad facelet string");
  s = s.slice(0, 54);
  const cp = new Array(8), co = new Array(8);
  const ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELET[i];
    const cols = [s[fl[0]], s[fl[1]], s[fl[2]]];
    const cubie = CORNER_BY_COLORS.get(colorKey(cols));
    if (cubie === undefined) throw new Error("bad corner colors");
    cp[i] = cubie;
    // Orientation = index of the U/D colored facelet.
    let o = 0;
    for (let k = 0; k < 3; k++) if (cols[k] === "U" || cols[k] === "D") { o = k; break; }
    co[i] = o;
  }
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELET[i];
    const cols = [s[fl[0]], s[fl[1]]];
    const cubie = EDGE_BY_COLORS.get(colorKey(cols));
    if (cubie === undefined) throw new Error("bad edge colors");
    ep[i] = cubie;
    // Orientation 0 iff the primary (U/D or F/B) color sits at facelet 0.
    const primary = EDGE_COLOR[cubie][0];
    eo[i] = cols[0] === primary ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

// Encode a cubie cube back to a 54-letter facelet string.
function toFacelets(c) {
  const out = new Array(54);
  // Centers never move.
  out[4] = "U"; out[13] = "R"; out[22] = "F";
  out[31] = "D"; out[40] = "L"; out[49] = "B";
  for (let i = 0; i < 8; i++) {
    const cubie = c.cp[i], o = c.co[i];
    const fl = CORNER_FACELET[i];
    const cols = CORNER_COLOR[cubie];
    for (let n = 0; n < 3; n++) out[fl[(n + o) % 3]] = cols[n];
  }
  for (let i = 0; i < 12; i++) {
    const cubie = c.ep[i], o = c.eo[i];
    const fl = EDGE_FACELET[i];
    const cols = EDGE_COLOR[cubie];
    out[fl[o]] = cols[0];
    out[fl[1 - o]] = cols[1];
  }
  return out.join("");
}
const SOLVED_FACELETS =
  "U".repeat(9) + "R".repeat(9) + "F".repeat(9) +
  "D".repeat(9) + "L".repeat(9) + "B".repeat(9);

// ------------------------------------------------------------- coordinates
// Phase 1: twist (0..2186), flip (0..2047), slice (0..494).
// Phase 2: corner perm (0..40319), UD-edge perm (0..40319), slice perm (0..23).
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
// Binomial coefficients C(n, k) for n <= 12.
const BINOM = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push(new Array(13).fill(0));
  BINOM[n][0] = 1;
  for (let k = 1; k <= n; k++) BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
}
function binom(n, k) {
  if (k < 0 || k > n || n < 0) return 0;
  return BINOM[n][k];
}

// Twist index: co[0..6] as base-3 digits (co[7] is determined by the sum).
function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}
function flipOf(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f += eo[i] * POW2[i];
  return f;
}
// Slice index: rank of the 4 positions holding slice edges (ep >= 8).
// Ranked so the solved state (slice edges at positions 8..11) is index 0:
// index = C(12,4)-1 - sum of C(p_i, i+1) over the sorted positions.
function sliceOf(ep) {
  let idx = 0, k = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) { idx += binom(i, k + 1); k++; }
  }
  return 494 - idx;
}
// Lehmer code of a permutation (first n entries of p, distinct 0..n-1).
function permIndex(p, n) {
  n = n === undefined ? p.length : n;
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
function permFromIndex(idx, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
  return out;
}
function cornerPermOf(cp) { return permIndex(cp); }
function edgePermOf(ep) { return permIndex(ep.slice(0, 8)); }
function slicePermOf(ep) {
  return permIndex([ep[8] - 8, ep[9] - 8, ep[10] - 8, ep[11] - 8]);
}

// ------------------------------------------- coordinate move tables (built once)
// twistMove[t][m], flipMove[f][m], sliceMove[s][m] for all 18 moves.
// cornerMove[c][k], edgeMove[e][k], slicePermMove[s][k] for the 10 phase-2
// moves, indexed by k = position in P2_MOVES.
function buildCoordMoveTables() {
  const twistMove = new Array(2187);
  const co = new Array(8), nco = new Array(8);
  for (let t = 0; t < 2187; t++) {
    let rem = t, sum = 0;
    for (let i = 0; i < 7; i++) { co[i] = rem % 3; sum += co[i]; rem = (rem / 3) | 0; }
    co[7] = (3 - (sum % 3)) % 3;
    const row = new Array(18);
    for (let m = 0; m < 18; m++) {
      const mcp = CP18[m], mco = CO18[m];
      for (let i = 0; i < 8; i++) nco[i] = (co[mcp[i]] + mco[i]) % 3;
      row[m] = twistOf(nco);
    }
    twistMove[t] = row;
  }
  const flipMove = new Array(2048);
  const eo = new Array(12), neo = new Array(12);
  for (let f = 0; f < 2048; f++) {
    let rem = f;
    for (let i = 0; i < 11; i++) { eo[i] = rem & 1; rem >>= 1; }
    eo[11] = 0;
    for (let i = 0; i < 11; i++) eo[11] ^= eo[i];
    const row = new Array(18);
    for (let m = 0; m < 18; m++) {
      const mep = EP18[m], meo = EO18[m];
      for (let i = 0; i < 12; i++) neo[i] = eo[mep[i]] ^ meo[i];
      row[m] = flipOf(neo);
    }
    flipMove[f] = row;
  }
  const sliceMove = new Array(495);
  const ep = new Array(12), nep = new Array(12);
  const tmp = new Array(4);
  for (let s = 0; s < 495; s++) {
    // Decode slice index to the 4 positions holding slice edges.
    // sliceOf returns 494 - sum C(p_i, i+1), so unrank 494 - s.
    let pos = [];
    // Unrank the 4-combination: largest p3 with C(p3,4) <= s, etc.
    let left = 494 - s;
    for (let k = 4; k >= 1; k--) {
      let p = k - 1;
      while (binom(p + 1, k) <= left) p++;
      pos.push(p);
      left -= binom(p, k);
    }
    pos.sort((a, b) => a - b);
    // Place slice edges (8..11) at those positions, other edges fill in order.
    let si = 0, oi = 0;
    for (let i = 0; i < 12; i++) {
      if (si < 4 && pos[si] === i) { ep[i] = 8 + si; si++; }
      else { ep[i] = oi; oi++; }
    }
    const row = new Array(18);
    for (let m = 0; m < 18; m++) {
      const mep = EP18[m];
      for (let i = 0; i < 12; i++) nep[i] = ep[mep[i]];
      row[m] = sliceOf(nep);
    }
    sliceMove[s] = row;
  }
  // Phase-2 coordinate move tables (10 moves).
  const cornerMove = new Array(40320);
  const cp = new Array(8), ncp = new Array(8);
  for (let c = 0; c < 40320; c++) {
    permFromIndex(c, 8, cp);
    const row = new Array(10);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k], mcp = CP18[m];
      for (let i = 0; i < 8; i++) ncp[i] = cp[mcp[i]];
      row[k] = permIndex(ncp);
    }
    cornerMove[c] = row;
  }
  const edgeMove = new Array(40320);
  const ep8 = new Array(12), nep8 = new Array(12);
  for (let e = 0; e < 40320; e++) {
    permFromIndex(e, 8, ep8);
    for (let i = 8; i < 12; i++) ep8[i] = i;
    const row = new Array(10);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k], mep = EP18[m];
      for (let i = 0; i < 12; i++) nep8[i] = ep8[mep[i]];
      row[k] = permIndex(nep8.slice(0, 8));
    }
    edgeMove[e] = row;
  }
  const slicePermMove = new Array(24);
  const sp = new Array(12);
  for (let s = 0; s < 24; s++) {
    permFromIndex(s, 4, tmp);
    for (let i = 0; i < 8; i++) sp[i] = i;
    for (let i = 0; i < 4; i++) sp[8 + i] = 8 + tmp[i];
    const row = new Array(10);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k], mep = EP18[m];
      for (let i = 0; i < 12; i++) nep8[i] = sp[mep[i]];
      row[k] = permIndex([nep8[8] - 8, nep8[9] - 8, nep8[10] - 8, nep8[11] - 8]);
    }
    slicePermMove[s] = row;
  }
  return { twistMove, flipMove, sliceMove, cornerMove, edgeMove, slicePermMove };
}

// ------------------------------------------------------------- pruning tables
// BFS from the solved state over combined coordinates. Unreachable entries
// stay 255 (they never occur for a legal cube). Depth fits in a byte.
function buildPrune(dimA, dimB, moveA, moveB, moveCols) {
  const N = dimA * dimB;
  const table = new Uint8Array(N).fill(255);
  const queue = new Int32Array(N);
  table[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur];
    const a = (cur / dimB) | 0, b = cur - a * dimB;
    for (let ci = 0; ci < moveCols.length; ci++) {
      const col = moveCols[ci];
      const ni = moveA[a][col] * dimB + moveB[b][col];
      if (table[ni] === 255) { table[ni] = d + 1; queue[tail++] = ni; }
    }
  }
  return table;
}
const ALL18 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
const ALL10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

let TABLES = null; // lazily built once per process
function getTables() {
  if (TABLES) return TABLES;
  const cm = buildCoordMoveTables();
  const sliceTwist = buildPrune(495, 2187, cm.sliceMove, cm.twistMove, ALL18);
  const sliceFlip = buildPrune(495, 2048, cm.sliceMove, cm.flipMove, ALL18);
  const twistFlip = buildPrune(2187, 2048, cm.twistMove, cm.flipMove, ALL18);
  const sliceCorner = buildPrune(24, 40320, cm.slicePermMove, cm.cornerMove, ALL10);
  const sliceEdge = buildPrune(24, 40320, cm.slicePermMove, cm.edgeMove, ALL10);
  TABLES = { ...cm, sliceTwist, sliceFlip, twistFlip, sliceCorner, sliceEdge };
  return TABLES;
}

// ------------------------------------------------------------------ search
// Two-phase IDA* search. All budgets are node counts (deterministic).
// Move-order rules (avoid duplicate sequences): never repeat the same face
// twice in a row; after two moves on opposite faces (e.g. U then D), the
// next move may not be on either of those faces (U D U == D U U); adjacent
// opposite faces appear in canonical order only (U before D, R before L,
// F before B), since U D and D U reach the same state. Every state keeps a
// shortest representative under these rules (a bad-order pair swaps to good
// order at the same length; the swap can only create a U D U pattern when
// the original was D U U == U2 D, i.e. shorter).

function dfsP2(ctx, cp, ep, sp, depth, maxDepth, lastFace, prevFace) {
  if (ctx.aborted) return false;
  if (++ctx.budget.count > ctx.budget.limit) { ctx.aborted = true; return false; }
  ctx.stats.p2++;
  const T = ctx.tables;
  const rem = maxDepth - depth;
  const h1 = T.sliceCorner[sp * 40320 + cp];
  if (h1 > rem) return false;
  const h2 = T.sliceEdge[sp * 40320 + ep];
  if (h2 > rem) return false;
  if (cp === 0 && ep === 0 && sp === 0) {
    ctx.solution = ctx.path.slice(0, ctx.p1depth).concat(ctx.path2.slice(0, depth));
    return true;
  }
  if (depth === maxDepth) return false;
  for (let k = 0; k < 10; k++) {
    const m = P2_MOVES[k];
    const face = MOVE_FACE[m];
    if (face === lastFace) continue;
    if (prevFace === face && lastFace === OPP[face]) continue;
    // Canonical order for adjacent opposite faces: U D and D U reach the
    // same state (opposite faces commute), so only allow the order where
    // the earlier face index is smaller (U before D, R before L, F before B).
    if (face === OPP[lastFace] && lastFace > face) continue;
    const ncp = T.cornerMove[cp][k];
    const nep = T.edgeMove[ep][k];
    const nsp = T.slicePermMove[sp][k];
    ctx.path2[depth] = m;
    if (dfsP2(ctx, ncp, nep, nsp, depth + 1, maxDepth, face, lastFace)) return true;
    if (ctx.aborted) return false;
  }
  return false;
}

// Try phase 2 from one H state (reached by a phase-1 path of length p1depth).
// Iterates the phase-2 limit from its lower bound upward, so the first
// success is the shortest phase-2 completion for this state. Only accepts
// totals strictly better than the current best.
// Phase-2 coordinates of the H state reached by the phase-1 path, computed
// by applying the path to the root cube in place on ctx scratch arrays.
// tryPhase2 runs ~100k times per cube; the old cloneCube + applyMove per
// call allocated several arrays per move. No allocation happens here.
function p2CoordsFromPath(ctx, p1depth, out) {
  const cp = ctx.scp, co = ctx.sco, ep = ctx.sep, eo = ctx.seo;
  const tcp = ctx.tcp, tco = ctx.tco, tep = ctx.tep, teo = ctx.teo;
  // Start from the root cube (the rotated scramble), not the solved state:
  // the phase-1 path transforms the root cube into the H state.
  const rc = ctx.rootCube;
  for (let i = 0; i < 8; i++) { cp[i] = rc.cp[i]; co[i] = rc.co[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = rc.ep[i]; eo[i] = rc.eo[i]; }
  for (let d = 0; d < p1depth; d++) {
    const m = ctx.path[d];
    const mcp = CP18[m], mco = CO18[m], mep = EP18[m], meo = EO18[m];
    for (let i = 0; i < 8; i++) { tcp[i] = cp[mcp[i]]; tco[i] = (co[mcp[i]] + mco[i]) % 3; }
    for (let i = 0; i < 12; i++) { tep[i] = ep[mep[i]]; teo[i] = eo[mep[i]] ^ meo[i]; }
    for (let i = 0; i < 8; i++) { cp[i] = tcp[i]; co[i] = tco[i]; }
    for (let i = 0; i < 12; i++) { ep[i] = tep[i]; eo[i] = teo[i]; }
  }
  out.cp = permIndex(cp, 8);
  out.ep = permIndex(ep, 8);
  // Slice perm: Lehmer code of (ep[8]-8, ep[9]-8, ep[10]-8, ep[11]-8).
  let sp = 0;
  for (let i = 0; i < 3; i++) {
    let c = 0;
    for (let j = i + 1; j < 4; j++) if (ep[8 + j] < ep[8 + i]) c++;
    sp += c * FACT[3 - i];
  }
  out.sp = sp;
  return out;
}

function tryPhase2(ctx, p1depth, maxTotal, lastFace, prevFace) {
  const T = ctx.tables;
  ctx.stats.h++;
  const coords = p2CoordsFromPath(ctx, p1depth, ctx.coords);
  const cp = coords.cp, ep = coords.ep, sp = coords.sp;
  const p2lower = Math.max(
    T.sliceCorner[sp * 40320 + cp],
    T.sliceEdge[sp * 40320 + ep],
  );
  const maxP2 = ctx.best
    ? Math.min(maxTotal - p1depth, ctx.bestLen - 1 - p1depth)
    : maxTotal - p1depth;
  if (p2lower > maxP2) return;
  ctx.p1depth = p1depth;
  for (let lim = p2lower; lim <= maxP2; lim++) {
    if (dfsP2(ctx, cp, ep, sp, 0, lim, lastFace, prevFace)) {
      if (!ctx.best || ctx.solution.length < ctx.bestLen) {
        ctx.best = ctx.solution.slice();
        ctx.bestLen = ctx.solution.length;
      }
      return;
    }
    if (ctx.aborted) return;
  }
}

// Phase-1 DFS limited to depth Plimit. Phase 2 is attempted only at H states
// reached at depth exactly Plimit (H states at shallower depths were already
// tried in earlier iterations of the outer loop, with a looser limit).
function dfsP1Depth(ctx, twist, flip, slice, depth, Plimit, lastFace, prevFace, maxTotal) {
  if (ctx.aborted) return;
  if (++ctx.budget.count > ctx.budget.limit) { ctx.aborted = true; return; }
  ctx.stats.p1++;
  const T = ctx.tables;
  const rem = Plimit - depth;
  const h1 = T.sliceTwist[slice * 2187 + twist];
  if (h1 > rem) return;
  const h2 = T.sliceFlip[slice * 2048 + flip];
  if (h2 > rem) return;
  const h3 = T.twistFlip[twist * 2048 + flip];
  if (h3 > rem) return;
  if (twist === 0 && flip === 0 && slice === 0) {
    if (depth === Plimit) tryPhase2(ctx, depth, maxTotal, lastFace, prevFace);
    if (ctx.aborted) return;
  }
  if (depth === Plimit) return;
  for (let m = 0; m < 18; m++) {
    const face = MOVE_FACE[m];
    if (face === lastFace) continue;
    if (prevFace === face && lastFace === OPP[face]) continue;
    // Canonical order for adjacent opposite faces (see dfsP2): U D and D U
    // are the same state, so only allow the smaller face index first.
    if (face === OPP[lastFace] && lastFace > face) continue;
    const nt = T.twistMove[twist][m];
    const nf = T.flipMove[flip][m];
    const ns = T.sliceMove[slice][m];
    ctx.path[depth] = m;
    dfsP1Depth(ctx, nt, nf, ns, depth + 1, Plimit, face, lastFace, maxTotal);
    if (ctx.aborted) return;
  }
}

// Solve one (already oriented) cube with a two-phase search.
// Iterates the phase-1 depth P from 0 upward (at most 12: every cube reaches
// the <U,D,R2,L2,F2,B2> subgroup within 12 moves), trying phase 2 at the H
// states reached at each depth, keeping the shortest solution found.
// Returns { moves, nodes }; moves is null when nothing was found within the
// node limit / depth cap.
function solveOne(cube, tables, nodeLimit, maxTotal) {
  const twist = twistOf(cube.co);
  const flip = flipOf(cube.eo);
  const slice = sliceOf(cube.ep);
  const ctx = {
    tables,
    rootCube: cube,
    path: new Array(30),
    path2: new Array(30),
    budget: { limit: nodeLimit, count: 0 },
    aborted: false,
    solution: null,
    p1depth: 0,
    best: null,
    bestLen: Infinity,
    stats: { p1: 0, p2: 0, h: 0 },
    // Scratch cubie arrays for p2CoordsFromPath (reused, no per-call alloc).
    scp: new Array(8), sco: new Array(8), sep: new Array(12), seo: new Array(12),
    tcp: new Array(8), tco: new Array(8), tep: new Array(12), teo: new Array(12),
    coords: { cp: 0, ep: 0, sp: 0 },
  };
  for (let P = 0; P <= 12; P++) {
    // A later phase-1 depth cannot beat the current best once P alone
    // reaches its length (phase 2 needs >= 0 more moves).
    if (ctx.best && P >= ctx.bestLen) break;
    dfsP1Depth(ctx, twist, flip, slice, 0, P, -1, -1, maxTotal);
    if (ctx.aborted) break;
  }
  return { moves: ctx.best, nodes: ctx.budget.count, stats: ctx.stats };
}

// --------------------------------------------------------------- rotations
// 3D geometry of the 54 facelets. For face f, a facelet (r, c) sits at
// normal(f) + rowDir(f) * (r - 1) + colDir(f) * (c - 1).
const FACE_NORMAL = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
];
const FACE_ROWDIR = [
  [0, 0, 1], [0, -1, 0], [0, -1, 0], [0, 0, -1], [0, -1, 0], [0, -1, 0],
];
const FACE_COLDIR = [
  [1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0],
];
function faceletPos(f, r, c) {
  const n = FACE_NORMAL[f], rd = FACE_ROWDIR[f], cd = FACE_COLDIR[f];
  return [
    n[0] + rd[0] * (r - 1) + cd[0] * (c - 1),
    n[1] + rd[1] * (r - 1) + cd[1] * (c - 1),
    n[2] + rd[2] * (r - 1) + cd[2] * (c - 1),
  ];
}
function faceFromNormal(n) {
  for (let f = 0; f < 6; f++) {
    const m = FACE_NORMAL[f];
    if (m[0] === n[0] && m[1] === n[1] && m[2] === n[2]) return f;
  }
  throw new Error("bad normal");
}
// Row/col of a facelet from its 3D position on face f (inverse of faceletPos).
function faceletRC(f, p) {
  const rd = FACE_ROWDIR[f], cd = FACE_COLDIR[f];
  const r = rd[0] * p[0] + rd[1] * p[1] + rd[2] * p[2] + 1;
  const c = cd[0] * p[0] + cd[1] * p[1] + cd[2] * p[2] + 1;
  return [r, c];
}
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
const AXES = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
// Build the 24 rotations. Each rotation maps old coords to new coords via
// R * p where the columns of R are (right, up, front) images of +x, +y, +z.
function buildRotations() {
  const rots = [];
  for (const up of AXES) {
    for (const front of AXES) {
      const dot = up[0] * front[0] + up[1] * front[1] + up[2] * front[2];
      if (dot !== 0) continue;
      const right = cross(up, front);
      // R maps basis e_x -> right, e_y -> up, e_z -> front.
      const R = [
        [right[0], up[0], front[0]],
        [right[1], up[1], front[1]],
        [right[2], up[2], front[2]],
      ];
      const applyR = (p) => [
        R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2],
        R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2],
        R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2],
      ];
      // Facelet permutation: perm[oldIndex] = newIndex.
      const perm = new Array(54);
      for (let f = 0; f < 6; f++) {
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            const oldIndex = f * 9 + r * 3 + c;
            const p2 = applyR(faceletPos(f, r, c));
            const nf = faceFromNormal(applyR(FACE_NORMAL[f]));
            const [nr, nc] = faceletRC(nf, p2);
            perm[oldIndex] = nf * 9 + nr * 3 + nc;
          }
        }
      }
      // Move mapping back: a move on face f' of the rotated cube equals a
      // move on face g of the original cube, where R * normal(g) = normal(f').
      // So g = face with normal R^-1 * normal(f'); R is orthogonal, so
      // R^-1 = R^T. Compute g by finding the old face whose normal maps to f'.
      const moveFaceMap = new Array(6);
      for (let f2 = 0; f2 < 6; f2++) {
        const n2 = FACE_NORMAL[f2];
        // Find g with R * normal(g) == n2: try all g.
        for (let g = 0; g < 6; g++) {
          const rg = applyR(FACE_NORMAL[g]);
          if (rg[0] === n2[0] && rg[1] === n2[1] && rg[2] === n2[2]) {
            moveFaceMap[f2] = g;
            break;
          }
        }
      }
      // Color renaming for the reoriented frame: a sticker of color c (face
      // letter) is renamed to the face R maps c's face to. Without this the
      // rotated string describes a cube with permuted centers, which is not
      // a legal cube state (it violates the parity law) and is unsolvable.
      const colorMap = new Array(6);
      for (let f = 0; f < 6; f++) colorMap[f] = faceFromNormal(applyR(FACE_NORMAL[f]));
      rots.push({ perm, moveFaceMap, colorMap });
    }
  }
  if (rots.length !== 24) throw new Error("rotation count " + rots.length);
  return rots;
}
const ROTATIONS = buildRotations();

// Rotate a facelet string by rotation rot: stickers move to their rotated
// positions and their color letters are renamed to the rotated faces.
function rotateFacelets(s, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const f = FACE_LETTER.indexOf(s[i]);
    out[rot.perm[i]] = FACE_LETTER[rot.colorMap[f]];
  }
  return out.join("");
}
// Map a solution found on the rotated cube back to the original cube.
function unrotateMoves(moves, rot) {
  return moves.map((m) => rot.moveFaceMap[MOVE_FACE[m]] * 3 + MOVE_POWER[m]);
}

// ------------------------------------------------------------ solve one cube
// Axis search. The 24 orientations cluster into 3 groups of 8 by which cube
// axis is the phase-1 UD axis (F/B, R/L, U/D); the 8 orientations in a group
// are related by symmetries of the phase-1 subgroup, so a complete search
// finds the SAME optimum for all 8 (verified: full-search lengths are
// constant within each group, e.g. 19/20/21 across the three groups for one
// cube). Searching one representative per axis therefore covers all 24
// orientations at 1/8 the cost, and no scan ranking is needed: the old scan
// mis-ranked axes (a 150k-node scan ranked a 20-move axis above the 19-move
// axis). Each axis gets a generous budget. An optional second representative
// of the best axis (different DFS order, same axis optimum) can run on
// leftover nodes via opts.secondRep, but it defaults off: it never improved
// a result in testing and costs ~30% more wall time.
// Node budgets are counts, so the result is fully deterministic.
const PER_CUBE_NODES = 45000000;
const MAX_TOTAL_DEPTH = 22;
const PER_AXIS_NODES = 15000000;
// One representative rotation per axis group, and a second representative
// (different DFS order) used for the best axis with leftover nodes.
// Groups: F/B {0,1,4,5,18,19,22,23}, R/L {2,3,6,7,16,17,20,21},
// U/D {8..15}; rotation 10 is the identity.
const AXIS_REPS = [0, 2, 10];
const AXIS_SECOND_REPS = [1, 3, 8];

function solveCube(cube, tables, opts) {
  const perCube = (opts && opts.perCubeNodes) || PER_CUBE_NODES;
  const maxTotal = (opts && opts.maxTotalDepth) || MAX_TOTAL_DEPTH;
  const perAxis = (opts && opts.perAxisNodes) || PER_AXIS_NODES;
  // Second representative is off by default: it never improved a result in
  // 65 test cubes (same axis optimum) and costs ~30% more wall time; keep
  // the option for harder cubes where an axis may not complete.
  const secondRep = (opts && opts.secondRep !== undefined) ? opts.secondRep : false;
  const facelets = toFacelets(cube);
  let best = null;
  let nodesUsed = 0;
  const stats = { axes: [], second: null };

  function runRotation(ri, budget) {
    const rot = ROTATIONS[ri];
    const rcube = parseFacelets(rotateFacelets(facelets, rot));
    const res = solveOne(rcube, tables, budget, maxTotal);
    nodesUsed += res.nodes;
    let len = null;
    if (res.moves) {
      const moves = unrotateMoves(res.moves, rot);
      const check = cloneCube(cube);
      applyMoves(check, moves);
      if (isSolved(check)) {
        len = moves.length;
        if (!best || len < best.length) best = moves;
      }
    }
    return { ri, len, nodes: res.nodes, p1: res.stats.p1, p2: res.stats.p2, h: res.stats.h };
  }

  // Stage A: one representative per axis.
  let bestAxis = -1;
  for (let ai = 0; ai < AXIS_REPS.length; ai++) {
    if (nodesUsed >= perCube) break;
    if (best && best.length <= 14) break; // already a perfect-score length
    const budget = Math.min(perAxis, perCube - nodesUsed);
    if (budget <= 0) break;
    const st = runRotation(AXIS_REPS[ai], budget);
    stats.axes.push(st);
    if (st.len !== null && (bestAxis < 0 || st.len < stats.axes[bestAxis].len)) bestAxis = ai;
  }
  // Stage B: second representative of the best axis with leftover nodes.
  if (secondRep && bestAxis >= 0 && best && best.length > 14 && nodesUsed < perCube) {
    const leftover = perCube - nodesUsed;
    if (leftover >= 2000000) {
      const st = runRotation(AXIS_SECOND_REPS[bestAxis], leftover);
      stats.second = st;
    }
  }
  if (best) return { moves: best, nodes: nodesUsed, stats };
  // Fallback: identity orientation, deeper search, bigger budget.
  const res = solveOne(cube, tables, 3000000, 24);
  if (res.moves) {
    const check = cloneCube(cube);
    applyMoves(check, res.moves);
    if (isSolved(check)) return { moves: res.moves, nodes: nodesUsed + res.nodes, stats };
  }
  const res2 = solveOne(cube, tables, 10000000, 26);
  if (res2.moves) {
    const check = cloneCube(cube);
    applyMoves(check, res2.moves);
    if (isSolved(check)) return { moves: res2.moves, nodes: nodesUsed + res2.nodes, stats };
  }
  return null;
}

// ---------------------------------------------------------------------- main
function main() {
  const tables = getTables();
  for (let i = 1; i <= 10; i++) {
    const id = "i" + String(i).padStart(3, "0");
    const text = fs.readFileSync(path.join("/input", id, "cube.txt"), "utf8").trim();
    const cube = parseFacelets(text);
    const res = solveCube(cube, tables);
    if (!res) {
      process.stderr.write("no solution for " + id + "\n");
      continue;
    }
    let moves = res.moves;
    if (moves.length === 0) moves = [0, 2]; // U U' : identity, never empty
    const outDir = path.join("/output", id);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "solution.txt"),
      moves.map((m) => MOVE_NAME[m]).join(" ") + "\n",
      "utf8",
    );
  }
}

// Run main only when executed directly (not when imported by the test harness).
if (process.argv[1] && process.argv[1].endsWith("main.ts")) main();

export {
  parseFacelets, toFacelets, solvedCube, cloneCube, isSolved, applyMove,
  applyMoves, twistOf, flipOf, sliceOf, cornerPermOf, edgePermOf,
  slicePermOf, getTables, solveOne, solveCube, ROTATIONS, rotateFacelets,
  unrotateMoves, MOVE_NAME, MOVE_FACE, MOVE_POWER, P2_MOVES, SOLVED_FACELETS,
};
