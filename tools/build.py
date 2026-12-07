#!/usr/bin/env python3
"""Compile content/*.txt question sources into docs/data/questions.js.

Source format (one block per question):

    === q3-014 3.1.3 mcq 2 [fixed]
    Q: Question text in Markdown, $inline$ and $$display$$ math,
    `code` and ```python fenced blocks```.
    - [ ] wrong choice
    - [x] right choice
      (indented lines continue the previous choice)
    A: 42                      (fill-in only: integer 0..999)
    H: Hint text.
    S: Full worked solution.

Types: mcq (exactly 5 choices, one correct), multi (4-6 choices, at least one
correct), fill (integer answer 0..999, no choices). Difficulty: 1 warm-up,
2 standard, 3 challenging. The optional flag `fixed` keeps choice order.
"""
import hashlib
import html
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import diagrams  # noqa: E402
import readbuild  # noqa: E402
import coursebuild  # noqa: E402
import probbuild  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
OUT = ROOT / "docs" / "data" / "questions.js"
LEARN_OUT = ROOT / "docs" / "data" / "learn.js"
CODE_OUT = ROOT / "docs" / "data" / "code.js"

HEADER = re.compile(r"^===\s+(q\d+-\d+)\s+(\d+\.\d+(?:\.\d+)?)\s+(mcq|fill|multi)\s+([123])((?:\s+\w+)*)\s*$")
CHOICE = re.compile(r"^- \[( |x)\] ?(.*)$")
MARK = re.compile(r"^([QHSA]):\s?(.*)$")


# ---------------------------------------------------------------- highlighting
PY_KW = set("""False None True and as assert break class continue def del elif else except
finally for from global if import in is lambda nonlocal not or pass raise return try while
with yield""".split())
PY_BI = set("""print len range list dict set tuple int float str bool type isinstance sum min
max abs sorted enumerate zip map filter round super object repr id any all reversed open
hasattr getattr setattr callable iter next divmod pow format input slice frozenset""".split())
PY_TOK = re.compile(
    r"(?P<com>#[^\n]*)"
    r"|(?P<str>[rRbBfF]{0,2}(?:'''[\s\S]*?'''|\"\"\"[\s\S]*?\"\"\"|'(?:\\.|[^'\\\n])*'|\"(?:\\.|[^\"\\\n])*\"))"
    r"|(?P<num>\b(?:0[xX][0-9a-fA-F]+|\d+\.?\d*(?:[eE][+-]?\d+)?j?|\.\d+(?:[eE][+-]?\d+)?)\b)"
    r"|(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
    r"|(?P<other>[\s\S])"
)


def highlight_py(code):
    out = []
    for m in PY_TOK.finditer(code):
        kind = m.lastgroup
        text = html.escape(m.group(), quote=False)
        if kind == "com":
            out.append(f'<span class="t-com">{text}</span>')
        elif kind == "str":
            out.append(f'<span class="t-str">{text}</span>')
        elif kind == "num":
            out.append(f'<span class="t-num">{text}</span>')
        elif kind == "name":
            w = m.group()
            if w in PY_KW:
                out.append(f'<span class="t-kw">{text}</span>')
            elif w in PY_BI:
                out.append(f'<span class="t-bi">{text}</span>')
            elif w == "self":
                out.append(f'<span class="t-self">{text}</span>')
            else:
                nxt = code[m.end():m.end() + 1]
                out.append(f'<span class="t-fn">{text}</span>' if nxt == "(" else text)
        else:
            out.append(text)
    return "".join(out)


# ---------------------------------------------------------------- markdown
INLINE = re.compile(
    r"(?P<code2>``\s?(?P<c2>.+?)\s?``)"
    r"|(?P<code>`(?P<c1>[^`]+)`)"
    r"|(?P<dmath>\$\$(?P<dm>.+?)\$\$)"
    r"|(?P<math>\$(?P<m>[^$\n]+?)\$)",
    re.S,
)


