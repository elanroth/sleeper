// Pulls the engine out of the page and checks every generated puzzle independently.
// Usage: node test/engine.test.js [path/to/index.html] [runs per size and difficulty]
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E = new Function(src + '; return sleepierEngine;')()();

// A second, deliberately simple solver that shares no code with the engine's. Every
// puzzle's uniqueness is confirmed with it, so a mistake in the engine's solver cannot
// vouch for itself.
const referenceCount = (function () {
  /* Backtracking count of solutions, most-constrained cell first. Stops at `limit`
     solutions or after `budget` nodes. `branches` counts the points where no cell was
     forced. */
  function countSolutions(n, cages, limit, budget) {
    const N = n * n, full = ((1 << (n + 1)) - 1) & ~1, K = cages.length;
    const cageOf = new Int16Array(N), size = new Int8Array(K), filled = new Int8Array(K);
    const sum = new Int32Array(K), prod = new Float64Array(K), target = new Int32Array(K), opc = new Int8Array(K);
    const CODE = { '': 0, '+': 1, '*': 2, '-': 3, '/': 4 };
    for (let k = 0; k < K; k++) {
      size[k] = cages[k].cells.length; target[k] = cages[k].target; opc[k] = CODE[cages[k].op]; prod[k] = 1;
      for (const i of cages[k].cells) cageOf[i] = k;
    }
    const pw = [1];
    for (let i = 1; i <= 12; i++) pw.push(pw[i - 1] * n);
    const pop = new Int8Array(1 << (n + 1));
    for (let m = 1; m < pop.length; m++) pop[m] = pop[m >> 1] + (m & 1);
    const val = new Int8Array(N), rowU = new Int32Array(n), colU = new Int32Array(n);
    const found = [];
    let nodes = 0, count = 0, branches = 0, aborted = false;

    function candidates(i) {
      const m = full & ~(rowU[(i / n) | 0] | colU[i % n]);
      if (!m) return 0;
      const k = cageOf[i], rem = size[k] - filled[k] - 1, t = target[k];
      let out = 0;
      switch (opc[k]) {
        case 0:
          return m & (1 << t);
        case 1:
          for (let v = 1; v <= n; v++) if (m & (1 << v)) {
            const s = sum[k] + v;
            if (rem === 0 ? s === t : (s + rem <= t && s + rem * n >= t)) out |= 1 << v;
          }
          return out;
        case 2:
          for (let v = 1; v <= n; v++) if (m & (1 << v)) {
            const p = prod[k] * v;
            if (t % p === 0) { const q = t / p; if (rem === 0 ? q === 1 : q <= pw[rem]) out |= 1 << v; }
          }
          return out;
        case 3:
          if (rem === 1) { for (let v = 1; v <= n; v++) if ((m & (1 << v)) && (v + t <= n || v - t >= 1)) out |= 1 << v; }
          else { const o = sum[k]; for (let v = 1; v <= n; v++) if ((m & (1 << v)) && Math.abs(o - v) === t) out |= 1 << v; }
          return out;
        default:
          if (rem === 1) { for (let v = 1; v <= n; v++) if ((m & (1 << v)) && (v * t <= n || v % t === 0)) out |= 1 << v; }
          else { const o = sum[k]; for (let v = 1; v <= n; v++) if ((m & (1 << v)) && (o === v * t || v === o * t)) out |= 1 << v; }
          return out;
      }
    }

    function search(empty) {
      if (empty === 0) { count++; found.push(Array.from(val)); return; }
      if (++nodes > budget) { aborted = true; return; }
      let best = -1, bestMask = 0, bestCnt = 99;
      for (let i = 0; i < N; i++) {
        if (val[i]) continue;
        const m = candidates(i);
        if (!m) return;
        const c = pop[m];
        if (c < bestCnt) { best = i; bestMask = m; bestCnt = c; if (c === 1) break; }
      }
      if (bestCnt > 1) branches++;
      const r = (best / n) | 0, c = best % n, k = cageOf[best];
      for (let v = 1; v <= n; v++) {
        if (!(bestMask & (1 << v))) continue;
        const bit = 1 << v;
        val[best] = v; rowU[r] |= bit; colU[c] |= bit; filled[k]++; sum[k] += v; prod[k] *= v;
        search(empty - 1);
        val[best] = 0; rowU[r] &= ~bit; colU[c] &= ~bit; filled[k]--; sum[k] -= v; prod[k] /= v;
        if (count >= limit || aborted) return;
      }
    }
    search(N);
    return { count: count, found: found, nodes: nodes, branches: branches, aborted: aborted };
  }
  return countSolutions;
})();

