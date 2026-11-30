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
single-cell givens, and which of several valid candidates is kept (the one the solver
had to guess least on for easy, most on for hard).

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