def fmt_text(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(\S(?:.*?\S)?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(\S(?:.*?\S)?)\*(?![\w*])", r"<em>\1</em>", t)
    return t


def md_inline(s):
    out, pos = [], 0
    for m in INLINE.finditer(s):
        out.append(fmt_text(s[pos:m.start()]))
        if m.group("code2") is not None:
            out.append(f"<code>{html.escape(m.group('c2'), quote=False)}</code>")
        elif m.group("code") is not None:
            out.append(f"<code>{html.escape(m.group('c1'), quote=False)}</code>")
        elif m.group("dmath") is not None:
            out.append(f"$${html.escape(m.group('dm'), quote=False)}$$")
        else:
            out.append(f"${html.escape(m.group('m'), quote=False)}$")
        pos = m.end()
    out.append(fmt_text(s[pos:]))
    return "".join(out)


def md(text, inline=False):
    """Small Markdown subset: paragraphs, lists, fenced code, display math."""
    lines = text.strip("\n").split("\n")
    blocks, i = [], 0
    para = []

    def flush():
        if para:
            blocks.append(("p", para[:]))
            para.clear()

    while i < len(lines):
        line = lines[i]
        fence = re.match(r"^```(\w*)\s*$", line.strip())
        if fence:
            flush()
            lang = fence.group(1) or "text"
            body = []
            i += 1
            while i < len(lines) and lines[i].strip() != "```":
                body.append(lines[i])
                i += 1
            i += 1
            # strip common indentation
            ind = min((len(l) - len(l.lstrip()) for l in body if l.strip()), default=0)
            blocks.append(("code", lang, "\n".join(l[ind:] for l in body)))
            continue
        if line.strip().startswith("$$") and not para:
            # display math block, possibly multi-line, until a line ending in $$
            body = [line.strip()]
            if not (len(line.strip()) > 2 and line.strip().endswith("$$") and line.strip() != "$$"):
                i += 1
                while i < len(lines):
                    body.append(lines[i].strip())
                    if lines[i].strip().endswith("$$"):
                        break
                    i += 1
            i += 1
            blocks.append(("dmath", "\n".join(body)))
            continue
        if not line.strip():
            flush()
            i += 1
            continue
        if line.strip().startswith("|") and not para:
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i].strip())
                i += 1
            blocks.append(("table", rows))
            continue
        if re.match(r"^\s*(?:[-*]|\d+\.) ", line) and not para:
            ordered = bool(re.match(r"^\s*\d+\. ", line))
            items = []
            while i < len(lines) and lines[i].strip():
                l = lines[i]
                if re.match(r"^\s*(?:[-*]|\d+\.) ", l):
                    items.append(re.sub(r"^\s*(?:[-*]|\d+\.) ", "", l))
                else:
                    items[-1] += " " + l.strip()
                i += 1
            blocks.append(("ol" if ordered else "ul", items))
            continue
        para.append(line.strip())
        i += 1
    flush()

    html_parts = []
    for b in blocks:
        if b[0] == "p":
            inner = md_inline(" ".join(b[1]))
            html_parts.append(inner if (inline and len(blocks) == 1) else f"<p>{inner}</p>")
        elif b[0] == "code" and b[1] == "diagram":
            html_parts.append(diagrams.render(b[2]))
        elif b[0] == "code":
            lang, code = b[1], b[2]
            body = highlight_py(code) if lang in ("python", "py") else html.escape(code, quote=False)
            label = {"python": "Python", "py": "Python", "output": "Output", "text": "",
                     "markdown": "Markdown", "md": "Markdown", "latex": "LaTeX"}.get(lang, lang)
            cls = "out" if lang == "output" else lang
            lab = f'<span class="code-lab">{label}</span>' if label else ""
            html_parts.append(f'<pre class="code code-{cls}">{lab}<code>{body}</code></pre>')
        elif b[0] == "dmath":
            html_parts.append(f'<div class="dmath">{html.escape(b[1], quote=False)}</div>')
        elif b[0] == "table":
            rows = [r for r in b[1] if not re.fullmatch(r"\|?[\s:|-]+\|?", r)]
            cells = [[c.strip() for c in r.strip("|").split("|")] for r in rows]
            head = "".join(f"<th>{md_inline(c)}</th>" for c in cells[0])
            body = "".join("<tr>" + "".join(f"<td>{md_inline(c)}</td>" for c in r) + "</tr>"
                           for r in cells[1:])
            html_parts.append(f'<div class="tbl"><table><thead><tr>{head}</tr></thead>'
                              f'<tbody>{body}</tbody></table></div>')
        else:
            tag = b[0]
            items = "".join(f"<li>{md_inline(x)}</li>" for x in b[1])
            html_parts.append(f"<{tag}>{items}</{tag}>")
    return "".join(html_parts)