const runs = +process.argv[3] || 12;
let failures = 0;
for (const diff of ['easiest', 'easy', 'medium', 'hard']) {
  for (let n = 3; n <= 9; n++) {
    let ms = 0, maxMs = 0, score = 0, singles = 0, cagesTot = 0, tries = 0, big = 0, maxTarget = 0;
    const levels = {};
    const ops = { '': 0, '+': 0, '-': 0, '*': 0, '/': 0 };
    const ladder = {};
    for (let k = 0; k < runs; k++) {
      const p = E.generate({ n, diff, seed: 1000 * n + 17 * k + diff.length });
      ms += p.ms; maxMs = Math.max(maxMs, p.ms); score += p.score; tries += p.tries;
      // 1. solution is a Latin square
      for (let a = 0; a < n; a++) {
        const row = new Set(), col = new Set();
        for (let b = 0; b < n; b++) { row.add(p.solution[a * n + b]); col.add(p.solution[b * n + a]); }
        if (row.size !== n || col.size !== n) { failures++; console.log('NOT LATIN', diff, n, k); }
      }
      // 2. cages partition the grid, are connected, and their clue fits the solution
      const seen = new Set();
      for (const cg of p.cages) {
        cagesTot++; ops[cg.op]++; maxTarget = Math.max(maxTarget, cg.target);
        if (cg.cells.length === 1) singles++;
        big = Math.max(big, cg.cells.length);
        for (const i of cg.cells) { if (seen.has(i)) { failures++; console.log('OVERLAP'); } seen.add(i); }
        if (!E.satisfied(cg, cg.cells.map(i => p.solution[i]))) { failures++; console.log('CLUE WRONG', diff, n, k, cg); }
        if ((cg.op === '-' || cg.op === '/') && cg.cells.length !== 2) { failures++; console.log('BAD ARITY'); }
        const reach = new Set([cg.cells[0]]), q = [cg.cells[0]];
        while (q.length) {
          const i = q.pop(), r = (i / n) | 0, c = i % n;
          for (const j of [r > 0 ? i - n : -1, r < n - 1 ? i + n : -1, c > 0 ? i - 1 : -1, c < n - 1 ? i + 1 : -1])
            if (j >= 0 && cg.cells.includes(j) && !reach.has(j)) { reach.add(j); q.push(j); }
        }
        if (reach.size !== cg.cells.length) { failures++; console.log('DISCONNECTED', cg.cells); }
      }
      if (seen.size !== n * n) { failures++; console.log('NOT A PARTITION'); }
      // 2b. candidates never rule out the solution: on the empty board and half filled in
      for (const keep of [0, 2]) {
        const vals = p.solution.map((v, i) => (keep && i % keep === 0 ? v : 0));
        const cand = E.candidates(n, p.cages, vals, new Map());
        for (let i = 0; i < n * n; i++) if (!vals[i] && !(cand[i] & (1 << p.solution[i]))) { failures++; console.log('CANDIDATES DROP THE SOLUTION', diff, n, k, i); }
      }
      let ladderHardest = -1, ladderStuck = false;
      // 2c. the ladder is sound: solving by its steps alone, every digit any step offers is the solution's
      {
        const vals = new Array(n * n).fill(0), cache = new Map();
        let left = n * n, guard = 0;
        while (left > 0 && guard++ < 200) {
          const st = E.steps(n, p.cages, vals, cache);
          for (const lv of E.LADDER) for (const mv of st.moves[lv]) {
            if (p.solution[mv.i] !== mv.v || vals[mv.i]) { failures++; console.log('LADDER WRONG', diff, n, k, lv, mv); }
            if (E.stepFor(st, mv.i, mv.v) === 'o') { failures++; console.log('STEPFOR MISSES', diff, n, k, lv); }
          }
          ladder[st.level] = (ladder[st.level] || 0) + 1;
          if (st.level === 'o') ladderStuck = true; else ladderHardest = Math.max(ladderHardest, E.LADDER.indexOf(st.level));
          let i = st.level === 'o' ? vals.indexOf(0) : st.moves[st.level][0].i;
          vals[i] = p.solution[i]; left--;
        }
      }
      // 3. exactly one solution, recounted with a much larger budget
      const res = referenceCount(n, p.cages, 2, 2e7);
      if (res.aborted || res.count !== 1) { failures++; console.log('NOT UNIQUE', diff, n, k, res.count, res.aborted); }
      else if (res.found[0].join() !== p.solution.join()) { failures++; console.log('WRONG SOLUTION', diff, n, k); }
      // 4. the rating only ever takes sound steps: where it finishes, its grid is the
      //    solution; where it stops, every open cell still allows its true digit
      const r = E.rate(n, p.cages, new Map(), 0);
      const shown = r.search ? 'search' : r.level;
      levels[shown] = (levels[shown] || 0) + 1;
      if (r.broken || (r.level !== 'o' && E.LADDER.indexOf(r.level) < 0)) { failures++; console.log('RATING BROKE', diff, n, k, r.level); }
      else if (!r.search) {
        if (r.grid.join() !== p.solution.join()) { failures++; console.log('RATING REACHED A WRONG GRID', diff, n, k); }
        if (r.score !== p.score || r.level !== p.level) { failures++; console.log('RATING NOT REPEATABLE', diff, n, k, r.score, p.score); }
      } else {
        for (let i = 0; i < n * n; i++) if (!(r.open[i] & (1 << p.solution[i]))) { failures++; console.log('RATING DROPPED THE SOLUTION', diff, n, k, i); break; }
        if (!p.search) { failures++; console.log('RATING NOT REPEATABLE', diff, n, k, r.level, p.level); }
      }
      if (!(p.score > 0) || !isFinite(p.score)) { failures++; console.log('BAD SCORE', diff, n, k, p.score); }
      // 4b. the rating and the hints speak the same language: solving by the ladder alone
      //     (2c) runs dry exactly when the rating says 'o', and otherwise the hardest step
      //     it used is the rating's level
      if (ladderStuck !== (r.level === 'o')) { failures++; console.log('RATING AND LADDER DISAGREE ON TRIAL AND ERROR', diff, n, k, r.level); }
      else if (!ladderStuck && E.LADDER[ladderHardest] !== r.level) { failures++; console.log('RATING AND LADDER DISAGREE ON THE HARDEST STEP', diff, n, k, r.level, E.LADDER[ladderHardest]); }
    }
    console.log(`${diff.padEnd(7)} ${n}x${n}  avg ${(ms / runs).toFixed(0).padStart(5)}ms  max ${String(maxMs).padStart(5)}ms  tries ${(tries / runs).toFixed(1).padStart(5)}  score ${(score / runs).toFixed(1).padStart(6)}  levels ${JSON.stringify(levels)}  cages ${(cagesTot / runs).toFixed(1).padStart(5)}  singles ${(singles / runs).toFixed(1)}  biggest ${big}  maxTarget ${maxTarget}  ops ${JSON.stringify(ops)}  ladder ${JSON.stringify(ladder)}`);
  }
}
console.log(failures ? `FAILURES: ${failures}` : 'ALL CHECKS PASSED');
if (failures) process.exitCode = 1;
