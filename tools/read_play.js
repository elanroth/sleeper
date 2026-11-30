#!/usr/bin/env node
/* Reads a play file exported from Sleepier (Your play, then Share my play data) and shows
   what was open on the board while you played.

   Usage:  node tools/read_play.js path/to/sleepier-play-2026-11-30.json [--game 3]
           node tools/read_play.js            the newest sleepier-play-*.json in ~/Downloads
           node tools/read_play.js --cloud    the games sent from the app (Send my play record),
                                              fetched with the firebase command you are signed in to
           add --save file.json to keep a copy of what --cloud fetched

   Each recorded game carries its cages, its solution and a log of every tap. This script
   rebuilds the board tap by tap and, at each point, asks the engine's ladder of solving
   steps which digits could be placed and by which step. From that it reports:

     - the opening: the digits that were one step away on the empty board, and which of
       them you left for later. Sweeping the grid first and coming back to the single-cell
       cages is a style, so nothing in the opening is counted against you;
     - after the opening, per kind of step: how many times it was open, how long it
       typically waited, and how many other digits you wrote first;
     - what you are not clicking: the digits that sat one step away longest while you
       worked elsewhere. Single-cell cages are left out of that list;
     - cells you tapped and left without writing, where a step was open;
     - digits you wrote that no named step gives, slips, hints and checks.

   It uses the ladder in this checkout's index.html, whatever version recorded the game. */
const fs = require('fs');
const path = require('path');

const NAMES = {
  g: 'single-cell cage', e: 'last cell in a line', s: 'only digit a cell can take', l: 'only cell for a digit',
  m: 'line total', p: 'locked pair or triple', r: 'digit a cage must put in a line', c: 'chain of eliminations', o: 'no named step'
};

