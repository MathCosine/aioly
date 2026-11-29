# AIO Practice

A practice site for *The AI Olympiad Book*, Chapters 1–25 (the whole book: the Round 1 syllabus and the Round 2 chapters): 1784 original questions (5-choice multiple choice, 3-digit fill-in, select-all) with hints and full worked solutions; a Learn mode with a reference sheet and step-by-step worked examples for each chapter; and 97 coding exercises that run Python (NumPy, pandas, scikit-learn) in the browser with Pyodide and check the code against tests. It is a static site served from `docs/`.

Features: Learn mode (reference sheets, worked examples that ask you to try each step before showing it, diagrams), topic picker down to subsections, practice with answers after each question or at the end, weighted review up to chapter X, a mistake list, timed Round 1 and Round 2 contest simulations (20 problems, 60 minutes, 7.5 / 1.5 / 0 scoring; Round 2 draws about 8 problems from Chapters 19–25), a timed Part 2 coding round (4 tasks, 75 minutes, a sample test while coding and hidden tests at the end), a progress dashboard, and export/import of progress. Light and dark themes.

## Layout

- `content/outline.json`: chapters, sections and subsections
- `content/ch*.txt`: question sources (the format is described at the top of `tools/build.py`)
- `content/learn/ch*.txt`: Learn pages: `@ref` reference notes and `@ex` worked examples (format in `parse_learn` in `tools/build.py`)
- `tools/build.py`: validates the sources and writes `docs/data/questions.js` and `docs/data/learn.js`
- `tools/diagrams.py`: small SVG plotting helpers used by ```` ```diagram ```` blocks in Learn pages
- `content/code/ch*.txt`: coding exercises (`@code`, `@task`, `@starter`, `@tests`, `@hint`, `@solution`; format in `parse_code` in `tools/build.py`), built into `docs/data/code.js`
- `docs/assets/harness.py`, `docs/assets/py-worker.js`: the test harness and the Pyodide web worker that run exercises in the browser
- `tools/check_code.py`: runs every reference solution (must pass its tests) and starter (must fail) with local Python
- `tools/verify.py`: runs the Python snippets in question stems and prints their output next to the keyed answer
- `docs/`: the site (`index.html`, `assets/app.css`, `assets/app.js`)

## Adding questions

Append blocks to a `content/ch*.txt` file, keeping IDs unique and never reusing an old ID (progress is stored per ID), then rebuild:

```bash
python3 tools/build.py -v
python3 tools/verify.py content/ch5a.txt
python3 tools/check_code.py
```

To preview locally, run `python3 -m http.server -d docs` and open http://localhost:8000.

## Publishing

Enable GitHub Pages for this repository with **Deploy from a branch**, the branch that holds this code, and the `/docs` folder.
