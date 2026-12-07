"""Reading pages: the book's chapters as interactive sections.

Source: content/read/chN.txt. Output: docs/data/read/chN.js (loaded on demand)
plus a table of contents that build.py adds to learn.js.

    @intro                      chapter opening (Markdown; may hold a :::start box)
    @sec 3.1 Vectors            a section page; ### 3.1.1 Title starts a subsection

Inside a section, Markdown plus:

    ```python [flags]           runnable cell; flags: norun, fresh
    ```output                   the book's output for the cell just above
    ```markdown                 live Markdown/LaTeX cell (edit, see it render)
    ```diagram                  static figure (tools/diagrams.py)
    ```widget name              interactive figure; JSON parameters follow

    :::definition 3.1 Title     boxes: definition theorem proposition lemma
    ...                         corollary remark example (numbered), pitfall
    :::                         tip bigidea note (unnumbered), proof, start,
                                remember, notebook (cells with their own
                                Python session, run in the order you choose)
    :::example 3.7 Title        "--- solution" hides the rest behind a button
    :::quiz 1.1 / :::check      question, then "- [ ]"/"- [x]" choices or
                                "?num 24 [tol]", then "---" and the explanation
    :::problem 1.1 2 Title      statement, "--- hint", "--- solution"

References in prose (§3.1.2, Chapter 18, Theorem 3.3, Figure 3.1, Problem 4.2)
become links when the target exists.
"""
import hashlib
import html
import json
import re

BOXES = {
    "definition": "Definition", "theorem": "Theorem", "proposition": "Proposition", "lemma": "Lemma",
    "corollary": "Corollary", "remark": "Remark", "example": "Example", "algorithm": "Algorithm",
    "pitfall": "Pitfall", "tip": "Contest Tip", "bigidea": "Big Idea", "note": "Note",
}
NUMBERED = {"definition", "theorem", "proposition", "lemma", "corollary", "remark", "example", "algorithm"}
PKGS = {"numpy": "numpy", "pandas": "pandas", "matplotlib": "matplotlib", "scipy": "scipy",
        "sklearn": "scikit-learn", "seaborn": "seaborn"}
FENCE = re.compile(r"^```(\w*)((?:[ \t]+[\w-]+)*)\s*$")
CHOICE = re.compile(r"^- \[( |x)\] ?(.*)$")
NUM = re.compile(r"^\?num\s+(-?\d+(?:\.\d+)?)(?:\s+(\d+(?:\.\d+)?(?:e-?\d+)?))?\s*$")
REF = re.compile(
    r"§(?P<sec>\d+(?:\.\d+){1,2})"
    r"|\b(?P<chw>Chapter) (?P<ch>\d+)\b"
    r"|\b(?P<kind>Definition|Theorem|Proposition|Lemma|Corollary|Example|Remark|Algorithm|Figure|Problem)s? (?P<num>\d+\.\d+)\b"
)
INLINE = re.compile(
    r"(?P<code2>``\s?(?P<c2>.+?)\s?``)"
    r"|(?P<code>`(?P<c1>[^`]+)`)"
    r"|(?P<dmath>\$\$(?P<dm>.+?)\$\$)"
    r"|(?P<math>\$(?P<m>[^$\n]+?)\$)",
    re.S,
)
LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+|#/[^)\s]+)\)|(?<![\w/\"])(https?://[^\s<)]+[^\s<).,;:])")


class Ctx:
    def __init__(self, ch, sec):
        self.ch, self.sec = ch, sec
        self.cells, self.qz, self.subs = [], [], []
        self.group = 0
        self.ngroups = 0
        self.errors = []
        self.anchors = {}  # key -> anchor id on this page
        self.course = False
        self.colab = []  # course lessons: unnumbered boxes allowed, ### headings get ids


