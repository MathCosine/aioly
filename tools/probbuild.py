"""Olympiad-style problems: long multi-part problems, constrained-coding drills and open-ended tasks.

Sources are content/problems/*.txt; the build writes docs/data/problems.js (window.AIO_PROBS), which the
site loads when the Problems tab is opened. tools/check_problems.py runs every code part and every
@verify block with local Python.

    @problem emb-lowrank              unique id (never reuse: progress is stored per id)
    @title Similarity and low-rank approximation
    @kind task                        task | drill | open | chained | paper
    @chapters 3 6 19                  book chapters the problem draws on
    @minutes 40                       suggested time
    @packages numpy                   Pyodide packages for code parts
    @intro                            Markdown: the setting
    @setup                            one ```python block: shown as starter code, run before every code part
    @hidden                           one ```python block run before the setup and not shown (e.g. writes data files)

    @part a 5                         label and points
    @type mcq                         mcq | fill | num | text | code | free | open
    @q                                Markdown statement
    @choices                          mcq: five lines "A. ...", "B. ..."
    @answer C                         mcq: a letter; fill: an integer 0-999; num: any number; text: a short string
    @tol 0.0001                       num: absolute tolerance (default 1e-4, or 0 for a whole-number answer)
    @verify                           mcq/fill/num/text: one ```python block that prints the answer (checked, not shown)
    @forbid loops matmul              code: rules checked on the syntax tree (loops matmul transpose linalg imports
                                      compare, and calls:mean,std to ban names)
    @starter                          code/open: one ```python block
    @tests                            code/open: one ```python block per test, first line '# name'
    @ref                              code/open: one ```python block, the reference solution (must pass)
    @hint                             Markdown
    @solution                         Markdown (worked solution; for free parts, the model answer)

Code parts run with the setup and the reference code of every earlier code part first, so names the
statement defines (for example `W` from part b) exist even if an earlier part is unsolved.
"""
import json
import re

DIR = re.compile(r"^@(problem|title|kind|chapters|minutes|packages|intro|setup|hidden|part|type|q|choices|answer|tol|verify|forbid|starter|tests|ref|hint|solution)\b(.*)$")
FENCE = re.compile(r"^```(\w*)\s*$")
KINDS = ("task", "drill", "open", "chained", "paper")
TYPES = ("mcq", "fill", "num", "text", "code", "free", "open")
RULES = {"loops", "matmul", "transpose", "linalg", "imports", "compare"}
CODE_FIELDS = ("setup", "hidden", "starter", "ref", "verify")
MD_FIELDS = ("intro", "q", "hint", "solution")


