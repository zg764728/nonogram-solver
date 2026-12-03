// Nonogram solver: exact line solving (forward/backward DP) to a fixed point,
// then depth-first search branching on whole line placements (smallest placement
// count first), with single-cell branching as a fallback. Deterministic: every
// limit is a fixed amount of work, never the wall clock, never randomness.
// Usage: MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// (the grader runs: node /bot/main.ts with /input and /output).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

type Puzzle = { width: number; height: number; rows: number[][]; cols: number[][] };

function readPuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(' ').map(Number));
  return {
    width,
    height,
    rows: lines.slice(1, 1 + height).map(clue),
    cols: lines.slice(1 + height, 1 + height + width).map(clue),
  };
}

/** The block lengths of one line of cells (FILLED runs). */
function lineClue(cells: Int8Array | number[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function sameClue(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Solve one line exactly: `line` (cells) against `clue`. Writes the cells every
 * consistent placement agrees on into `out` and returns true, or false when no
 * placement fits (a contradiction). Scratch arrays are allocated per call.
 */
function solveLine(line: Int8Array, clue: number[], out: Int8Array): boolean {
  const L = line.length;
  const k = clue.length;
  const emptyBefore = new Int32Array(L + 1);
  const filledBefore = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number): boolean => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a: number, b: number): boolean => filledBefore[b] - filledBefore[a] === 0;

  // fwd[j * (L+1) + i]: blocks 0..j-1 fit in [0, i).
  const W1 = L + 1;
  const fwd = new Uint8Array((k + 1) * W1);
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;

  // bwd[j * (L+2) + i]: blocks j..k-1 fit in [i, L).
  const W2 = L + 2;
  const bwd = new Uint8Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }

  const canEmpty = new Uint8Array(L);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        canEmpty[c] = 1;
        break;
      }
    }
  }
  const fillMark = new Int32Array(L + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left = j === 0 ? fwd[s] === 1 : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1 ? bwd[k * W2 + e] === 1 : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++;
      fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (line[c] === FILLED) {
      if (!f) return false;
      out[c] = FILLED;
    } else if (line[c] === EMPTY) {
      if (!e) return false;
      out[c] = EMPTY;
    } else {
      if (!f && !e) return false;
      out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
    }
  }
  return true;
}

/** Count the placements of `clue` consistent with `line`, capped at `cap`. */
function countPlacements(line: Int8Array, clue: number[], cap: number): number {
  const L = line.length;
  const k = clue.length;
  const emptyBefore = new Int32Array(L + 1);
  const filledBefore = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number): boolean => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a: number, b: number): boolean => filledBefore[b] - filledBefore[a] === 0;
  const W = L + 1;
  const cnt = new Float64Array((k + 1) * W);
  for (let i = 0; i <= L; i++) cnt[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    for (let i = 1; i <= L; i++) {
      let v = cnt[j * W + i - 1];
      if (line[i - 1] === FILLED) v = 0;
      const s = i - len;
      if (s >= 0 && noEmpty(s, i)) {
        if (j === 1) v += cnt[s];
        else if (s >= 1 && line[s - 1] !== FILLED) v += cnt[(j - 1) * W + s - 1];
      }
      cnt[j * W + i] = v > cap ? cap : v;
    }
  }
  return cnt[k * W + L];
}

/**
 * Enumerate the placements of `clue` consistent with `line` (at most `cap`),
 * each as a full line array (FILLED where a block sits, EMPTY elsewhere).
 * Placements come out in deterministic order (block starts ascending).
 */