def fmt_text(t):
    t = html.escape(t, quote=False)
    t = re.sub(r"\*\*(\S(?:.*?\S)?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"(?<![\w*])\*(\S(?:.*?\S)?)\*(?![\w*])", r"<em>\1</em>", t)

    def link(m):
        if m.group(1):
            if m.group(2).startswith("#/"):
                return f'<a href="{m.group(2)}">{m.group(1)}</a>'
            return f'<a href="{m.group(2)}" target="_blank" rel="noopener">{m.group(1)}</a>'
        return f'<a href="{m.group(3)}" target="_blank" rel="noopener">{m.group(3)}</a>'

    t = LINK.sub(link, t)

    def ref(m):
        if m.group("sec"):
            key = ("sub:" if m.group("sec").count(".") == 2 else "sec:") + m.group("sec")
        elif m.group("ch"):
            key = "ch:" + m.group("ch")
        else:
            k = m.group("kind")
            key = ("fig:" if k == "Figure" else "prob:" if k == "Problem" else "box:") + m.group("num")
        return f"\x01{key}\x03{m.group(0)}\x02"

    # no references inside link text or URLs
    parts = re.split(r"(<a [^>]*>.*?</a>)", t)
    return "".join(p if p.startswith("<a ") else REF.sub(ref, p) for p in parts)


def inl(s):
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


def split_row(r):
    cells = re.split(r"(?<!\\)\|", r.strip().strip("|") if not r.strip().endswith("\\|") else r.strip()[1:])
    return [c.strip() for c in cells]


def md(text, ctx, highlight_py, diagrams):
    lines = text.strip("\n").split("\n")
    blocks, i, para = [], 0, []

    def flush():
        if para:
            blocks.append(("p", para[:]))
            para.clear()

    while i < len(lines):
        line = lines[i]
        fence = FENCE.match(line.strip())
        if fence:
            flush()
            lang, flags = fence.group(1) or "text", fence.group(2).split()
            body = []
            i += 1
            while i < len(lines) and lines[i].strip() != "```":
                body.append(lines[i])
                i += 1
            i += 1
            ind = min((len(l) - len(l.lstrip()) for l in body if l.strip()), default=0)
            blocks.append(("code", lang, "\n".join(l[ind:] for l in body), flags))
            continue
        h = re.match(r"^(#{3,4})\s+(.*)$", line)
        if h and not para:
            flush()
            blocks.append(("h", len(h.group(1)), h.group(2).strip()))
            i += 1
            continue
        if line.strip().startswith("$$") and not para:
            body = [line.strip()]
            if not (len(line.strip()) > 2 and line.strip().endswith("$$")):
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
        if re.match(r"^\s*(?:[-*]|\d+\.) ", line) and (not para or re.match(r"^- ", line)):
            flush()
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

    out = []
    k = 0
    while k < len(blocks):
        b = blocks[k]
        if b[0] == "p":
            text = " ".join(b[1])
            fm = re.match(r"\*\*Figure (\d+\.\d+)\.\*\*", text)
            if fm:
                ctx.anchors["fig:" + fm.group(1)] = "fig-" + fm.group(1)
                out.append(f'<p class="figcap" id="fig-{fm.group(1)}">{inl(text)}</p>')
            else:
                out.append(f"<p>{inl(text)}</p>")
        elif b[0] == "h":
            m = re.match(r"^(\d+\.\d+\.\d+)\s+(.*)$", b[2])
            if b[1] == 3 and m:
                sid = m.group(1)
                ctx.subs.append([sid, m.group(2)])
                ctx.anchors["sub:" + sid] = "s-" + sid
                out.append(f'<h3 id="s-{sid}"><span class="hn">{sid}</span>{inl(m.group(2))}</h3>')
            elif b[1] == 3 and ctx.course:
                slug = re.sub(r"[^a-z0-9]+", "-", b[2].lower()).strip("-")[:40] or f"h{len(ctx.subs)}"
                ctx.subs.append([slug, b[2]])
                out.append(f'<h3 id="s-{slug}">{inl(b[2])}</h3>')
            else:
                out.append(f"<h{b[1]}>{inl(b[2])}</h{b[1]}>")
        elif b[0] == "code":
            lang, code, flags = b[1], b[2], b[3]
            nxt = blocks[k + 1] if k + 1 < len(blocks) else None
            if lang in ("python", "py") and "static" not in flags:
                book_out = None
                if nxt and nxt[0] == "code" and nxt[1] == "output":
                    book_out = nxt[2]
                    k += 1
                norun = "norun" in flags or bool(re.search(r"^\s*[!%]|google\.colab", code, re.M))
                pk = sorted({PKGS[m] for m in re.findall(r"^\s*(?:import|from)\s+(\w+)", code, re.M) if m in PKGS})
                ctx.cells.append({"t": "py", "code": code, "out": book_out, "g": ctx.group,
                                  "norun": norun, "fresh": "fresh" in flags, "pk": pk, "nc": "nocheck" in flags})
                out.append(f'<div class="cell" data-k="{len(ctx.cells) - 1}"></div>')
            elif lang in ("markdown", "md") and "static" not in flags:
                ctx.cells.append({"t": "md", "code": code, "g": ctx.group})
                out.append(f'<div class="cell mdc" data-k="{len(ctx.cells) - 1}"></div>')
            elif lang == "diagram":
                out.append(diagrams.render(code))
            elif lang == "widget":
                name = flags[0] if flags else ""
                try:
                    params = json.loads(code) if code.strip() else {}
                except json.JSONDecodeError as e:
                    ctx.errors.append(f"{ctx.sec}: widget {name}: bad JSON: {e}")
                    params = {}
                cap = params.pop("caption", "")
                w = f'<div class="wdg" data-w="{html.escape(name)}" data-p="{html.escape(json.dumps(params))}"></div>'
                fm = re.match(r"^Figure (\d+\.\d+)", cap)
                if fm:
                    ctx.anchors["fig:" + fm.group(1)] = "fig-" + fm.group(1)
                fid = f' id="fig-{fm.group(1)}"' if fm else ""
                out.append(f'<figure class="wfig"{fid}>{w}' + (f"<figcaption>{inl(cap)}</figcaption>" if cap else "") + "</figure>")
            else:
                body = highlight_py(code) if lang in ("python", "py") else html.escape(code, quote=False)
                label = {"python": "Python", "py": "Python", "output": "Output", "text": "",
                         "markdown": "Markdown", "md": "Markdown", "latex": "LaTeX", "bash": "Shell"}.get(lang, lang)
                cls = "out" if lang == "output" else lang
                lab = f'<span class="code-lab">{label}</span>' if label else ""
                out.append(f'<pre class="code code-{cls}">{lab}<code>{body}</code></pre>')
        elif b[0] == "dmath":
            out.append(f'<div class="dmath">{html.escape(b[1], quote=False)}</div>')
        elif b[0] == "table":
            rows = [r for r in b[1] if not re.fullmatch(r"\|?[\s:|-]+\|?", r)]
            cells = [split_row(r) for r in rows]
            head = "".join(f"<th>{inl(c)}</th>" for c in cells[0])
            body = "".join("<tr>" + "".join(f"<td>{inl(c)}</td>" for c in r) + "</tr>" for r in cells[1:])
            out.append(f'<div class="tbl"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>')
        else:
            items = "".join(f"<li>{inl(x)}</li>" for x in b[1])
            out.append(f"<{b[0]}>{items}</{b[0]}>")
        k += 1
    return "".join(out)


def split_parts(body, seps):
    """Split box lines at '--- name' separator lines (outside code fences)."""
    parts, cur, name, fence = {}, [], "", False
    for line in body:
        if line.strip().startswith("```"):
            fence = not fence
        m = re.match(r"^---\s*(\w*)\s*$", line.strip()) if not fence else None
        if m and (m.group(1) or seps[0]) in seps:
            parts[name] = cur
            cur, name = [], m.group(1) or seps[0]
            continue
        cur.append(line)
    parts[name] = cur
    return parts


def render_box(kind, rest, body, ctx, R):
    if kind in BOXES:
        label = BOXES[kind]
        num, title = "", rest
        if kind in NUMBERED:
            m = re.match(r"^(\d+\.\d+)\s*(.*)$", rest)
            if not m and ctx.course:
                pass
            elif not m:
                ctx.errors.append(f"{ctx.sec}: :::{kind} needs a number")
            else:
                num, title = m.group(1), m.group(2)
        aid = f' id="b-{num}"' if num else ""
        if num:
            ctx.anchors["box:" + num] = "b-" + num
        if num:
            head = f'<span class="bx-k">{label} {num}</span>' + (f' <span class="bx-t">({inl(title)})</span>' if title else "")
        else:
            if kind == "note":
                head = f'<span class="bx-k">{inl(title) if title else label}</span>'
            else:
                head = f'<span class="bx-k">{label}</span>' + (f' <span class="bx-t">({inl(title)})</span>' if title else "")
        if kind == "example":
            parts = split_parts(body, ["solution"])
            main = R("\n".join(parts.get("", [])))
            sol = parts.get("solution")
            extra = ""
            if sol is not None:
                extra = (f'<div class="rv"><button class="btn btn-sm rv-btn" data-act="rv">Show solution</button>'
                         f'<div class="rv-body" hidden><div class="rv-lab">Solution</div>{R(chr(10).join(sol))}</div></div>')
            return f'<div class="bx bx-{kind}"{aid}><div class="bx-h">{head}</div><div class="bx-b">{main}{extra}</div></div>'
        return f'<div class="bx bx-{kind}"{aid}><div class="bx-h">{head}</div><div class="bx-b">{R(chr(10).join(body))}</div></div>'
    if kind in ("idea", "math", "try"):
        label = {"idea": "The idea", "math": "The math you need", "try": "Your turn"}[kind]
        head = f'<span class="bx-k">{label}</span>' + (f' <span class="bx-t">{inl(rest)}</span>' if rest else "")
        return f'<div class="bx bx-{kind}"><div class="bx-h">{head}</div><div class="bx-b">{R(chr(10).join(body))}</div></div>'
    if kind in ("deeper", "solution"):
        lab, hint = ("Go deeper", "optional") if kind == "deeper" else ("Solution", "open it after you try")
        return (f'<details class="deeper dp-{kind}"><summary><span class="bx-k">{lab}</span>'
                f'{f" <span class=bx-t>{inl(rest)}</span>" if rest else ""}<span class="dp-hint">{hint}</span></summary>'
                f'<div class="bx-b">{R(chr(10).join(body))}</div></details>')
    if kind == "colab":
        m = re.match(r"^([\w-]+\.ipynb)\s*(.*)$", rest)
        if not m:
            ctx.errors.append(f"{ctx.sec}: :::colab needs 'file.ipynb Title'")
            return ""
        ctx.colab.append(m.group(1))
        return (f'<div class="bx bx-colab"><div class="bx-h"><span class="bx-k">Colab notebook</span> <span class="bx-t">{inl(m.group(2))}</span></div>'
                f'<div class="bx-b">{R(chr(10).join(body))}<div class="colab-row"><a class="btn btn-sm btn-primary" href="colab/{m.group(1)}" download>Download {m.group(1)}</a>'
                f'<a class="btn btn-sm" href="https://colab.research.google.com/" target="_blank" rel="noopener">Open Colab</a>'
                f'<span class="muted small">In Colab: File, Upload notebook. Then Runtime, Change runtime type, GPU.</span></div></div></div>')
    if kind == "proof":
        inner = R("\n".join(body))
        inner = re.sub(r"^<p>", '<p><span class="pf-h">Proof.</span> ', inner, count=1) if inner.startswith("<p>") else '<span class="pf-h">Proof.</span>' + inner
        return f'<div class="proof">{inner}<span class="qed">∎</span></div>'
    if kind == "start":
        return f'<div class="bx bx-start">{R(chr(10).join(body))}</div>'
    if kind == "remember":
        return f'<div class="bx bx-remember">{R(chr(10).join(body))}</div>'
    if kind == "notebook":
        ctx.ngroups += 1
        prev, ctx.group = ctx.group, ctx.ngroups
        inner = R("\n".join(body))
        g = ctx.group
        ctx.group = prev
        return (f'<div class="nb" data-g="{g}"><div class="nb-h"><span class="nb-k">Notebook</span>'
                f'<span class="nb-sub">its own Python session: cells run only when you run them</span>'
                f'<button class="btn btn-sm btn-ghost" data-act="nb-restart" data-g="{g}">Restart session</button></div>{inner}</div>')
    if kind in ("quiz", "check"):
        parts = split_parts(body, ["explain"])
        q_lines, choices, num = [], [], None
        for line in parts.get("", []):
            c = CHOICE.match(line)
            n = NUM.match(line.strip())
            if c:
                choices.append({"ok": c.group(1) == "x", "t": c.group(2)})
            elif n:
                num = n
            elif choices and line.startswith("  "):
                choices[-1]["t"] += " " + line.strip()
            else:
                q_lines.append(line)
        exp = "\n".join(parts.get("explain", [])).strip()
        rec = {"label": rest, "kind": kind, "q": R("\n".join(q_lines)), "exp": R(exp) if exp else ""}
        if num:
            txt = num.group(1)
            dec = len(txt.split(".")[1]) if "." in txt else 0
            tol = float(num.group(2)) if num.group(2) else (0.499 * 10 ** -dec if dec else 0)
            rec.update(t="num", ans=float(txt), tol=tol, dp=dec)
        else:
            if not (2 <= len(choices) <= 6) or sum(c["ok"] for c in choices) != 1:
                ctx.errors.append(f"{ctx.sec}: :::{kind} {rest} needs 2-6 choices with one correct (or ?num)")
            rec.update(t="pick", choices=[inl(c["t"]) for c in choices],
                       correct=next((i for i, c in enumerate(choices) if c["ok"]), 0))
        ctx.qz.append(rec)
        aid = f' id="q-{rest}"' if kind == "quiz" and rest else ""
        return f'<div class="qz"{aid} data-q="{len(ctx.qz) - 1}"></div>'
    if kind == "problem":
        m = re.match(r"^(\d+\.\d+)\s+([1-4])\s+(.*)$", rest)
        if not m:
            ctx.errors.append(f"{ctx.sec}: :::problem needs 'N.M stars title'")
            return ""
        num, stars, title = m.group(1), int(m.group(2)), m.group(3)
        ctx.anchors["prob:" + num] = "p-" + num
        parts = split_parts(body, ["hint", "solution"])
        st = "★" * stars + "☆" * (4 - stars)
        rv = ""
        for key, lab in (("hint", "Hint"), ("solution", "Solution")):
            if key in parts:
                rv += (f'<div class="rv"><button class="btn btn-sm{" btn-ghost" if key == "hint" else ""} rv-btn" data-act="rv">Show {lab.lower()}</button>'
                       f'<div class="rv-body rv-{key}" hidden><div class="rv-lab">{lab}</div>{R(chr(10).join(parts[key]))}</div></div>')
            else:
                ctx.errors.append(f"{ctx.sec}: problem {num} has no {key}")
        return (f'<div class="bx bx-problem" id="p-{num}"><div class="bx-h"><span class="bx-k">Problem {num}</span>'
                f'<span class="stars" title="Difficulty {stars} of 4">{st}</span> <span class="bx-t">{inl(title)}</span></div>'
                f'<div class="bx-b">{R(chr(10).join(parts.get("", [])))}<div class="rv-row">{rv}</div></div></div>')
    ctx.errors.append(f"{ctx.sec}: unknown box :::{kind}")
    return ""


def render_body(lines, ctx, highlight_py, diagrams):
    out, buf, fence = [], [], False
    R = lambda t: md(t, ctx, highlight_py, diagrams) if t.strip() else ""  # noqa: E731
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.strip().startswith("```"):
            fence = not fence
        if not fence and line.startswith(":::") and line.strip() != ":::":
            out.append(R("\n".join(buf)))
            buf = []
            head = line[3:].strip().split(None, 1)
            kind, rest = head[0], head[1] if len(head) > 1 else ""
            body, depth, f2 = [], 0, False
            i += 1
            while i < len(lines):
                l = lines[i]
                if l.strip().startswith("```"):
                    f2 = not f2
                if not f2 and l.strip() == ":::":
                    if depth == 0:
                        break
                    depth -= 1
                elif not f2 and l.startswith(":::"):
                    depth += 1
                body.append(l)
                i += 1
            else:
                ctx.errors.append(f"{ctx.sec}: unclosed :::{kind}")
            out.append(render_box(kind, rest, body, ctx, lambda t: render_body(t.split("\n"), ctx, highlight_py, diagrams)
                                  if ":::" in t else R(t)))
            i += 1
            continue
        if fence or not line.startswith(":::"):
            buf.append(line)
        i += 1
    out.append(R("\n".join(buf)))
    return "".join(out)


def words(text):
    t = re.sub(r"```.*?```", " ", text, flags=re.S)
    t = re.sub(r"\$\$.*?\$\$|\$[^$]*\$", " x ", t, flags=re.S)
    return len(re.findall(r"[A-Za-z]+", t))


def parse_chapter(path, highlight_py, diagrams):
    ch = int(re.search(r"ch(\d+)", path.name).group(1))
    errors, secs, intro = [], [], None
    cur = None
    text = path.read_text(encoding="utf-8")
    for n, line in enumerate(text.split("\n"), 1):
        if re.search(r"[\x00-\x08\x0b-\x1f\x7f]", line):
            errors.append(f"{path.name}:{n}: control character in the source (a mangled backslash escape?)")
    for raw in text.split("\n"):
        m = re.match(r"^@(intro|sec)\b\s*(.*)$", raw)
        if m:
            if m.group(1) == "intro":
                cur = intro = {"lines": []}
            else:
                sm = re.match(r"^(\d+\.\d+)\s+(.+)$", m.group(2).strip())
                if not sm:
                    errors.append(f"{path.name}: bad @sec line {raw!r}")
                    continue
                cur = {"id": sm.group(1), "title": sm.group(2), "lines": []}
                secs.append(cur)
            continue
        if cur is not None:
            cur["lines"].append(raw.rstrip())
    out_secs, anchors = [], {}
    for s in secs:
        ctx = Ctx(ch, s["id"])
        ctx.anchors["sec:" + s["id"]] = ""
        body = render_body(s["lines"], ctx, highlight_py, diagrams)
        for m in re.finditer(r'<figcaption>\s*(?:<[^>]+>)*\s*Figure (\d+\.\d+)', body):
            ctx.anchors["fig:" + m.group(1)] = "fig-" + m.group(1)
        body = re.sub(r'<figure class="dg">(\s*(?:(?!</figure>).)*?<figcaption>\s*(?:<[^>]+>)*\s*Figure (\d+\.\d+))',
                      r'<figure class="dg" id="fig-\2">\1', body, flags=re.S)
        errors += ctx.errors
        for key, aid in ctx.anchors.items():
            if key in anchors and key != "sec:" + s["id"]:
                errors.append(f"{path.name}: duplicate anchor {key}")
            anchors[key] = (s["id"], aid)
        out_secs.append({"id": s["id"], "title": s["title"], "html": body, "cells": ctx.cells, "qz": ctx.qz,
                         "subs": ctx.subs, "words": words("\n".join(s["lines"]))})
    intro_html = ""
    if intro:
        ctx = Ctx(ch, f"{ch}.0")
        intro_html = render_body(intro["lines"], ctx, highlight_py, diagrams)
        errors += ctx.errors
    return ch, {"intro": intro_html, "secs": out_secs}, anchors, errors


def resolve(s, anchors, learn_chs, read_secs):
    def rep(m):
        key, text = m.group(1), m.group(2)
        kind, _, num = key.partition(":")
        href = None
        if kind == "ch":
            if num in learn_chs:
                href = f"#/learn/{num}"
        elif key in anchors:
            sec, aid = anchors[key]
            href = f"#/learn/read/{sec}" + (f"?at={aid}" if aid else "")
        elif kind in ("sec", "sub"):
            sec = ".".join(num.split(".")[:2])
            ch = num.split(".")[0]
            if sec in read_secs:
                href = f"#/learn/read/{sec}"
            elif ch in learn_chs:
                href = f"#/learn/{ch}"
        return f'<a class="xref" href="{href}">{text}</a>' if href else text

    return re.sub("\x01([^\x03]*)\x03([^\x02]*)\x02", rep, s)


ANCHORS, READ_SECS = {}, set()  # filled by build(); the course build links to book sections with them
PLOT = re.compile(r"\b(plt|sns)\.|matplotlib")


def render_figures(chapters, out_dir, errors):
    """Run the cells of pages that draw figures (with local Python) and save the figures as PNGs,
    so a page shows each figure before the reader runs anything. Cached by the code that leads up
    to each figure."""
    import base64
    img_dir = out_dir / "img"
    harness = None
    for ch, data in chapters.items():
        for s in data["secs"]:
            groups = {}
            for k, c in enumerate(s["cells"]):
                if c["t"] == "py" and not c["norun"]:
                    groups.setdefault(("f", k) if c["fresh"] else c["g"], []).append(k)
            for g, ks in groups.items():
                if not any(PLOT.search(s["cells"][k]["code"]) for k in ks):
                    continue
                names, prefix = {}, ""
                for k in ks:
                    prefix += s["cells"][k]["code"] + "\n#--\n"
                    names[k] = hashlib.md5(prefix.encode()).hexdigest()[:12] + ".png"
                todo = [k for k in ks if PLOT.search(s["cells"][k]["code"]) and not (img_dir / names[k]).exists()]
                if todo:
                    if harness is None:
                        harness = {}
                        exec((out_dir.parent.parent / "assets" / "harness.py").read_text(), harness)
                    res = json.loads(harness["_cells"](json.dumps([s["cells"][k]["code"] for k in ks]), f"build:{s['id']}#{g}", True))
                    img_dir.mkdir(parents=True, exist_ok=True)
                    for k, r in zip(ks, res):
                        if r["err"]:
                            errors.append(f"read: {s['id']} cell {k} raised while drawing figures: {r['err']}")
                        if r["imgs"] and k in todo:
                            (img_dir / names[k]).write_bytes(base64.b64decode(r["imgs"][0]))
                for k in ks:
                    if (img_dir / names[k]).exists():
                        s["cells"][k]["img"] = f"data/{out_dir.name}/img/{names[k]}"


def build(content, out_dir, learn_chs, highlight_py, diagrams):
    chapters, anchors, errors = {}, {}, []
    for path in sorted((content / "read").glob("ch*.txt"), key=lambda p: int(re.search(r"\d+", p.name).group())):
        try:
            ch, data, anc, errs = parse_chapter(path, highlight_py, diagrams)
        except Exception as e:  # diagram code errors
            errors.append(f"read/{path.name}: {type(e).__name__}: {e}")
            continue
        errors += [f"read/{e}" for e in errs]
        chapters[ch] = data
        anchors.update(anc)
    render_figures(chapters, out_dir, errors)
    read_secs = {s["id"] for d in chapters.values() for s in d["secs"]}
    toc, vers = {}, {}
    out_dir.mkdir(parents=True, exist_ok=True)
    for ch, data in chapters.items():
        fix = lambda s: resolve(s, anchors, learn_chs, read_secs)  # noqa: E731
        data["intro"] = fix(data["intro"])
        for s in data["secs"]:
            s["html"] = fix(s["html"])
            for q in s["qz"]:
                q["q"], q["exp"] = fix(q["q"]), fix(q["exp"])
        toc[str(ch)] = [{"id": s["id"], "title": s["title"], "subs": s["subs"],
                         "mins": max(1, round(s["words"] / 140 + 0.5 * len(s["cells"]) + s["html"].count('class="wdg"') + 0.3 * s["html"].count('class="dmath"'))),
                         "cells": sum(c["t"] == "py" and not c["norun"] for c in s["cells"])}
                        for s in data["secs"]]
        for s in data["secs"]:
            del s["words"]
        payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        vers[str(ch)] = hashlib.md5(payload.encode()).hexdigest()[:8]
        (out_dir / f"ch{ch}.js").write_text(f'(window.AIO_READ = window.AIO_READ || {{}})["{ch}"] = {payload};\n', encoding="utf-8")
    global ANCHORS, READ_SECS
    ANCHORS, READ_SECS = anchors, read_secs
    left = [s for d in chapters.values() for s in d["secs"] if "\x01" in s["html"]]
    if left:
        errors.append("read: unresolved reference markers")
    return toc, vers, errors