def parse(path):
    errors, probs = [], []
    prob = part = None
    field, in_fence, block = None, False, None
    md_fence = False

    def target():
        return part if part is not None else prob

    for lineno, raw in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        line = raw.rstrip()
        where = f"{path.name}:{lineno}"
        if in_fence:
            if line.strip() == "```":
                in_fence = False
                src = "\n".join(block).strip("\n") + "\n"
                t = target()
                if field == "tests":
                    first = block[0].strip() if block else ""
                    name = first[1:].strip() if first.startswith("#") else f"test {len(t['tests']) + 1}"
                    t["tests"].append([name, src])
                else:
                    if t.get(field):
                        errors.append(f"{where}: second code block for @{field}")
                    t[field] = src
                block = None
            else:
                block.append(raw)
            continue
        if not md_fence:
            d = DIR.match(line)
        else:
            d = None
        if d:
            kind, rest = d.group(1), d.group(2).strip()
            if kind == "problem":
                if not re.fullmatch(r"[a-z0-9][a-z0-9-]+", rest):
                    errors.append(f"{where}: bad problem id {rest!r}")
                prob = {"id": rest, "title": "", "kind": "", "chapters": [], "minutes": 0, "packages": [],
                        "intro": [], "setup": None, "hidden": None, "parts": [], "_w": where}
                probs.append(prob)
                part, field = None, None
            elif prob is None:
                errors.append(f"{where}: @{kind} before @problem")
            elif kind == "part":
                m = re.fullmatch(r"([a-z0-9.]+)\s+(\d+)", rest)
                if not m:
                    errors.append(f"{where}: @part needs 'label points'")
                    m = re.fullmatch(r"(\S+)", rest or "?")
                part = {"label": m.group(1), "points": int(m.group(2)) if m.lastindex and m.lastindex > 1 else 0,
                        "type": "", "q": [], "choices": [], "answer": None, "tol": None, "verify": None, "forbid": [],
                        "starter": None, "tests": [], "ref": None, "hint": [], "solution": [], "_w": where}
                prob["parts"].append(part)
                field = None
            elif kind in ("title", "kind", "minutes", "chapters", "packages"):
                if part is not None:
                    errors.append(f"{where}: @{kind} belongs before the first @part")
                elif kind == "title":
                    prob["title"] = rest
                elif kind == "kind":
                    prob["kind"] = rest
                elif kind == "minutes":
                    prob["minutes"] = int(rest) if rest.isdigit() else 0
                elif kind == "chapters":
                    prob["chapters"] = [int(x) for x in rest.split() if x.isdigit()]
                else:
                    prob["packages"] = rest.split()
                field = None
            elif kind == "type":
                if part is None:
                    errors.append(f"{where}: @type outside a part")
                else:
                    part["type"] = rest
                field = None
            elif kind == "answer":
                if part is None:
                    errors.append(f"{where}: @answer outside a part")
                else:
                    part["answer"] = rest
                field = None
            elif kind == "tol":
                if part is None:
                    errors.append(f"{where}: @tol outside a part")
                else:
                    part["tol"] = rest
                field = None
            elif kind == "forbid":
                if part is None:
                    errors.append(f"{where}: @forbid outside a part")
                else:
                    part["forbid"] = rest.split()
                field = None
            else:
                field = kind
                if field in ("intro", "setup", "hidden") and part is not None:
                    errors.append(f"{where}: @{field} belongs before the first @part")
                if rest:
                    errors.append(f"{where}: text after @{kind} (put it on the next line)")
            continue
        if prob is None:
            if line.strip():
                errors.append(f"{where}: text before @problem")
            continue
        f = FENCE.match(line.strip())
        if f and field in CODE_FIELDS + ("tests",) and not md_fence:
            in_fence, block = True, []
            continue
        t = target()
        if field in MD_FIELDS:
            if f or line.strip() == "```":
                md_fence = not md_fence
            t[field].append(raw)
        elif field == "choices":
            if line.strip():
                m = re.match(r"^([A-E])\.\s+(.*)$", line.strip())
                if not m:
                    errors.append(f"{where}: choices look like 'A. text'")
                else:
                    t["choices"].append(m.group(2))
        elif line.strip():
            errors.append(f"{where}: stray text (field {field!r})")
    return probs, errors