function enumPlacements(line: Int8Array, clue: number[], cap: number): Int8Array[] {
  const L = line.length;
  const k = clue.length;
  const out: Int8Array[] = [];
  const starts = new Int32Array(k);
  const rec = (j: number, from: number): void => {
    if (out.length >= cap) return;
    if (j === k) {
      // Every preset FILLED cell must be covered by a block.
      const placed = new Int8Array(L).fill(EMPTY);
      for (let b = 0; b < k; b++) for (let c = starts[b]; c < starts[b] + clue[b]; c++) placed[c] = FILLED;
      for (let c = 0; c < L; c++) if (line[c] === FILLED && placed[c] !== FILLED) return;
      out.push(placed);
      return;
    }
    const len = clue[j];
    // Latest start that still leaves room for the remaining blocks.
    let rest = 0;
    for (let b = j + 1; b < k; b++) rest += clue[b] + 1;
    for (let s = from; s + len + rest <= L; s++) {
      // Block cells must not be preset EMPTY; separator before must not be FILLED.
      let ok = true;
      for (let c = s; c < s + len; c++) if (line[c] === EMPTY) { ok = false; break; }
      if (!ok) continue;
      if (j > 0 && line[s - 1] === FILLED) continue;
      // No preset FILLED cell may fall in the gap before this block.
      if (j === 0) {
        let bad = false;
        for (let c = 0; c < s; c++) if (line[c] === FILLED) { bad = true; break; }
        if (bad) continue;
      } else {
        let bad = false;
        for (let c = starts[j - 1] + clue[j - 1] + 1; c < s; c++) if (line[c] === FILLED) { bad = true; break; }
        if (bad) continue;
      }
      starts[j] = s;
      rec(j + 1, s + len + 1);
      if (out.length >= cap) return;
    }
  };
  rec(0, 0);
  return out;
}

/** Whether a grid with no unknown cell satisfies every clue. */
function verify(p: Puzzle, grid: Int8Array): boolean {
  const { width: W, height: H } = p;
  for (let y = 0; y < H; y++) if (!sameClue(lineClue(grid.subarray(y * W, (y + 1) * W)), p.rows[y])) return false;
  for (let x = 0; x < W; x++) {
    const col = new Int8Array(H);
    for (let y = 0; y < H; y++) col[y] = grid[y * W + x];
    if (!sameClue(lineClue(col), p.cols[x])) return false;
  }
  return true;
}

type PropStatus = 'solved' | 'stuck' | 'contradiction';

/**
 * Line solving to a fixed point on `grid` (changed in place). `work` counts the
 * line solves spent; it stops with 'stuck' when `budget` is exceeded.
 * When `dirtyRows`/`dirtyCols` are given, only those lines are (re)solved at
 * first; a trial that changes one cell passes just its row and column, which
 * makes probing cheap.
 */
function propagate(
  p: Puzzle,
  grid: Int8Array,
  budget: { work: number; limit: number },
  dirtyRows: Uint8Array | null = null,
  dirtyCols: Uint8Array | null = null,
): PropStatus {
  const { width: W, height: H } = p;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const rowBuf = new Int8Array(W);
  const rowOut = new Int8Array(W);
  const colBuf = new Int8Array(H);
  const colOut = new Int8Array(H);
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++budget.work > budget.limit) return 'stuck';
      if (!solveLine(rowBuf, p.rows[y], rowOut)) return 'contradiction';
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++budget.work > budget.limit) return 'stuck';
      if (!solveLine(colBuf, p.cols[x], colOut)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(p, grid) ? 'solved' : 'contradiction';
}

/**
 * Per-cell filled fractions: for each cell, the share of the line's consistent
 * placements that fill it (0 for preset EMPTY, 1 for preset FILLED). Counts are
 * capped at 1e12, which keeps the ratios meaningful while never overflowing.
 */
