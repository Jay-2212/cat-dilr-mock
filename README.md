# CAT DILR Mock

A fully static, dark-mode practice interface for 16 CAT 2017 DILR sets (64 questions). It runs entirely in the browser and is designed for GitHub Pages.

## Features

- Selectable Set 1–16 dashboard
- CAT-style question palette and navigation
- MCQ and TITA answer inputs
- Per-set elapsed timer and submit confirmation
- Score screen and step-by-step answer review
- All 64 solutions independently checked against 2IIM and T.I.M.E.
- Numeric TITA grading that accepts equivalent forms such as `40`, `040.0`, or `40 flights`
- Browser-based progress tracking: attempts, best time, last score and streak
- Progress export/import as JSON
- Responsive layout and keyboard controls

## Keyboard controls

- `Left Arrow` / `Right Arrow`: move between questions
- `1`–`4`: select an MCQ option
- Standard Tab navigation works across all controls

## Data

The practice bank is stored as structured, source-attributed data:

- `data/all-sets.json`: prompts, structured tables, questions, answer keys, and source page references
- `data/solutions.json`: original step-by-step reasoning plus per-question source-agreement status
- `data/bank-config.json`: expected year/slot inventory
- `data/manifest.json`: generated counts, set ordering, and verification coverage
- `assets/`: rendered 2IIM reference-page images used when a diagram or layout is not represented well as text

Stable ordering follows the array order in `all-sets.json`, and progress is keyed by each preserved `set_id`.
The rendered page images and normalized JSON are derived practice artifacts, not canonical CAT/IIM source files.

### Adding new sets

1. Add each set to the `sets` array in `data/all-sets.json` using the existing schema.
2. Give every set a unique, permanent `set_id`.
3. Add referenced images under `assets/` and keep their relative paths intact.
4. Add an independently written solution and source-verification state in `data/solutions.json`.
5. Update the expected inventory in `data/bank-config.json`.
6. Run `npm run manifest:update`.
7. Run `npm test`.

No app code change is required for additional sets that follow the same schema.

Validation checks inventory totals, stable IDs, question sequence, MCQ/TITA answer shape, option-key agreement, solution completeness, source metadata, tables, figures, orphaned assets, and generated-manifest freshness. Browser smoke tests then open every set and question, submit correct MCQ and equivalent-format TITA answers, and verify all 64 solution panels.

## Local preview

Because the app loads JSON with `fetch`, serve the folder over HTTP rather than opening `index.html` directly:

```sh
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Verification policy

The question paper and keyed answers are checked against 2IIM's readable CAT 2017 papers. Each derivation is independently reconstructed and cross-checked against T.I.M.E.'s written solutions. The site does not reproduce either publisher's written solutions verbatim. If the sources disagree, the solution record must be marked `disputed` with a disagreement note rather than presenting a guessed answer as verified.

Progress is stored in `localStorage`, so it is specific to the current browser and device unless exported.
