# AIO Practice

A practice site for *The AI Olympiad Book*, Chapters 1–5: 561 original questions (5-choice multiple choice, 3-digit fill-in, select-all) with hints and full worked solutions. It is a static site served from `docs/`.

Features: topic picker down to subsections, practice with answers after each question or at the end, weighted review up to chapter X, a mistake list, a timed Round 1 contest simulation (20 problems, 60 minutes, 7.5 / 1.5 / 0 scoring), a progress dashboard, and export/import of progress. Light and dark themes.

## Layout

- `content/outline.json`: chapters, sections and subsections
- `content/ch*.txt`: question sources (the format is described at the top of `tools/build.py`)
- `tools/build.py`: validates the sources and writes `docs/data/questions.js`
- `tools/verify.py`: runs the Python snippets in question stems and prints their output next to the keyed answer
- `docs/`: the site (`index.html`, `assets/app.css`, `assets/app.js`)

## Adding questions

Append blocks to a `content/ch*.txt` file, keeping IDs unique and never reusing an old ID (progress is stored per ID), then rebuild:

```bash
python3 tools/build.py -v
python3 tools/verify.py content/ch5a.txt
```

To preview locally, run `python3 -m http.server -d docs` and open http://localhost:8000.

## Publishing

Enable GitHub Pages for this repository with **Deploy from a branch**, the branch that holds this code, and the `/docs` folder.