function fillFractions(line: Int8Array, clue: number[]): Float64Array {
  const L = line.length;
  const k = clue.length;
  const CAP = 1e12;
  const emptyBefore = new Int32Array(L + 1);
  const filledBefore = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number): boolean => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a: number, b: number): boolean => filledBefore[b] - filledBefore[a] === 0;
  const W1 = L + 1;
  const fwd = new Float64Array((k + 1) * W1);
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    for (let i = 1; i <= L; i++) {
      let v = fwd[j * W1 + i - 1];
      if (line[i - 1] === FILLED) v = 0;
      const s = i - len;
      if (s >= 0 && noEmpty(s, i)) {
        if (j === 1) v += fwd[s];
        else if (s >= 1 && line[s - 1] !== FILLED) v += fwd[(j - 1) * W1 + s - 1];
      }
      fwd[j * W1 + i] = v > CAP ? CAP : v;
    }
  }
  const W2 = L + 2;
  const bwd = new Float64Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    for (let i = L - 1; i >= 0; i--) {
      let v = line[i] !== FILLED ? bwd[j * W2 + i + 1] : 0;
      const e = i + len;
      if (e <= L && noEmpty(i, e)) {
        if (j === k - 1) v += bwd[k * W2 + e];
        else if (e < L && line[e] !== FILLED) v += bwd[(j + 1) * W2 + e + 1];
      }
      bwd[j * W2 + i] = v > CAP ? CAP : v;
    }
  }
  const total = fwd[k * W1 + L];
  const frac = new Float64Array(L);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) {
      frac[c] = 1;
      continue;
    }
    if (line[c] === EMPTY || total === 0) {
      frac[c] = 0;
      continue;
    }
    let ways = 0;
    for (let j = 0; j < k; j++) {
      const len = clue[j];
      for (let s = 0; s + len <= L; s++) {
        if (c < s || c >= s + len) continue;
        if (!noEmpty(s, s + len)) continue;
        const left = j === 0 ? fwd[s] : s >= 1 && line[s - 1] !== FILLED ? fwd[j * W1 + s - 1] : 0;
        if (left === 0) continue;
        const e = s + len;
        const right = j === k - 1 ? bwd[k * W2 + e] : e < L && line[e] !== FILLED ? bwd[(j + 1) * W2 + e + 1] : 0;
        ways += left * right;
        if (ways > CAP * total) break;
      }
      if (ways > CAP * total) break;
    }
    frac[c] = ways / total;
  }
  return frac;
}

/** The line (row or column) with the fewest unknown cells. */
function branchLine(
  p: Puzzle,
  grid: Int8Array,
): { isRow: boolean; index: number; line: Int8Array; clue: number[] } | null {
  const { width: W, height: H } = p;
  let best: { isRow: boolean; index: number; line: Int8Array; clue: number[] } | null = null;
  let bestUnknown = Infinity;
  const consider = (isRow: boolean, index: number, line: Int8Array, clue: number[]): void => {
    let unknown = 0;
    for (const c of line) if (c === UNKNOWN) unknown++;
    if (unknown === 0) return;
    if (unknown < bestUnknown) {
      bestUnknown = unknown;
      best = { isRow, index, line: line.slice(), clue };
    }
  };
  const rowBuf = new Int8Array(W);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) rowBuf[x] = grid[y * W + x];
    consider(true, y, rowBuf, p.rows[y]);
  }
  const colBuf = new Int8Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) colBuf[y] = grid[y * W + x];
    consider(false, x, colBuf, p.cols[x]);
  }
  return best;
}

const PLACEMENT_BRANCH_MAX = 2000;

/** Depth-first search. Returns the solved grid, or null (contradiction everywhere or budget spent). */
function search(p: Puzzle, grid: Int8Array, budget: { work: number; limit: number }): Int8Array | null {
  const status = propagate(p, grid, budget);
  if (status === 'contradiction' || budget.work > budget.limit) return null;
  if (status === 'solved') return grid;
  const branch = branchLine(p, grid);
  if (branch === null) return null;
  const { width: W } = p;
  const count = countPlacements(branch.line, branch.clue, PLACEMENT_BRANCH_MAX + 1);
  if (count > 1 && count <= PLACEMENT_BRANCH_MAX) {
    // Branch on whole line placements: each one settles a full line at once.
    const placements = enumPlacements(branch.line, branch.clue, PLACEMENT_BRANCH_MAX + 1);
    for (const placed of placements) {
      const g = grid.slice();
      if (branch.isRow) {
        for (let x = 0; x < W; x++) g[branch.index * W + x] = placed[x];
      } else {
        for (let y = 0; y < p.height; y++) g[y * W + branch.index] = placed[y];
      }
      const solved = search(p, g, budget);
      if (solved !== null) return solved;
      if (budget.work > budget.limit) return null;
    }
    return null;
  }
  // Too many placements: branch on the line's most balanced unknown cell
  // (closest to a 50/50 split of its placements), most likely value first.
  const frac = fillFractions(branch.line, branch.clue);
  let cell = -1;
  let cellFrac = 0;
  let bestGap = Infinity;
  for (let i = 0; i < frac.length; i++) {
    if (branch.line[i] !== UNKNOWN) continue;
    const gap = Math.abs(frac[i] - 0.5);
    if (gap < bestGap) {
      bestGap = gap;
      cellFrac = frac[i];
      cell = branch.isRow ? branch.index * W + i : i * W + branch.index;
    }
  }
  if (cell < 0) return null;
  const order = cellFrac >= 0.5 ? [FILLED, EMPTY] : [EMPTY, FILLED];
  for (const v of order) {
    const g = grid.slice();
    g[cell] = v;
    const solved = search(p, g, budget);
    if (solved !== null) return solved;
    if (budget.work > budget.limit) return null;
  }
  return null;
}