def finish(probs, md, highlight_py):
    errors, out = [], []
    for p in probs:
        w = p["_w"]
        if p["kind"] not in KINDS:
            errors.append(f"{w}: @kind must be one of {KINDS}")
        if not p["title"]:
            errors.append(f"{w}: missing @title")
        if not p["parts"]:
            errors.append(f"{w}: no parts")
        labels = set()
        parts = []
        for q in p["parts"]:
            pw = q["_w"]
            if q["label"] in labels:
                errors.append(f"{pw}: duplicate part label {q['label']}")
            labels.add(q["label"])
            ty = q["type"]
            if ty not in TYPES:
                errors.append(f"{pw}: @type must be one of {TYPES}")
            text = "\n".join(q["q"]).strip()
            if not text:
                errors.append(f"{pw}: empty @q")
            item = {"label": q["label"], "points": q["points"], "type": ty, "q": md(text)}
            if ty == "mcq":
                if len(q["choices"]) != 5:
                    errors.append(f"{pw}: mcq needs five choices")
                if not (q["answer"] and q["answer"] in "ABCDE" and len(q["answer"]) == 1):
                    errors.append(f"{pw}: mcq @answer must be a letter A-E")
                item["choices"] = [md(c, inline=True) for c in q["choices"]]
                item["answer"] = "ABCDE".index(q["answer"]) if q["answer"] and q["answer"] in "ABCDE" else 0
            elif ty == "fill":
                if not (q["answer"] and q["answer"].isdigit() and 0 <= int(q["answer"]) <= 999):
                    errors.append(f"{pw}: fill @answer must be an integer 0-999")
                item["answer"] = int(q["answer"]) if q["answer"] and q["answer"].isdigit() else 0
            elif ty == "num":
                try:
                    a = float(q["answer"])
                    item["answer"] = a
                    whole = a == int(a) and "." not in q["answer"]
                    item["tol"] = float(q["tol"]) if q["tol"] else (0.0 if whole else 1e-4)
                    item["whole"] = whole
                except (TypeError, ValueError):
                    errors.append(f"{pw}: num @answer must be a number (and @tol too)")
            elif ty == "text":
                if not q["answer"]:
                    errors.append(f"{pw}: text part needs an @answer")
                item["answer"] = q["answer"] or ""
            if ty in ("mcq", "fill", "num", "text") and not q["verify"]:
                errors.append(f"{pw}: {ty} part needs a @verify block that prints the answer")
            if ty in ("code", "open"):
                if not q["starter"]:
                    errors.append(f"{pw}: missing @starter")
                if not q["ref"]:
                    errors.append(f"{pw}: missing @ref")
                if not q["tests"]:
                    errors.append(f"{pw}: no @tests")
                bad = {r for r in q["forbid"] if r not in RULES and not (r.startswith("calls:") and len(r) > 6)}
                if bad:
                    errors.append(f"{pw}: unknown rules {sorted(bad)}")
                item.update({"starter": q["starter"] or "", "tests": q["tests"], "forbid": q["forbid"],
                             "ref": q["ref"] or "", "ref_html": f'<pre class="code code-python"><span class="code-lab">Python</span><code>{highlight_py((q["ref"] or "").rstrip())}</code></pre>'})
            elif q["forbid"] or q["tests"] or q["starter"]:
                errors.append(f"{pw}: @forbid/@tests/@starter only belong to code parts")
            hint = "\n".join(q["hint"]).strip()
            sol = "\n".join(q["solution"]).strip()
            if ty == "free" and not sol:
                errors.append(f"{pw}: free parts need a model answer in @solution")
            if ty in ("mcq", "fill", "num", "text") and not sol:
                errors.append(f"{pw}: missing @solution")
            item["hint"] = md(hint) if hint else ""
            item["solution"] = md(sol) if sol else ""
            item["verify"] = q["verify"]  # used by the checker only; removed below
            parts.append(item)
        intro = "\n".join(p["intro"]).strip()
        setup = p["setup"] or ""
        out.append({"id": p["id"], "title": p["title"], "kind": p["kind"], "chapters": p["chapters"],
                    "minutes": p["minutes"], "packages": p["packages"], "intro": md(intro) if intro else "",
                    "setup": setup, "hidden": p["hidden"] or "", "setup_html": f'<pre class="code code-python"><span class="code-lab">Python</span><code>{highlight_py(setup.rstrip())}</code></pre>' if setup else "",
                    "parts": parts})
    return out, errors


def build(content, out_path, md, highlight_py, write=True):
    probs, errors = [], []
    for path in sorted((content / "problems").glob("*.txt")):
        ps, errs = parse(path)
        probs += ps
        errors += errs
    out, errs = finish(probs, md, highlight_py)
    errors += errs
    ids = set()
    for p in out:
        if p["id"] in ids:
            errors.append(f"duplicate problem id {p['id']}")
        ids.add(p["id"])
    if write and not errors:
        public = json.loads(json.dumps(out))
        for p in public:
            for q in p["parts"]:
                q.pop("verify", None)
        out_path.write_text("window.AIO_PROBS = " + json.dumps(public, ensure_ascii=False, separators=(",", ":")) + ";\n",
                            encoding="utf-8")
    return out, errors