function loadEngine(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const src = html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
  return new Function(src + '; return sleepierEngine;')()();
}
function clock(tenths) { const s = Math.round(tenths / 10); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function median(a) { if (!a.length) return 0; const b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }

/* Rebuilds one recorded game. Returns what happened, with the ladder's view at each step. */
function replay(E, rec) {
  const n = rec.n, N = n * n;
  const cages = rec.cages.map(function (c) { return { op: c[0], target: c[1], cells: c[2] }; });
  const sol = String(rec.solution).split('').map(Number);
  const where = function (i) { return 'r' + (((i / n) | 0) + 1) + 'c' + (i % n + 1); };
  const order = E.LADDER, rank = {};
  order.forEach(function (lv, k) { rank[lv] = k; });

  const values = new Array(N).fill(0), hinted = new Set(), stack = [], cache = new Map();
  /* cell -> { since, passes, first } for digits one step away. A digit that only a chain
     reaches is not "open": on an easy board a chain reaches every cell from the start. */
  const open = new Map();
  const direct = function (lv) { return !!lv && lv !== 'c'; };
  let levelNow = new Map(), boardLevel = 'o', atStart = null, tLast = 0;
  const out = {
    id: rec.id, n: n, diff: rec.diff, rating: rec.rating, at: rec.at, done: !!rec.done, ms: rec.ms,
    moves: [], shown: [], asked: 0, checks: 0, undos: 0, erases: 0, slips: [], taps: 0, tappedAndLeft: [],
    left: [], pauses: [], trust: [], hasTaps: false
  };

  function look(t) {
    const board = values.map(function (v, i) { return v === sol[i] ? v : 0; });   /* a wrong digit is read as empty */
    const st = E.steps(n, cages, board, cache);
    levelNow = new Map();
    order.forEach(function (lv) { st.moves[lv].forEach(function (mv) { if (!levelNow.has(mv.i)) levelNow.set(mv.i, lv); }); });
    boardLevel = st.level;
    open.forEach(function (o, i) { if (!direct(levelNow.get(i)) || values[i] === sol[i]) open.delete(i); });
    levelNow.forEach(function (lv, i) { if (direct(lv) && values[i] !== sol[i] && !open.has(i)) open.set(i, { since: t, passes: 0, first: lv }); });
    if (!atStart) { atStart = new Map(); levelNow.forEach(function (lv, i) { if (direct(lv)) atStart.set(i, lv); }); }
  }
  look(0);

  let pending = null;   /* the last plain tap on a cell, until we see whether a digit followed */
  function settle(wrote) {
    if (pending && !wrote && pending.level) out.tappedAndLeft.push(pending);
    pending = null;
  }

  (rec.log || []).forEach(function (e) {
    if (!Array.isArray(e)) return;
    const t = e[0], kind = e[1];
    if (t - tLast >= 300) out.pauses.push({ at: tLast, for: t - tLast, level: boardLevel, open: open.size });
    tLast = t;
    if (kind === 's') {
      out.hasTaps = true; out.taps++;
      if (e[3] === undefined) {
        settle(false);
        pending = { t: t, cell: e[2], where: where(e[2]), level: !values[e[2]] && direct(levelNow.get(e[2])) ? levelNow.get(e[2]) : '' };
      }
      return;
    }
    if (kind === 'v') {
      const i = e[2], d = e[3];
      if (pending && pending.cell === i) settle(true); else settle(false);
      stack.push({ i: i, prev: values[i] });
      if (!d) { values[i] = 0; look(t); return; }
      const o = open.get(i), right = d === sol[i];
      if (e[6] !== undefined && !!e[6] !== right) out.trust.push('digit at ' + clock(t) + ' was logged ' + (e[6] ? 'right' : 'wrong') + ' but replays ' + (right ? 'right' : 'wrong'));
      const mv = {
        t: t, cell: i, where: where(i), digit: d, right: right,
        level: right ? (levelNow.get(i) || 'o') : '', waited: o ? t - o.since : 0, passes: o ? o.passes : 0,
        boardLevel: boardLevel, wasOpenAtStart: atStart.has(i), cage: cages.findIndex(function (c) { return c.cells.indexOf(i) >= 0; })
      };
      out.moves.push(mv);
      if (!right) out.slips.push(mv);
      open.forEach(function (x, j) { if (j !== i) x.passes++; });
      values[i] = d;
      look(t);
      return;
    }
    settle(false);
    if (kind === 'h') {
      if (e[4] === 1 && e[2] >= 0) {
        const i = e[2], o = open.get(i);
        out.shown.push({ t: t, cell: i, where: where(i), level: levelNow.get(i) || 'o', waited: o ? t - o.since : 0, passes: o ? o.passes : 0 });
        stack.push({ i: i, prev: values[i], hint: true });
        values[i] = sol[i]; hinted.add(i);
        look(t);
      } else out.asked++;
    } else if (kind === 'e') {
      out.erases++;
      if (Array.isArray(e[2])) stack.push({ group: true });
      else { stack.push({ i: e[2], prev: values[e[2]] }); values[e[2]] = 0; look(t); }
    } else if (kind === 'n') {
      stack.push({ group: true });
    } else if (kind === 'u') {
      out.undos++;
      /* The app pops its own list until one entry applies; do the same, then trust what a newer log says it put back. */
      while (stack.length) {
        const r = stack.pop();
        if (r.group) break;
        if (r.hint) hinted.delete(r.i); else if (hinted.has(r.i)) continue;
        values[r.i] = r.prev;
        break;
      }
      if (e.length > 2 && e[2] >= 0) values[e[2]] = e[3] || 0;
      look(t);
    } else if (kind === 'c') out.checks++;
  });
  settle(false);

  open.forEach(function (o, i) { out.left.push({ cell: i, where: where(i), level: levelNow.get(i), waited: tLast - o.since, passes: o.passes }); });
  out.end = tLast;
  out.solvedOnReplay = values.every(function (v, i) { return v === sol[i]; });
  if (out.done && !out.solvedOnReplay) out.trust.push('the game is marked solved but the replay does not end on the solution');
  out.openAtStart = atStart;

  /* The opening: as many of your first digits as there were digits open on the empty board. */
  const k = atStart.size, good = out.moves.filter(function (m) { return m.right; });
  out.opening = { open: k, firstMoves: good.slice(0, k), ends: good.length ? good[Math.min(k, good.length) - 1].t : 0 };
  out.opening.taken = out.opening.firstMoves.filter(function (m) { return m.wasOpenAtStart; }).length;
  const early = new Set(out.opening.firstMoves.map(function (m) { return m.cell; }));
  out.opening.leftForLater = [];
  atStart.forEach(function (lv, i) { if (!early.has(i)) out.opening.leftForLater.push({ cell: i, where: where(i), level: lv }); });
  out.after = good.slice(k);
  return out;
}

/* Per kind of step, over a list of digits written: how often, how long open, how many digits written first. */
function byStep(E, moves) {
  const t = {};
  E.LADDER.concat(['o']).forEach(function (lv) { t[lv] = { n: 0, waits: [], passes: [] }; });
  moves.forEach(function (m) { const s = t[m.level]; if (!s) return; s.n++; if (m.level !== 'o' && m.level !== 'c') { s.waits.push(m.waited); s.passes.push(m.passes); } });
  return t;
}

function report(E, data, onlyGame) {
  const lines = [], say = function (s) { lines.push(s === undefined ? '' : s); };
  const games = (data.games || []).filter(function (g) { return g && Array.isArray(g.log) && g.cages && g.solution; });
  say('Sleepier play file' + (data.name ? ' from ' + data.name : '') + ': ' + games.length + ' game' + (games.length === 1 ? '' : 's') + (data.exported ? ', exported ' + String(data.exported).slice(0, 10) : ''));
  const all = [];
  games.forEach(function (rec, idx) {
    if (onlyGame && onlyGame !== idx + 1) return;
    const g = replay(E, rec);
    all.push(g);
    say();
    say('Game ' + (idx + 1) + ': ' + g.n + 'x' + g.n + ' ' + g.diff + (Array.isArray(g.rating) ? ', rated ' + g.rating[0] + ' (' + g.rating[1] + ')' : '') + ', ' + (g.done ? 'solved' : 'not finished') + ' in ' + clock(g.end) + (g.at ? ', ' + String(g.at).slice(0, 10) : ''));
    g.trust.forEach(function (w) { say('  ! ' + w); });
    const good = g.moves.filter(function (m) { return m.right; });
    say('  ' + good.length + ' digits written right, ' + g.slips.length + ' slips, ' + g.shown.length + ' shown by a hint, ' + g.asked + ' hints explained, ' + g.checks + ' checks, ' + g.undos + ' undos');

    const o = g.opening;
    say('  Opening: ' + o.open + ' digits were one step away on the empty board. Of your first ' + o.firstMoves.length + ' digits, ' + o.taken + ' were among them (by ' + clock(o.ends) + ').');
    if (o.leftForLater.length) {
      const kinds = {};
      o.leftForLater.forEach(function (x) { kinds[x.level] = (kinds[x.level] || 0) + 1; });
      say('    Left for later: ' + Object.keys(kinds).map(function (lv) { return kinds[lv] + ' x ' + NAMES[lv]; }).join(', ') + '.');
    }

    const t = byStep(E, g.after);
    const rows = E.LADDER.concat(['o']).filter(function (lv) { return t[lv].n; });
    if (rows.length) {
      say('  After the opening, the step behind each digit you wrote:');
      rows.forEach(function (lv) {
        const s = t[lv];
        say('    ' + NAMES[lv].padEnd(32) + String(s.n).padStart(3) + (lv === 'o' ? '   (worked out some other way, or a guess)' : lv === 'c' ? '   (several steps in a row)' : '   open for ' + clock(median(s.waits)).padStart(5) + ' typically, ' + median(s.passes) + ' other digits written first'));
      });
    }
    const counts = function (m) { return m.level !== 'o' && m.level !== 'c' && m.level !== 'g'; };
    const waiting = g.after.filter(function (m) { return counts(m) && m.passes >= 3; })
      .concat(g.left.filter(counts).map(function (m) { return Object.assign({ never: true }, m); }))
      .concat(g.shown.filter(function (m) { return counts(m) && m.passes >= 1; }).map(function (m) { return Object.assign({ hinted: true }, m); }))
      .sort(function (a, b) { return b.passes - a.passes || b.waited - a.waited; }).slice(0, 6);
    if (waiting.length) {
      say('  What you were not clicking (open longest while you wrote elsewhere):');
      waiting.forEach(function (m) {
        say('    ' + m.where.padEnd(6) + NAMES[m.level].padEnd(32) + 'open ' + clock(m.waited).padStart(5) + ', ' + String(m.passes).padStart(2) + ' digits written first' + (m.never ? ', never taken' : m.hinted ? ', ended with a hint' : ''));
      });
    }
    if (g.hasTaps) {
      const kinds = {};
      g.tappedAndLeft.forEach(function (x) { kinds[x.level] = (kinds[x.level] || 0) + 1; });
      say('  Taps: ' + g.taps + ' cell taps. Tapped and left without writing, though a step was open there: ' +
        (g.tappedAndLeft.length ? Object.keys(kinds).map(function (lv) { return kinds[lv] + ' x ' + NAMES[lv]; }).join(', ') : 'none') + '.');
    } else say('  Taps: this game was recorded before cell taps were logged.');
    const stuck = g.pauses.filter(function (p) { return p.for >= 300; }).sort(function (a, b) { return b.for - a.for; }).slice(0, 3);
    if (stuck.length) say('  Longest pauses: ' + stuck.map(function (p) { return clock(p.for) + ' at ' + clock(p.at) + ' (easiest step then: ' + NAMES[p.level] + ', ' + p.open + ' digits open)'; }).join('; ') + '.');
  });

  if (all.length > 1) {
    const after = [], left = [];
    all.forEach(function (g) { g.after.forEach(function (m) { after.push(m); }); g.left.forEach(function (m) { left.push(m); }); });
    const t = byStep(E, after);
    say();
    say('All ' + all.length + ' games together, after each opening:');
    E.LADDER.concat(['o']).forEach(function (lv) {
      const s = t[lv], never = left.filter(function (m) { return m.level === lv; }).length;
      if (!s.n && !never) return;
      say('  ' + NAMES[lv].padEnd(32) + String(s.n).padStart(4) + ' written' + (lv === 'o' || lv === 'c' ? '' : ', open ' + clock(median(s.waits)).padStart(5) + ' typically, ' + String(median(s.passes)).padStart(2) + ' other digits first') + (never ? ', ' + never + ' never taken' : ''));
    });
  }
  return { text: lines.join('\n'), games: all };
}

/* The sent games come back as { device: { game id: record } }. A list the database stored
   with a gap comes back as an object keyed by position, so those are turned back into lists. */
function listed(x) {
  if (Array.isArray(x)) return x.map(listed);
  if (x && typeof x === 'object') {
    const keys = Object.keys(x);
    if (keys.length && keys.every(function (k) { return /^\d+$/.test(k); })) {
      const out = [];
      keys.forEach(function (k) { out[+k] = listed(x[k]); });
      for (let i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = 0;
      return out;
    }
  }
  return x;
}
function fromCloud(tree) {
  const games = [];
  Object.keys(tree || {}).forEach(function (device) {
    Object.keys(tree[device] || {}).forEach(function (id) {
      const rec = Object.assign({}, tree[device][id], { device: device });
      rec.cages = listed(rec.cages); rec.log = listed(rec.log); rec.rating = listed(rec.rating);
      games.push(rec);
    });
  });
  games.sort(function (a, b) { return String(a.at || '').localeCompare(String(b.at || '')); });
  const names = Array.from(new Set(games.map(function (g) { return g.name; }).filter(Boolean)));
  return { app: 'sleepier', format: 3, name: names.join(', '), exported: new Date().toISOString(), games: games };
}
const CLOUD = { project: 'banagrams-66c81', path: '/sleepier/plays' };

module.exports = { loadEngine: loadEngine, replay: replay, report: report, fromCloud: fromCloud, NAMES: NAMES };

if (require.main === module) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--game'), onlyGame = at >= 0 ? +args[at + 1] : 0;
  const sv = args.indexOf('--save'), saveTo = sv >= 0 ? args[sv + 1] : '';
  let file = args.find(function (a, i) { return a.indexOf('--') !== 0 && !(at >= 0 && i === at + 1) && !(sv >= 0 && i === sv + 1); });
  let data;
  if (args.indexOf('--cloud') >= 0) {
    let raw;
    try { raw = require('child_process').execFileSync('firebase', ['database:get', CLOUD.path, '--project', CLOUD.project], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { console.error('Could not fetch the sent games. Is the firebase command installed and signed in?\n' + String(e.stderr || e.message).trim()); process.exit(1); }
    let tree = null;
    try { tree = JSON.parse(raw); } catch (e) { console.error('The database answered with something that is not JSON:\n' + raw.slice(0, 300)); process.exit(1); }
    if (!tree) { console.error('No games have been sent yet. In the app: Your play, Send my play record.'); process.exit(1); }
    data = fromCloud(tree);
    if (saveTo) { fs.writeFileSync(saveTo, JSON.stringify(data)); console.error('saved ' + data.games.length + ' games to ' + saveTo); }
  } else {
    if (!file) {
      /* No file named: the newest export in Downloads, which is where AirDrop and a browser put it. */
      const dir = path.join(require('os').homedir(), 'Downloads');
      let found = [];
      try { found = fs.readdirSync(dir).filter(function (f) { return /^sleepier-play.*\.json$/.test(f); }).map(function (f) { return path.join(dir, f); }); } catch (e) { /* no such folder */ }
      found.sort(function (a, b) { return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs; });
      file = found[0];
      if (!file) { console.error('Usage: node tools/read_play.js path/to/sleepier-play.json [--game N]\n       node tools/read_play.js --cloud\nNo sleepier-play-*.json was found in ' + dir + '.'); process.exit(1); }
      console.error('reading ' + file);
    }
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('Could not read ' + file + ': ' + e.message); process.exit(1); }
    if (!data || !Array.isArray(data.games)) { console.error('That file has no list of games. Export one from Your play, Share my play data.'); process.exit(1); }
  }
  const E = loadEngine(path.join(__dirname, '..', 'index.html'));
  console.log(report(E, data, onlyGame).text);
}