# ---------------------------------------------------------------- parsing
def parse_file(path, leaves):
    qs, errors = [], []
    cur = None
    field = None
    in_fence = False

    def finish():
        if cur is None:
            return
        qs.append(cur)

    for lineno, raw in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        line = raw.rstrip()
        if not in_fence:
            h = HEADER.match(line)
            if h:
                finish()
                flags = h.group(5).split()
                cur = {"id": h.group(1), "sub": h.group(2), "type": h.group(3),
                       "diff": int(h.group(4)), "fixed": "fixed" in flags,
                       "q": [], "choices": [], "A": [], "H": [], "S": [],
                       "_line": lineno, "_file": path.name}
                field = None
                continue
            if line.startswith("==="):
                errors.append(f"{path.name}:{lineno}: malformed header: {line}")
                continue
            if cur is None:
                continue
            c = CHOICE.match(line)
            if c and field in ("Q", "C"):
                cur["choices"].append({"ok": c.group(1) == "x", "t": [c.group(2)]})
                field = "C"
                continue
            mk = MARK.match(line)
            if mk:
                field = mk.group(1)
                target = cur["q"] if field == "Q" else cur[field]
                if mk.group(2):
                    target.append(mk.group(2))
                continue
        if cur is None:
            continue
        if line.strip().startswith("```"):
            in_fence = not in_fence
        if field == "Q":
            cur["q"].append(line)
        elif field == "C":
            # continuation of the last choice: strip two-space indent
            cur["choices"][-1]["t"].append(line[2:] if line.startswith("  ") else line)
        elif field in ("A", "H", "S"):
            cur[field].append(line)
    finish()

    out = []
    for q in qs:
        where = f"{q['_file']}:{q['_line']} ({q['id']})"
        text = "\n".join(q["q"]).strip()
        hint = "\n".join(q["H"]).strip()
        sol = "\n".join(q["S"]).strip()
        choices = [{"ok": c["ok"], "t": "\n".join(c["t"]).strip()} for c in q["choices"]]
        if q["sub"] not in leaves:
            errors.append(f"{where}: unknown section {q['sub']}")
        if not text:
            errors.append(f"{where}: empty question")
        if not hint:
            errors.append(f"{where}: missing hint")
        if not sol:
            errors.append(f"{where}: missing solution")
        rec = {"id": q["id"], "sub": q["sub"], "ch": int(q["sub"].split(".")[0]),
               "sec": ".".join(q["sub"].split(".")[:2]), "type": q["type"], "diff": q["diff"],
               "q": md(text), "hint": md(hint), "sol": md(sol)}
        if q["fixed"]:
            rec["fixed"] = 1
        if q["type"] == "fill":
            ans = "\n".join(q["A"]).strip()
            if choices:
                errors.append(f"{where}: fill question has choices")
            if not re.fullmatch(r"\d{1,3}", ans):
                errors.append(f"{where}: fill answer must be an integer 0..999, got {ans!r}")
            else:
                rec["ans"] = int(ans)
        else:
            nok = sum(c["ok"] for c in choices)
            if q["type"] == "mcq" and (len(choices) != 5 or nok != 1):
                errors.append(f"{where}: mcq needs 5 choices with 1 correct (has {len(choices)}, {nok})")
            if q["type"] == "multi" and not (4 <= len(choices) <= 6 and nok >= 1):
                errors.append(f"{where}: multi needs 4-6 choices, >=1 correct (has {len(choices)}, {nok})")
            texts = [c["t"] for c in choices]
            if len(set(texts)) != len(texts):
                errors.append(f"{where}: duplicate choices")
            rec["choices"] = [md(c["t"], inline=True) for c in choices]
            rec["correct"] = [i for i, c in enumerate(choices) if c["ok"]]
        out.append(rec)
    return out, errors


# ---------------------------------------------------------------- learn pages
DIRECTIVE = re.compile(r"^@(ref|ex|step|show|wrap)\b\s*(.*)$")
NUM = re.compile(r"^\?num\s+(-?\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?(?:e-?\d+)?))?\s*$")


