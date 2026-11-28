// Pulls the engine out of the page and checks every generated puzzle independently.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const E = new Function(src + '; return sleeperEngine;')()();

const runs = +process.argv[3] || 12;
let failures = 0;
for (const diff of ['easy', 'medium', 'hard']) {
  for (let n = 3; n <= 9; n++) {
    let ms = 0, maxMs = 0, score = 0, singles = 0, cagesTot = 0, tries = 0, big = 0, maxTarget = 0;
    const ops = { '': 0, '+': 0, '-': 0, '*': 0, '/': 0 };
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
      // 3. exactly one solution, recounted with a much larger budget
      const res = E.countSolutions(n, p.cages, 2, 5e6);
      if (res.aborted || res.count !== 1) { failures++; console.log('NOT UNIQUE', diff, n, k, res.count, res.aborted); }
    }
    console.log(`${diff.padEnd(6)} ${n}x${n}  avg ${(ms / runs).toFixed(0).padStart(5)}ms  max ${String(maxMs).padStart(5)}ms  tries ${(tries / runs).toFixed(1).padStart(5)}  score ${(score / runs).toFixed(1).padStart(6)}  cages ${(cagesTot / runs).toFixed(1).padStart(5)}  singles ${(singles / runs).toFixed(1)}  biggest ${big}  maxTarget ${maxTarget}  ops ${JSON.stringify(ops)}`);
  }
}
console.log(failures ? `FAILURES: ${failures}` : 'ALL CHECKS PASSED');
