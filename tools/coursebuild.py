"""The course: two tracks (Theory, Implementation) of units, each a short sequence of lessons.

Sources: content/course/*.txt, one unit per file. Output: docs/data/course/<UNIT>.js (lesson pages,
loaded on demand) and a table of contents that build.py puts in questions.js. Lessons use the
reading-page format (see tools/readbuild.py), plus these boxes:

    :::idea [title]          the intuition (always shown first)
    :::math [title]          the math you need
    :::deeper [title]        optional derivation, collapsed
    :::try [title]           an exercise to do in the cells below it
    :::solution              a collapsed solution (put it before the check cell, so
                             tools/check_course.py runs it before the checks)
    :::colab file.ipynb T    a PyTorch notebook for Colab (source content/colab/file.py)

Numbered boxes (definition, example, ...) may omit the number, and ### headings become the
lesson's sub-sections. §10.2 links to the book's reading page; [text](#/problems/gd-lsq) links
inside the site.

    @unit T3 Gradient descent and its friends
    @track theory                theory | impl
    @book 7.4 9.3 9.4            sections of the printed edition this unit covers
    @blurb                       Markdown: one or two sentences
    @practice                    one item per line: sec:9.3, code:9-gd, prob:gd-lsq, ex:9-e2, read:9.3
    @lesson T3.1 Why the step size matters
    ...lesson body...

Colab notebooks: content/colab/name.py in "percent" format (# %% starts a code cell,
# %% [markdown] a text cell whose lines start with "# "), written to docs/colab/name.ipynb.
"""
import hashlib
import json
import re

import readbuild

TRACKS = [("theory", "Theory", "How and why AI works: intuition first, then the math you need; derivations are optional."),
          ("impl", "Implementation", "From your first line of Python to training networks: code in the browser, PyTorch in Colab.")]
DIR = re.compile(r"^@(unit|track|book|blurb|practice|lesson)\b(.*)$")


def parse_unit(path):
    errors = []
    u = {"id": None, "title": "", "track": "", "book": [], "blurb": [], "practice": [], "lessons": [], "file": path.name}
    cur, field = None, None
    fence = False
    for n, raw in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        if raw.strip().startswith("```"):
            fence = not fence
        d = None if fence else DIR.match(raw)
        if d:
            kind, rest = d.group(1), d.group(2).strip()
            if kind == "unit":
                m = re.fullmatch(r"([TI]\d+)\s+(.+)", rest)
                if not m:
                    errors.append(f"{path.name}:{n}: @unit needs 'T3 Title' or 'I3 Title'")
                    continue
                u["id"], u["title"] = m.group(1), m.group(2)
            elif kind == "track":
                u["track"] = rest
            elif kind == "book":
                u["book"] = rest.split()
            elif kind == "lesson":
                m = re.fullmatch(r"([TI]\d+\.\d+)\s+(.+)", rest)
                if not m:
                    errors.append(f"{path.name}:{n}: @lesson needs 'T3.1 Title'")
                    continue
                cur = {"id": m.group(1), "title": m.group(2), "lines": []}
                u["lessons"].append(cur)
            field = kind if kind in ("blurb", "practice") else None
            if kind in ("blurb", "practice"):
                cur = None
            continue
        if cur is not None:
            cur["lines"].append(raw.rstrip())
        elif field == "blurb":
            u["blurb"].append(raw)
        elif field == "practice":
            u["practice"] += raw.split()
        elif raw.strip():
            errors.append(f"{path.name}:{n}: text outside a field")
    return u, errors


def notebook(src):
    """Percent-format .py source -> nbformat 4 notebook dict."""
    cells, cur = [], None
    for line in src.split("\n"):
        m = re.match(r"^# %%(?:\s*\[(markdown)\])?\s*$", line)
        if m:
            cur = {"cell_type": "markdown" if m.group(1) else "code", "lines": []}
            cells.append(cur)
            continue
        if cur is None:
            if line.strip():
                cur = {"cell_type": "code", "lines": []}
                cells.append(cur)
            else:
                continue
        if cur["cell_type"] == "markdown":
            line = re.sub(r"^# ?", "", line)
        cur["lines"].append(line)
    out = []
    for c in cells:
        lines = c["lines"]
        while lines and not lines[-1].strip():
            lines.pop()
        while lines and not lines[0].strip():
            lines.pop(0)
        if not lines:
            continue
        text = [l + "\n" for l in lines[:-1]] + [lines[-1]]
        cell = {"cell_type": c["cell_type"], "metadata": {}, "source": text}
        if c["cell_type"] == "code":
            cell.update(execution_count=None, outputs=[])
        out.append(cell)
    return {"cells": out, "metadata": {"accelerator": "GPU", "colab": {"provenance": []},
                                       "kernelspec": {"display_name": "Python 3", "name": "python3"},
                                       "language_info": {"name": "python"}},
            "nbformat": 4, "nbformat_minor": 0}