def parse_learn(path, sec_titles):
    """Learn source: reference sections and step-by-step worked examples.

        @ref 10.2                      reference notes for a section (Markdown)
        @ex 10-a 10.2 Title            worked example: problem statement follows
        @step                          a step's prompt; then one of
        ?num 23 [tol]                    numeric answer (tolerance optional)
        ?pick                            choices follow as - [ ] / - [x] lines
                                         (neither: a work-it-out step)
        @show                          the worked step, revealed after trying
        @wrap                          takeaway shown at the end
    """
    errors, refs, exs = [], [], []
    cur, field, in_fence = None, None, False
    ch = int(re.search(r"ch(\d+)", path.name).group(1))

    for lineno, raw in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        line = raw.rstrip()
        if line.strip().startswith("```"):
            in_fence = not in_fence
        d = None if in_fence or line.strip().startswith("```") else DIRECTIVE.match(line)
        where = f"{path.name}:{lineno}"
        if d:
            kind, rest = d.group(1), d.group(2).strip()
            if kind == "ref":
                parts = rest.split(None, 1)
                if not parts or parts[0] not in sec_titles:
                    errors.append(f"{where}: unknown section in @ref {rest!r}")
                    parts = parts or ["?"]
                cur = {"kind": "ref", "sec": parts[0], "title": parts[1] if len(parts) > 1 else sec_titles.get(parts[0], ""), "body": [], "_w": where}
                refs.append(cur)
                field = "body"
            elif kind == "ex":
                m = re.match(r"^(\d+-[a-z0-9]+)\s+(\d+\.\d+)\s+(.+)$", rest)
                if not m:
                    errors.append(f"{where}: @ex needs 'id section title'")
                    continue
                if m.group(2) not in sec_titles:
                    errors.append(f"{where}: unknown section {m.group(2)}")
                cur = {"kind": "ex", "id": m.group(1), "sec": m.group(2), "title": m.group(3), "intro": [], "steps": [], "wrap": [], "_w": where}
                exs.append(cur)
                field = "intro"
            elif cur is None or cur["kind"] != "ex":
                errors.append(f"{where}: @{kind} outside an example")
            elif kind == "step":
                cur["steps"].append({"q": [], "show": [], "choices": [], "num": None, "pick": False, "_w": where})
                field = "q"
            elif kind == "show":
                if not cur["steps"]:
                    errors.append(f"{where}: @show before @step")
                field = "show"
            elif kind == "wrap":
                field = "wrap"
            continue
        if cur is None:
            continue
        if cur["kind"] == "ref":
            cur["body"].append(line)
            continue
        if field == "q" and not in_fence:
            st = cur["steps"][-1]
            n = NUM.match(line.strip())
            if n:
                st["num"] = (float(n.group(1)), n.group(1), float(n.group(2)) if n.group(2) else None)
                continue
            if line.strip() == "?pick":
                st["pick"] = True
                field = "c"
                continue
        if field == "c":
            c = CHOICE.match(line)
            if c:
                cur["steps"][-1]["choices"].append({"ok": c.group(1) == "x", "t": c.group(2)})
                continue
            if line.strip():
                errors.append(f"{where}: text after choices; use @show")
            continue
        if field == "intro":
            cur["intro"].append(line)
        elif field in ("q", "show"):
            cur["steps"][-1][field].append(line)
        elif field == "wrap":
            cur["wrap"].append(line)

    out_refs = []
    for r in refs:
        body = "\n".join(r["body"]).strip()
        if not body:
            errors.append(f"{r['_w']}: empty @ref")
        out_refs.append({"sec": r["sec"], "title": r["title"], "html": md(body)})
    out_ex = []
    for e in exs:
        steps = []
        if not e["steps"]:
            errors.append(f"{e['_w']}: example has no steps")
        for st in e["steps"]:
            q, show = "\n".join(st["q"]).strip(), "\n".join(st["show"]).strip()
            if not q or not show:
                errors.append(f"{st['_w']}: step needs a prompt and an @show")
            rec = {"q": md(q), "show": md(show)}
            if st["num"] is not None:
                val, txt, tol = st["num"]
                if tol is None:
                    dec = len(txt.split(".")[1]) if "." in txt else 0
                    tol = 0.499 * 10 ** -dec if dec else 0
                rec.update(kind="num", ans=val, tol=tol, dp=(len(txt.split(".")[1]) if "." in txt else 0))
            elif st["pick"]:
                ch_ = st["choices"]
                if not (2 <= len(ch_) <= 6) or sum(c["ok"] for c in ch_) != 1:
                    errors.append(f"{st['_w']}: ?pick needs 2-6 choices with exactly one correct")
                rec.update(kind="pick", choices=[md(c["t"], inline=True) for c in ch_],
                           correct=next((i for i, c in enumerate(ch_) if c["ok"]), 0))
            else:
                rec["kind"] = "think"
            steps.append(rec)
        out_ex.append({"id": e["id"], "sec": e["sec"], "title": e["title"], "intro": md("\n".join(e["intro"]).strip()),
                       "steps": steps, "wrap": md("\n".join(e["wrap"]).strip()) if "".join(e["wrap"]).strip() else ""})
    return ch, {"ref": out_refs, "ex": out_ex}, errors


