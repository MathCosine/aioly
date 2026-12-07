# AIO Practice

A practice site for *The AI Olympiad Book*, Chapters 1–25 (the whole book: the Round 1 syllabus and the Round 2 chapters): 1784 original questions (5-choice multiple choice, 3-digit fill-in, select-all) with hints and full worked solutions; a Learn mode with a reference sheet and step-by-step worked examples for each chapter; and 97 coding exercises that run Python (NumPy, pandas, scikit-learn) in the browser with Pyodide and check the code against tests. It is a static site served from `docs/`.

The book's own text is in Learn as reading pages, section by section (Chapters 1–14 so far): definitions, theorems, proofs and examples (with the solution hidden until you ask), Python cells that run in the browser like a Colab notebook (NumPy, pandas, matplotlib figures, seaborn), live Markdown/LaTeX cells, interactive figures (drag vectors, step through elimination, fit a least-squares line, explore NumPy indexing and broadcasting, eigenvectors and the SVD, gradients and contour maps, Bayes' rule, the CLT, Hoeffding's bound, gradient descent with momentum and Adam, polynomial over- and underfitting, ridge and lasso paths, logistic and kNN decision regions, ROC curves, a soft-margin SVM solved by SMO, Gram-matrix kernel checks, tree splits, random forests, gradient boosting, k-means step by step and PCA), quick checks, Check Your Understanding and the Problems with hints and solutions. Figures drawn by plotting cells are pre-rendered at build time (`docs/data/read/img/`) so they show before a cell is run.

Features: Learn mode (reference sheets, worked examples that ask you to try each step before showing it, diagrams), topic picker down to subsections, practice with answers after each question or at the end, weighted review up to chapter X, a mistake list, timed Round 1 and Round 2 contest simulations in the 2027 format (20 problems, 60 minutes, 7.5 / 1.5 / 0 scoring, an on-screen calculator, about 40% code-reading problems as in the 2027 sample; Round 2 draws about 8 problems from Chapters 19–25), a timed Part 2 coding round (5 tasks, 75 minutes, a sample test while coding and hidden tests at the end), a Problems tab arranged by the 2027 format (Part 2-style tasks: a model class trained by gradient descent, pandas cleaning with typed answers and an output table, and networks with weights set by hand; rule-checked coding drills such as "no loops, no `@`"; open-ended model training scored on a hidden test set; and longer 2026-style multi-part and research-paper problems), with a scratch cell for exploring, a progress dashboard, export/import of progress, and optional accounts (email and password) that sync progress across devices. Light and dark themes.

## Layout

- `content/outline.json`: chapters, sections and subsections
- `content/ch*.txt`: question sources (the format is described at the top of `tools/build.py`)
- `content/learn/ch*.txt`: Learn pages: `@ref` reference notes and `@ex` worked examples (format in `parse_learn` in `tools/build.py`)
- `tools/build.py`: validates the sources and writes `docs/data/questions.js` and `docs/data/learn.js`
- `tools/diagrams.py`: small SVG plotting helpers used by ```` ```diagram ```` blocks in Learn pages
- `content/read/ch*.txt`: the reading pages (`@intro`, `@sec`, `:::` boxes, runnable cells, ```` ```widget ```` figures; format at the top of `tools/readbuild.py`), built into `docs/data/read/ch*.js`, which load when a chapter is opened
- `docs/assets/widgets.js`: the interactive figures used by reading pages
- `tools/check_read.py`: runs every reading-page cell with local Python and compares it with the book's output
- `content/code/ch*.txt`: coding exercises (`@code`, `@task`, `@starter`, `@tests`, `@hint`, `@solution`; format in `parse_code` in `tools/build.py`), built into `docs/data/code.js`
- `docs/assets/harness.py`, `docs/assets/py-worker.js`: the test harness and the Pyodide web worker that run exercises in the browser
- `tools/check_code.py`: runs every reference solution (must pass its tests) and starter (must fail) with local Python
- `content/problems/*.txt`: the Problems tab (format at the top of `tools/probbuild.py`), built into `docs/data/problems.js`
- `tools/check_problems.py`: checks every problem: each `@verify` block must print the keyed answer, each reference solution must pass its tests and rules, and each starter must fail
- `tools/verify.py`: runs the Python snippets in question stems and prints their output next to the keyed answer
- `docs/`: the site (`index.html`, `assets/app.css`, `assets/app.js`)

## Adding questions

Append blocks to a `content/ch*.txt` file, keeping IDs unique and never reusing an old ID (progress is stored per ID), then rebuild:

```bash
python3 tools/build.py -v
python3 tools/verify.py content/ch5a.txt
python3 tools/check_code.py
python3 tools/check_problems.py
```

To preview locally, run `python3 -m http.server -d docs` and open http://localhost:8000.

## Accounts and sync

Signing in is optional; without an account everything stays in the browser's local storage. Accounts use Supabase Auth (email and password) in the Supabase project `lms.sfma`, which the site shares with the academy LMS. The site only uses the table `public.aio_sync`: one row per user and kind (`progress`, `learn`, `code`, plus `meta`, which records the time of the last reset), with row-level security so each account reads and writes only its own rows. The browser merges its copy with the account's copy (newest record per question, newest code per exercise) and writes back with a revision check, so two devices never overwrite each other. The project URL and publishable key are at the top of the sync section in `docs/assets/app.js`; the client library is vendored in `docs/assets/vendor/` and loads only once someone signs in.

In the Supabase dashboard (Authentication, URL Configuration), add the site's address to Redirect URLs so confirmation and password-reset links come back to this site instead of the LMS.

## Publishing

Enable GitHub Pages for this repository with **Deploy from a branch**, the branch that holds this code, and the `/docs` folder.