/**
 * Probing on `grid` (changed in place): line solving, then each unknown cell
 * tried filled and empty; a value that contradicts is ruled out (the other is
 * set), the cells both trials agree on are set, and it goes on until a full
 * pass moves nothing. {status} is 'solved', 'stuck' or 'contradiction'.
 * `budget` caps the line solves spent; it stops with 'stuck' when exceeded.
 */
function probe(p: Puzzle, grid: Int8Array, budget: { work: number; limit: number }): PropStatus {
  let status = propagate(p, grid, budget);
  if (status !== 'stuck' || budget.work > budget.limit) return status;
  for (let moved = true; moved; ) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      const y = (cell / p.width) | 0;
      const x = cell % p.width;
      const dr = new Uint8Array(p.height);
      const dc = new Uint8Array(p.width);
      dr[y] = 1;
      dc[x] = 1;
      const gA = grid.slice();
      gA[cell] = FILLED;
      const sA = propagate(p, gA, budget, dr, dc);
      if (sA === 'solved') {
        grid.set(gA);
        return 'solved';
      }
      if (budget.work > budget.limit) return 'stuck';
      const dr2 = new Uint8Array(p.height);
      const dc2 = new Uint8Array(p.width);
      dr2[y] = 1;
      dc2[x] = 1;
      const gB = grid.slice();
      gB[cell] = EMPTY;
      const sB = propagate(p, gB, budget, dr2, dc2);
      if (budget.work > budget.limit) return 'stuck';
      if (sB === 'solved' && sA === 'contradiction') {
        grid.set(gB);
        return 'solved';
      }
      if (sA === 'contradiction' && sB === 'contradiction') return 'contradiction';
      let changed = false;
      if (sA === 'contradiction') {
        grid.set(gB);
        changed = true;
      } else if (sB === 'contradiction') {
        grid.set(gA);
        changed = true;
      } else {
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && gA[i] !== UNKNOWN && gA[i] === gB[i]) {
            grid[i] = gA[i];
            changed = true;
          }
        }
        if (changed) {
          const s = propagate(p, grid, budget);
          if (s !== 'stuck') return s;
        }
      }
      if (changed) moved = true;
    }
  }
  return 'stuck';
}

/** Solve one puzzle. `probeLimit`/`dfsLimit` are the line-solve budgets. */
function solvePuzzle(p: Puzzle, probeLimit: number, dfsLimit: number): Int8Array {
  const grid = new Int8Array(p.width * p.height);
  const probeBudget = { work: 0, limit: probeLimit };
  const probeStatus = probe(p, grid, probeBudget);
  if (probeStatus === 'solved') {
    const final = new Int8Array(grid.length);
    for (let i = 0; i < grid.length; i++) final[i] = grid[i] === FILLED ? FILLED : EMPTY;
    return final;
  }
  const dfsBudget = { work: 0, limit: dfsLimit };
  const solved = search(p, grid, dfsBudget);
  const out = solved ?? grid;
  // Always answer in the stated format: unknown cells read as empty.
  const final = new Int8Array(out.length);
  for (let i = 0; i < out.length; i++) final[i] = out[i] === FILLED ? FILLED : EMPTY;
  return final;
}

function gridText(p: Puzzle, grid: Int8Array): string {
  const lines: string[] = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    lines.push(row);
  }
  return lines.join('\n') + '\n';
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const puzzle = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const cells = puzzle.width * puzzle.height;
  // Work budgets scale with puzzle size; the whole set stays far inside the
  // 60 s wall because every limit is work, not time. Probing settles the
  // medium puzzles almost completely; the large ones get a capped probe so
  // they fail fast instead of eating the wall.
  const probeLimit = cells <= 2500 ? 100000 : 30000;
  const dfsLimit = 4000 + cells * 10;
  const grid = solvePuzzle(puzzle, probeLimit, dfsLimit);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
