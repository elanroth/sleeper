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

## Puzzles

The engine builds a random Latin square, cuts it into cages, writes a clue for each cage,
and keeps the result only when a solver proves the solution is the only one. Sizes run
from 3x3 to 9x9. Difficulty changes the cage sizes, the mix of signs, the number of
single-cell givens, and which of several valid candidates is kept: the lowest-rated for
the two easy levels, the middle one for medium, the highest-rated for hard.

The rating (`rate` in the engine) solves the puzzle the way a careful person would, one
digit at a time, always by the simplest kind of step that works:

| Level | The hardest step the puzzle needs |
| --- | --- |
| 0 | A cell whose cage and crossing lines leave one digit. |
| 1 | A digit with one possible cell left in its row or column. |
| 2 | Pencil-mark logic: a digit a cage must place in one line, or two cells sharing a pair. |
| 3 | A proof by contradiction: assume a candidate and follow it to a dead end. |
| 4 | The steps above do not finish it within the effort the rating allows; what is left is search. Hard avoids these when it can. |

The score adds up the steps. A placement costs less the more placements were open at that
moment, each round of pencil-mark logic and each proof costs a fixed amount, a proof also
costs its length, and the cages add the arithmetic their clues ask for. The weights are
estimates: nothing here has been fitted to anyone's solving times yet. Each game in the
play record carries its level and score, so the record can be used to do that.

## Running it

```bash
python3 -m http.server 8765
```

```bash
node test/engine.test.js
```

Pushing to `main` publishes the site through GitHub Pages. The page shares its origin
with the rest of elanroth.github.io, so `sw.js` only touches caches named `sleepier-*`,
and the main site's service worker leaves `/sleepier/` alone.

The app was first published as Sleeper at `/sleeper/`. On first load it moves anything
saved under that name across and retires the old address's service worker and cache.