def build_notebooks(content, out_dir):
    errors, names = [], set()
    src_dir = content / "colab"
    if not src_dir.exists():
        return names, errors
    out_dir.mkdir(parents=True, exist_ok=True)
    for path in sorted(src_dir.glob("*.py")):
        src = path.read_text(encoding="utf-8")
        nb = notebook(src)
        for c in nb["cells"]:
            if c["cell_type"] == "code":
                code = "".join(c["source"])
                code = re.sub(r"^(\s*)[!%].*$", r"\1pass", code, flags=re.M)
                try:
                    compile(code, path.name, "exec")
                except SyntaxError as e:
                    errors.append(f"colab/{path.name}: {e}")
        name = path.stem + ".ipynb"
        (out_dir / name).write_text(json.dumps(nb, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        names.add(name)
    return names, errors


def build(content, out_dir, colab_dir, highlight_py, diagrams, lookup):
    """lookup: {"sec": {id: title}, "code": {...}, "prob": {...}, "ex": {...}} for @practice items."""
    errors = []
    nbs, nerr = build_notebooks(content, colab_dir)
    errors += nerr
    units = []
    for path in sorted((content / "course").glob("*.txt")):
        u, errs = parse_unit(path)
        errors += [f"course/{e}" for e in errs]
        if u["id"]:
            units.append(u)
    seen, lessons_seen = set(), set()
    chapters = {}
    for u in units:
        w = f"course/{u['file']}"
        if u["id"] in seen:
            errors.append(f"{w}: duplicate unit {u['id']}")
        seen.add(u["id"])
        if u["track"] not in dict((t[0], 1) for t in TRACKS):
            errors.append(f"{w}: @track must be theory or impl")
        if (u["id"][0] == "T") != (u["track"] == "theory"):
            errors.append(f"{w}: theory units are T1, T2, ...; implementation units I1, I2, ...")
        for b in u["book"]:
            if b not in lookup["sec"] and b not in lookup["chap"]:
                errors.append(f"{w}: @book {b} is not a section or chapter")
        secs = []
        for les in u["lessons"]:
            if not les["id"].startswith(u["id"] + "."):
                errors.append(f"{w}: lesson {les['id']} is not in unit {u['id']}")
            if les["id"] in lessons_seen:
                errors.append(f"{w}: duplicate lesson {les['id']}")
            lessons_seen.add(les["id"])
            ctx = readbuild.Ctx(u["id"], les["id"])
            ctx.course = True
            try:
                body = readbuild.render_body(les["lines"], ctx, highlight_py, diagrams)
            except Exception as e:  # diagram code errors
                errors.append(f"{w}: {les['id']}: {type(e).__name__}: {e}")
                continue
            errors += [f"{w}: {e}" for e in ctx.errors]
            for nb in ctx.colab:
                if nb not in nbs:
                    errors.append(f"{w}: {les['id']}: no content/colab/{nb[:-6]}.py for {nb}")
            secs.append({"id": les["id"], "title": les["title"], "html": body, "cells": ctx.cells, "qz": ctx.qz,
                         "subs": ctx.subs, "words": readbuild.words("\n".join(les["lines"]))})
        if not secs:
            errors.append(f"{w}: no lessons")
        chapters[u["id"]] = {"intro": "", "secs": secs}
        prac = []
        for item in u["practice"]:
            kind, _, ident = item.partition(":")
            table = {"sec": "sec", "code": "code", "prob": "prob", "ex": "ex", "read": "read"}.get(kind)
            src = lookup.get("sec" if kind == "read" else kind, {})
            if not table or ident not in src or (kind == "read" and ident not in readbuild.READ_SECS):
                errors.append(f"{w}: unknown practice item {item}")
                continue
            prac.append({"k": kind, "id": ident, "t": src[ident]})
        u["prac"] = prac
    readbuild.render_figures(chapters, out_dir, errors)
    out_dir.mkdir(parents=True, exist_ok=True)
    toc_units = []
    fix = lambda s: readbuild.resolve(s, readbuild.ANCHORS, lookup["chap"], readbuild.READ_SECS)  # noqa: E731
    for u in units:
        data = chapters.get(u["id"])
        if not data:
            continue
        for s in data["secs"]:
            s["html"] = fix(s["html"])
            for q in s["qz"]:
                q["q"], q["exp"] = fix(q["q"]), fix(q["exp"])
        lessons = [{"id": s["id"], "title": s["title"], "subs": s["subs"],
                    "mins": max(2, round(s["words"] / 140 + 0.5 * len(s["cells"]) + s["html"].count('class="wdg"') + 0.3 * s["html"].count('class="dmath"'))),
                    "cells": sum(c["t"] == "py" and not c["norun"] for c in s["cells"])} for s in data["secs"]]
        for s in data["secs"]:
            del s["words"]
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        v = hashlib.md5(payload.encode()).hexdigest()[:8]
        (out_dir / f"{u['id']}.js").write_text(f'(window.AIO_READ = window.AIO_READ || {{}})["{u["id"]}"] = {payload};\n', encoding="utf-8")
        blurb = "\n".join(u["blurb"]).strip()
        ctx = readbuild.Ctx(u["id"], u["id"])
        ctx.course = True
        toc_units.append({"id": u["id"], "title": u["title"], "track": u["track"], "v": v,
                          "blurb": fix(readbuild.md(blurb, ctx, highlight_py, diagrams)) if blurb else "",
                          "book": [[b, lookup["sec"].get(b) or lookup["chap"].get(b, "")] for b in u["book"]],
                          "prac": u["prac"], "lessons": lessons})
    key = lambda u: int(u["id"][1:])  # noqa: E731
    tracks = [{"id": t, "title": title, "about": about, "units": sorted([u for u in toc_units if u["track"] == t], key=key)}
              for t, title, about in TRACKS]
    return {"tracks": tracks}, errors