def build_learn(outline):
    sec_titles = {s["id"]: s["title"] for c in outline for s in c["sections"]}
    learn, errors, ids = {}, [], set()
    for path in sorted((CONTENT / "learn").glob("ch*.txt")):
        try:
            ch, data, errs = parse_learn(path, sec_titles)
        except Exception as e:  # diagram code errors
            errors.append(f"{path.name}: {type(e).__name__}: {e}")
            continue
        errors += errs
        for ex in data["ex"]:
            if ex["id"] in ids:
                errors.append(f"duplicate example id {ex['id']}")
            ids.add(ex["id"])
        learn[str(ch)] = data
    return learn, errors


# ---------------------------------------------------------------- coding exercises
CODE_DIR = re.compile(r"^@(code|packages|task|starter|tests|hint|solution)\b\s*(.*)$")
FENCE = re.compile(r"^```(\w*)\s*$")


def parse_code(path, sec_titles):
    """Coding exercises: task, starter code, tests (one fenced block each), hint, solution.

        @code 10-ols 10.2 Title
        @packages numpy pandas
        @task            Markdown statement
        @starter         one ```python block
        @tests           one ```python block per test; first line '# name'
        @hint            Markdown
        @solution        one ```python block
    """
    errors, exs = [], []
    cur, field, in_fence, block = None, None, False, None
    for lineno, raw in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
        line = raw.rstrip("\n")
        where = f"{path.name}:{lineno}"
        f = FENCE.match(line.strip())
        if not in_fence:
            d = CODE_DIR.match(line)
            if d:
                kind, rest = d.group(1), d.group(2).strip()
                if kind == "code":
                    m = re.match(r"^(\d+-[a-z0-9-]+)\s+(\d+\.\d+)\s+(.+)$", rest)
                    if not m:
                        errors.append(f"{where}: @code needs 'id section title'")
                        cur = None
                        continue
                    if m.group(2) not in sec_titles:
                        errors.append(f"{where}: unknown section {m.group(2)}")
                    cur = {"id": m.group(1), "sec": m.group(2), "title": m.group(3), "packages": [],
                           "task": [], "starter": None, "tests": [], "hint": [], "solution": None, "_w": where}
                    exs.append(cur)
                    field = None
                elif cur is None:
                    errors.append(f"{where}: @{kind} before @code")
                elif kind == "packages":
                    cur["packages"] = rest.split()
                else:
                    field = kind
                continue
            if f and cur is not None and field in ("starter", "tests", "solution"):
                in_fence, block = True, []
                continue
            if cur is not None and field in ("task", "hint"):
                cur[field].append(line)
            continue
        # inside a fence
        if line.strip() == "```" and block is not None:
            in_fence = False
            src = "\n".join(block)
            if field == "tests":
                first = block[0].strip() if block else ""
                name = first[1:].strip() if first.startswith("#") else f"test {len(cur['tests']) + 1}"
                cur["tests"].append([name, src])
            else:
                cur[field] = src
            block = None
            continue
        if block is not None:
            block.append(line)
        elif cur is not None and field in ("task", "hint"):
            cur[field].append(line)
            if line.strip() == "```":
                in_fence = False
    out = []
    for e in exs:
        for k in ("starter", "solution"):
            if not e[k]:
                errors.append(f"{e['_w']}: missing @{k}")
        if not e["tests"]:
            errors.append(f"{e['_w']}: no tests")
        task = "\n".join(e["task"]).strip()
        if not task:
            errors.append(f"{e['_w']}: empty @task")
        out.append({"id": e["id"], "sec": e["sec"], "title": e["title"], "packages": e["packages"],
                    "task": md(task), "starter": (e["starter"] or "").strip("\n") + "\n",
                    "tests": e["tests"], "hint": md("\n".join(e["hint"]).strip()) if "".join(e["hint"]).strip() else "",
                    "solution": (e["solution"] or "").strip("\n") + "\n",
                    "solution_html": md("```python\n" + (e["solution"] or "") + "\n```")})
    return out, errors


