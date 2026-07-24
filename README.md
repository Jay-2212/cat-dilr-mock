# CAT DILR Mock

A fully static, dark-mode practice interface for 16 CAT 2017 DILR sets (64 questions). It runs entirely in the browser and is designed for GitHub Pages.

## Features

- Selectable Set 1–16 dashboard
- CAT-style question palette and navigation
- MCQ and TITA answer inputs
- Per-set elapsed timer and submit confirmation
- Score screen and answer review
- Browser-based progress tracking: attempts, best time, last score and streak
- Progress export/import as JSON
- Responsive layout and keyboard controls

## Keyboard controls

- `Left Arrow` / `Right Arrow`: move between questions
- `1`–`4`: select an MCQ option
- Standard Tab navigation works across all controls

## Data

The source files are bundled unchanged in `data/`:

- `data/all-sets.json`: complete question bank
- `data/manifest.json`: set ordering, counts, source status and validation metadata
- `assets/`: source-page images referenced by the question bank

Stable ordering follows the array order in `all-sets.json`, and progress is keyed by each preserved `set_id`.

### Adding new sets

1. Add each set to the `sets` array in `data/all-sets.json` using the existing schema.
2. Give every set a unique, permanent `set_id`.
3. Add referenced images under `assets/` and keep their relative paths intact.
4. Update `data/manifest.json` totals and set metadata.
5. Run `npm test`. Validation fails when setup/context text, questions, answers, or referenced figures are missing.

No app code change is required for additional sets that follow the same schema.

The browser also marks an invalid set as unavailable and blocks starting it if required setup text is missing, so a bad data update cannot silently produce an unsolvable practice set.

## Local preview

Because the app loads JSON with `fetch`, serve the folder over HTTP rather than opening `index.html` directly:

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Privacy and limitations

Progress is stored in `localStorage`, so it is specific to the current browser and device unless exported. The public source provides answer keys for these sets, but most questions do not include full written derivations; review mode clearly shows the keyed answer and available explanation.
