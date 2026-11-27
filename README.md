# AIO Practice

Practice questions for *The AI Olympiad Book*, Chapters 1–5, served as a static site from `docs/`.

- `content/chN.txt`: question sources (see the format notes at the top of `tools/build.py`)
- `content/outline.json`: chapters, sections and subsections
- `tools/build.py`: validates the sources and writes `docs/data/questions.js`
- `tools/verify.py`: runs the Python snippets in question stems and prints their output next to the keyed answer

```bash
python3 tools/build.py -v
```

To publish, enable GitHub Pages for this repository with the `docs/` folder as the source.
