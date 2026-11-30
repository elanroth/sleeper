// Checks tools/read_play.js against a game recorded through the app itself (test/fixtures),
// and against a game "played" here by the ladder, logged the way the app logs it.
// Usage: node test/read_play.test.js
const fs = require('fs');
const path = require('path');
const R = require('../tools/read_play.js');
const E = R.loadEngine(path.join(__dirname, '..', 'index.html'));
let failures = 0;
const expect = (what, got, want) => { if (got !== want) { failures++; console.log('WRONG', what, 'got', got, 'want', want); } };

// 1. the recorded game: a slip and an undo, pencil marks, an erase, a check, a hint, the lot
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'play-5x5.json'), 'utf8'));
const rec = data.games[0], g = R.replay(E, rec);
expect('warnings on the recorded game', g.trust.join('; '), '');
expect('recorded game replays to the solution', g.solvedOnReplay, true);
expect('digits written right', g.moves.filter(m => m.right).length, rec.log.filter(e => e[1] === 'v' && e[6] === 1).length);
expect('slips', g.slips.length, rec.log.filter(e => e[1] === 'v' && e[3] > 0 && e[6] === 0).length);
expect('digits shown by a hint', g.shown.length, 1);
expect('hints explained', g.asked, 1);
expect('checks', g.checks, 1);
expect('undos', g.undos, 1);
expect('cell taps', g.taps, rec.log.filter(e => e[1] === 's').length);
expect('nothing left open at the end', g.left.length, 0);
expect('report mentions the opening', /Opening: \d+ digits were one step away/.test(R.report(E, data).text), true);
expect('two games give a combined table', /All 2 games together/.test(R.report(E, { games: [rec, rec] }).text), true);

// 1b. the same game as it comes back from the database: filed under device and game id,
//     with one list returned as an object keyed by position
{
  const stored = JSON.parse(JSON.stringify(rec));
  stored.name = 'Tester';
  stored.log = Object.assign({}, stored.log);                 // { "0": [...], "1": [...], ... }
  const back = R.fromCloud({ devA: { [rec.id]: stored } });
  expect('cloud: one game', back.games.length, 1);
  expect('cloud: the log is a list again', Array.isArray(back.games[0].log) && back.games[0].log.length === rec.log.length, true);
  expect('cloud: device kept', back.games[0].device, 'devA');
  expect('cloud: name carried', back.name, 'Tester');
  expect('cloud: replays to the solution', R.replay(E, back.games[0]).solvedOnReplay, true);
}

// 2. a game played by the ladder, single-cell cages left until last, as a sweep of the grid would
for (const [n, diff, seed] of [[6, 'medium', 11], [7, 'hard', 12], [5, 'easy', 13]]) {
  const p = E.generate({ n, diff, seed }), vals = new Array(n * n).fill(0), cache = new Map(), log = [];
  const singles = new Set(p.cages.filter(c => c.cells.length === 1).map(c => c.cells[0]));
  let t = 0, written = 0, shown = 0;
  for (let left = n * n; left > 0; left--) {
    const st = E.steps(n, p.cages, vals, cache);
    let pick = null;
    for (const lv of E.LADDER) { pick = st.moves[lv].find(m => !singles.has(m.i)) || pick; if (pick && !singles.has(pick.i)) break; }
    if (!pick) for (const lv of E.LADDER) if (st.moves[lv].length) { pick = st.moves[lv][0]; break; }
    t += 20;
    if (!pick) {   // the ladder is dry: take a hint's digit, as the app would give one
      const i = vals.indexOf(0);
      log.push([t, 'h', i, 'o', 1]); vals[i] = p.solution[i]; shown++;
      continue;
    }
    log.push([t, 's', pick.i]);
    log.push([t + 5, 'v', pick.i, pick.v, E.stepFor(st, pick.i, pick.v), st.level, 1]);
    vals[pick.i] = pick.v; written++;
  }
  const made = { id: 'bot' + seed, at: '2026-11-30T00:00:00.000Z', n, diff, seed: p.seed, rating: [p.level, p.score, 0], cages: p.cages.map(c => [c.op, c.target, c.cells]), solution: p.solution.join(''), ms: t * 100, hints: shown, done: true, log };
  const b = R.replay(E, made);
  expect(`bot ${n}x${n} ${diff}: warnings`, b.trust.join('; '), '');
  expect(`bot ${n}x${n} ${diff}: replays to the solution`, b.solvedOnReplay, true);
  expect(`bot ${n}x${n} ${diff}: digits written`, b.moves.length, written);
  expect(`bot ${n}x${n} ${diff}: digits shown`, b.shown.length, shown);
  // the step the reader works out for each digit is the one logged when it was written
  const logged = log.filter(e => e[1] === 'v').map(e => e[4]).join(''), read = b.moves.map(m => m.level).join('');
  expect(`bot ${n}x${n} ${diff}: steps agree with the log`, read, logged);
  // single-cell cages were left for later, and that is reported as style, not as a miss
  const lateSingles = b.opening.leftForLater.filter(x => x.level === 'g').length;
  if (singles.size && !lateSingles && b.opening.open > singles.size) { failures++; console.log('WRONG', `bot ${n}x${n} ${diff}: single-cell cages left for later were not noticed`); }
  if (/single-cell cage\s+open/.test(R.report(E, { games: [made] }).text.split('What you were not clicking')[1] || '')) { failures++; console.log('WRONG', 'single-cell cages listed as not clicked'); }
}
console.log(failures ? `FAILURES: ${failures}` : 'ALL CHECKS PASSED');
if (failures) process.exitCode = 1;
