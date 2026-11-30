# Sleepier

An arithmetic cage puzzle for phone and iPad. Fill every row and column with the digits
1 to N, no repeats, so that each outlined cage reaches its target with its sign.

Play it at <https://elanroth.github.io/sleepier/>. On an iPhone or iPad, open that page in
Safari and choose Share, then Add to Home Screen: it then runs full screen and offline.

## What is here

| File | What it is |
| --- | --- |
| `index.html` | The whole app: styles, puzzle engine and interface in one file. |
| `sw.js` | Service worker. Uses the network when it answers promptly, otherwise the saved copy. |
| `manifest.webmanifest`, `icons/` | Home-screen install details and icons. |
| `tools/make_icons.py` | Redraws the PNG icons. No dependencies. |
| `tools/make_artifact.py` | Builds `artifact.html`, a copy without the offline and install parts, for previewing a change as a Claude artifact before it is pushed. |
| `test/engine.test.js` | Generates puzzles at every size and difficulty and rechecks each one with a second, independent solver. |
| `tools/read_play.js` | Reads a play file exported from the app and shows which steps were open on the board while you played. |
| `test/read_play.test.js` | Checks that reader against a game recorded through the app and against games played by the ladder. |

## Puzzles

The engine builds a random Latin square, cuts it into cages, writes a clue for each cage,
and keeps the result only when a solver proves the solution is the only one. Sizes run
from 3x3 to 9x9. Difficulty changes the cage sizes, the mix of signs, the number of
single-cell givens, and which of several valid candidates is kept: the lowest-rated for
the two easy levels, the middle one for medium, the highest-rated for hard.

The rating (`rate` in the engine) is measured on the same ladder of solving steps that the
hints and the Your play sheet use (`steps`). It solves the puzzle one digit at a time, each
digit by the easiest step that has anything to place, and reports the hardest step needed:

| Level | The hardest step the puzzle needs |
| --- | --- |
| `g` | A one-cell cage holds its target. |
| `e` | The last empty cell of a row or column. |
| `s` | The only digit a cell can take. |
| `l` | The only cell a digit can go in along a row or column. |
| `m` | A line total. |
| `p` | A locked set of two or three cells. |
| `r` | A digit that every filling of a cage puts in one line. |
| `c` | A chain of the steps above. |
| `o` | No step places a digit: a candidate has to be proved wrong by contradiction. |

A puzzle that even proofs do not finish within the rating's effort cap is marked `search`;
Hard avoids those when it can.

The score adds up the work. A digit costs its step's weight divided by how many cells that
step could fill at that moment, each proof costs a fixed amount plus its length, and the
cages add the arithmetic their clues ask for. The weights are estimates: nothing here has
been fitted to anyone's solving times yet. Each game in the play record carries its level,
score and number of proofs, in the same letters as the steps logged for each move, so the
record can be used to do that.

## Running it

```bash
python3 -m http.server 8765
```

```bash
node test/engine.test.js
```

```bash
node test/read_play.test.js
```

## Reading a play file

The app records every tap of each game, with the puzzle itself, on the device. In Your
play, Share my play data hands over one JSON file. To read it:

```bash
node tools/read_play.js path/to/sleepier-play-2026-11-30.json
```

With no file named it reads the newest `sleepier-play-*.json` in `~/Downloads`, which is
where AirDrop puts one.

In Your play there is also Send my play record, off unless switched on. With it on, each
recorded game is sent to a Firebase database when the device is online, and waits on the
device when it is not. That database takes writes and gives nothing back, so the games
can only be read by someone signed in to the project:

```bash
node tools/read_play.js --cloud
```

For each game it rebuilds the board tap by tap and asks the ladder what was one step away
at every point. It reports the opening (what was there for the taking and what you left
for later, which is not counted against you), then per kind of step how long it typically
sat open and how many other digits you wrote first, the digits that waited longest, and
the cells you tapped and left. Games recorded before taps were logged still work, without
the tap lines.

Pushing to `main` publishes the site through GitHub Pages. The page shares its origin
with the rest of elanroth.github.io, so `sw.js` only touches caches named `sleepier-*`,
and the main site's service worker leaves `/sleepier/` alone.

The app was first published as Sleeper at `/sleeper/`. On first load it moves anything
saved under that name across and retires the old address's service worker and cache.