def build_code(outline):
    sec_titles = {s["id"]: s["title"] for c in outline for s in c["sections"]}
    code, errors, ids = {}, [], set()
    for path in sorted((CONTENT / "code").glob("ch*.txt")):
        ch = int(re.search(r"ch(\d+)", path.name).group(1))
        exs, errs = parse_code(path, sec_titles)
        errors += errs
        for e in exs:
            if e["id"] in ids:
                errors.append(f"duplicate exercise id {e['id']}")
            ids.add(e["id"])
        code[str(ch)] = exs
    return code, errors


def main():
    outline = json.loads((CONTENT / "outline.json").read_text(encoding="utf-8"))
    leaves = set()
    for ch in outline:
        for s in ch["sections"]:
            if s["subs"]:
                leaves.update(x[0] for x in s["subs"])
            else:
                leaves.add(s["id"])
    questions, errors = [], []
    for path in sorted(CONTENT.glob("ch*.txt")):
        qs, errs = parse_file(path, leaves)
        questions += qs
        errors += errs
    seen = {}
    for q in questions:
        if q["id"] in seen:
            errors.append(f"duplicate id {q['id']}")
        seen[q["id"]] = 1
    learn, lerr = build_learn(outline)
    errors += lerr
    code, cerr = build_code(outline)
    errors += cerr
    read_toc, read_v, rerr = readbuild.build(CONTENT, ROOT / "docs" / "data" / "read", set(learn), highlight_py, diagrams)
    errors += rerr
    for ch, toc in read_toc.items():
        if ch in learn:
            learn[ch]["read"] = toc
            learn[ch]["readv"] = read_v[ch]
    probs, perr = probbuild.build(CONTENT, ROOT / "docs" / "data" / "problems.js", md, highlight_py, write=not errors)
    errors += perr
    lookup = {"sec": {s["id"]: s["title"] for c in outline for s in c["sections"]},
              "chap": {str(c["n"]): c["title"] for c in outline},
              "code": {e["id"]: e["title"] for v in code.values() for e in v},
              "prob": {p["id"]: p["title"] for p in probs},
              "ex": {e["id"]: e["title"] for v in learn.values() for e in v["ex"]}}
    course, cerr = coursebuild.build(CONTENT, ROOT / "docs" / "data" / "course", ROOT / "docs" / "colab", highlight_py, diagrams, lookup)
    errors += cerr
    if errors:
        print("\n".join(errors), file=sys.stderr)
        sys.exit(1)

    # counts for the summary
    by = {}
    for q in questions:
        by.setdefault(q["sub"], [0, 0, 0, 0])
        by[q["sub"]][0] += 1
        by[q["sub"]][q["diff"]] += 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    pfile = ROOT / "docs" / "data" / "problems.js"
    probs_v = hashlib.md5(pfile.read_bytes()).hexdigest()[:8] if pfile.exists() else ""
    payload = {"outline": outline, "questions": questions, "probs_v": probs_v, "course": course}
    OUT.write_text("window.AIO_DATA = " + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
                   encoding="utf-8")
    LEARN_OUT.write_text("window.AIO_LEARN = " + json.dumps(learn, ensure_ascii=False, separators=(",", ":")) + ";\n",
                         encoding="utf-8")
    CODE_OUT.write_text("window.AIO_CODE = " + json.dumps(code, ensure_ascii=False, separators=(",", ":")) + ";\n",
                        encoding="utf-8")
    print(f"code: {sum(len(v) for v in code.values())} exercises")
    print(f"problems: {len(probs)} ({sum(len(p['parts']) for p in probs)} parts)")
    nex = sum(len(v["ex"]) for v in learn.values())
    print(f"learn: {len(learn)} chapters, {nex} worked examples")
    print(f"read: {len(read_toc)} chapters, {sum(len(t) for t in read_toc.values())} sections")
    print(f"course: " + ", ".join(f"{t['title']} {len(t['units'])} units / {sum(len(u['lessons']) for u in t['units'])} lessons" for t in course["tracks"]))
    types = {}
    for q in questions:
        types[q["type"]] = types.get(q["type"], 0) + 1
    print(f"{len(questions)} questions  {types}")
    if "-v" in sys.argv:
        for ch in outline:
            for s in ch["sections"]:
                ids = [x[0] for x in s["subs"]] or [s["id"]]
                for leaf in ids:
                    n = by.get(leaf, [0, 0, 0, 0])
                    print(f"  {leaf:7} {n[0]:3}  (w{n[1]} s{n[2]} c{n[3]})")


if __name__ == "__main__":
    main()
