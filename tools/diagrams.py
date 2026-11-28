"""Tiny SVG diagram helpers for the Learn pages.

A ```diagram fenced block in a learn source is Python that calls these helpers
and passes the result to emit(). Colours come from CSS classes (see .dg rules in
app.css), so diagrams follow the light/dark theme.

    p = Plot(xlim=(0, 5), ylim=(0, 12), xlabel="x", ylabel="y")
    p.points([(0, 3), (1, 6)])
    p.curve(lambda x: 3 + 2 * x)
    emit(p, "Least-squares line")
"""
import html
import math

FONT_W = 6.6  # rough width of one 12px character, for layout only


def _f(v):
    return f"{v:.1f}".rstrip("0").rstrip(".")


def _t(s):
    return html.escape(str(s), quote=False)


def nice_ticks(lo, hi, n=5):
    span = hi - lo
    if span <= 0:
        return [lo]
    raw = span / n
    mag = 10 ** math.floor(math.log10(raw))
    step = min((m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw), default=mag * 10)
    start = math.ceil(lo / step - 1e-9) * step
    out, v = [], start
    while v <= hi + 1e-9:
        out.append(round(v, 10))
        v += step
    return out


def _fmt_tick(v):
    if abs(v - round(v)) < 1e-9:
        return str(int(round(v)))
    return f"{v:g}"


class Plot:
    def __init__(self, xlim, ylim, w=480, h=290, xlabel="", ylabel="", xticks=None, yticks=None,
                 grid=True, axes=True, pad=(40, 14, 16, 34), equal=False):
        self.x0, self.x1 = xlim
        self.y0, self.y1 = ylim
        self.w, self.h = w, h
        self.pl, self.pt, self.pr, self.pb = pad
        if equal:
            sx = (w - self.pl - self.pr) / (self.x1 - self.x0)
            sy = (h - self.pt - self.pb) / (self.y1 - self.y0)
            s = min(sx, sy)
            self.w = self.pl + self.pr + s * (self.x1 - self.x0)
            self.h = self.pt + self.pb + s * (self.y1 - self.y0)
        self.items = []
        self.labels = []
        self.xticks = nice_ticks(self.x0, self.x1) if xticks is None else xticks
        self.yticks = nice_ticks(self.y0, self.y1) if yticks is None else yticks
        self.xlabel, self.ylabel = xlabel, ylabel
        self.grid, self.axes = grid, axes

    def X(self, x):
        return self.pl + (x - self.x0) / (self.x1 - self.x0) * (self.w - self.pl - self.pr)

    def Y(self, y):
        return self.h - self.pb - (y - self.y0) / (self.y1 - self.y0) * (self.h - self.pt - self.pb)

    def points(self, pts, cls="pt", r=4.2):
        for p in pts:
            self.items.append(f'<circle class="{cls}" cx="{_f(self.X(p[0]))}" cy="{_f(self.Y(p[1]))}" r="{r}"/>')
        return self

    def marks(self, pts, cls="mk", r=4.5):
        """Cross markers, e.g. for a second class or centroids."""
        for x, y in pts:
            cx, cy = self.X(x), self.Y(y)
            self.items.append(f'<path class="{cls}" d="M{_f(cx-r)} {_f(cy-r)}L{_f(cx+r)} {_f(cy+r)}M{_f(cx-r)} {_f(cy+r)}L{_f(cx+r)} {_f(cy-r)}"/>')
        return self

    def curve(self, f, cls="ln", xr=None, n=240):
        a, b = xr or (self.x0, self.x1)
        pts = []
        for i in range(n + 1):
            x = a + (b - a) * i / n
            try:
                y = f(x)
            except (ValueError, ZeroDivisionError, OverflowError):
                continue
            if y is None or not math.isfinite(y):
                continue
            y = max(min(y, self.y1 + 10 * (self.y1 - self.y0)), self.y0 - 10 * (self.y1 - self.y0))
            pts.append((x, y))
        return self.path(pts, cls)

    def path(self, pts, cls="ln", close=False):
        if not pts:
            return self
        d = "M" + "L".join(f"{_f(self.X(x))} {_f(self.Y(y))}" for x, y in pts) + ("Z" if close else "")
        self.items.append(f'<path class="{cls}" d="{d}"/>')
        return self

    def region(self, pts, cls="hl"):
        return self.path(pts, cls, close=True)

    def seg(self, p, q, cls="ln"):
        self.items.append(f'<line class="{cls}" x1="{_f(self.X(p[0]))}" y1="{_f(self.Y(p[1]))}" x2="{_f(self.X(q[0]))}" y2="{_f(self.Y(q[1]))}"/>')
        return self

    def arrow(self, p, q, cls="arr"):
        x1, y1, x2, y2 = self.X(p[0]), self.Y(p[1]), self.X(q[0]), self.Y(q[1])
        self.items.append(_arrow(x1, y1, x2, y2, cls))
        return self

    def vline(self, x, cls="lnd"):
        return self.seg((x, self.y0), (x, self.y1), cls)

    def hline(self, y, cls="lnd"):
        return self.seg((self.x0, y), (self.x1, y), cls)

    def text(self, x, y, s, cls="lab", anchor="start", dx=0, dy=0):
        self.labels.append(f'<text class="{cls}" x="{_f(self.X(x) + dx)}" y="{_f(self.Y(y) + dy)}" text-anchor="{anchor}">{_t(s)}</text>')
        return self

    def circle(self, c, r, cls="lnd"):
        """Circle of data radius r (assumes equal axis scales)."""
        rr = abs(self.X(c[0] + r) - self.X(c[0]))
        self.items.append(f'<circle class="{cls}" cx="{_f(self.X(c[0]))}" cy="{_f(self.Y(c[1]))}" r="{_f(rr)}"/>')
        return self

    def svg(self):
        w, h = self.w, self.h
        out = []
        cx0, cx1, cy0, cy1 = self.X(self.x0), self.X(self.x1), self.Y(self.y0), self.Y(self.y1)
        tick = lambda t: t if isinstance(t, tuple) else (t, _fmt_tick(t))
        xt, yt = [tick(t) for t in self.xticks], [tick(t) for t in self.yticks]
        if self.grid:
            for t, _ in xt:
                out.append(f'<line class="gr" x1="{_f(self.X(t))}" y1="{_f(cy0)}" x2="{_f(self.X(t))}" y2="{_f(cy1)}"/>')
            for t, _ in yt:
                out.append(f'<line class="gr" x1="{_f(cx0)}" y1="{_f(self.Y(t))}" x2="{_f(cx1)}" y2="{_f(self.Y(t))}"/>')
        if self.axes:
            out.append(f'<path class="ax" d="M{_f(cx0)} {_f(cy1)}V{_f(cy0)}H{_f(cx1)}"/>')
            for t, lab in xt:
                out.append(f'<text class="tk" x="{_f(self.X(t))}" y="{_f(cy0 + 15)}" text-anchor="middle">{_t(lab)}</text>')
            for t, lab in yt:
                out.append(f'<text class="tk" x="{_f(cx0 - 6)}" y="{_f(self.Y(t) + 4)}" text-anchor="end">{_t(lab)}</text>')
            if self.xlabel:
                out.append(f'<text class="lab" x="{_f(cx1)}" y="{_f(cy0 + 30)}" text-anchor="end">{_t(self.xlabel)}</text>')
            if self.ylabel:
                out.append(f'<text class="lab" x="{_f(cx0 + 6)}" y="{_f(cy1 + 4)}">{_t(self.ylabel)}</text>')
        clip = f'<clipPath id="CLIP"><rect x="{_f(cx0)}" y="{_f(cy1)}" width="{_f(cx1 - cx0)}" height="{_f(cy0 - cy1)}"/></clipPath>'
        body = "".join(self.items)
        return w, h, clip + "".join(out) + f'<g clip-path="url(#CLIP)">{body}</g>' + "".join(self.labels)


def _arrow(x1, y1, x2, y2, cls="arr", head=7):
    ang = math.atan2(y2 - y1, x2 - x1)
    bx, by = x2 - head * math.cos(ang), y2 - head * math.sin(ang)
    px, py = -math.sin(ang) * head * 0.45, math.cos(ang) * head * 0.45
    return (f'<g class="{cls}"><line x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(bx)}" y2="{_f(by)}"/>'
            f'<path d="M{_f(x2)} {_f(y2)}L{_f(bx + px)} {_f(by + py)}L{_f(bx - px)} {_f(by - py)}Z"/></g>')


class Matrix:
    """A grid of values. hl: {(r, c): cls} for highlighted cells."""

    def __init__(self, vals, hl=None, cell=34, label=None, fmt=None, box=None):
        self.vals = [list(r) for r in vals]
        self.hl = hl or {}
        self.cell = cell
        self.label = label
        self.fmt = fmt or (lambda v: _fmt_tick(v) if isinstance(v, (int, float)) else str(v))
        self.box = box  # (r0, c0, r1, c1) inclusive: outline a window
        self.rows, self.cols = len(self.vals), max(len(r) for r in self.vals)

    def size(self):
        return self.cols * self.cell, self.rows * self.cell + (20 if self.label else 0)

    def draw(self, x, y):
        c = self.cell
        out = []
        for i, row in enumerate(self.vals):
            for j, v in enumerate(row):
                cls = self.hl.get((i, j), "cell")
                out.append(f'<rect class="{cls}" x="{_f(x + j*c)}" y="{_f(y + i*c)}" width="{c}" height="{c}"/>')
                out.append(f'<text class="ctext" x="{_f(x + j*c + c/2)}" y="{_f(y + i*c + c/2 + 4.5)}" text-anchor="middle">{_t(self.fmt(v))}</text>')
        if self.box:
            r0, c0, r1, c1 = self.box
            out.append(f'<rect class="win" x="{_f(x + c0*c)}" y="{_f(y + r0*c)}" width="{(c1-c0+1)*c}" height="{(r1-r0+1)*c}" rx="3"/>')
        if self.label:
            out.append(f'<text class="lab" x="{_f(x + self.cols*c/2)}" y="{_f(y + self.rows*c + 16)}" text-anchor="middle">{_t(self.label)}</text>')
        return "".join(out)


def row(*items, gap=14):
    """Lay out Matrix objects and operator strings side by side."""
    parts, x, H = [], 0, 0
    sizes = [(it.size() if isinstance(it, Matrix) else (len(str(it)) * 10 + 8, 0)) for it in items]
    H = max(s[1] for s in sizes)
    for it, (w, h) in zip(items, sizes):
        if isinstance(it, Matrix):
            lab = 20 if it.label else 0
            top = (H - lab - (h - lab)) / 2 if H else 0
            top = (H - h) / 2
            parts.append(it.draw(x, top))
        else:
            mat_h = max((m.rows * m.cell for m in items if isinstance(m, Matrix)), default=H)
            parts.append(f'<text class="op" x="{_f(x + w/2)}" y="{_f(mat_h/2 + 6)}" text-anchor="middle">{_t(it)}</text>')
        x += w + gap
    return Raw(x - gap, H, "".join(parts))


class Raw:
    def __init__(self, w, h, body):
        self.w, self.h, self.body = w, h, body

    def svg(self):
        return self.w, self.h, self.body


class Graph:
    """Boxes or circles joined by arrows: computational graphs, networks, trees.

    nodes: {key: (x, y, label)} or (x, y, label, cls); cls 'node', 'nodehl', 'leaf'.
    Shape: circle when r is given, else a rounded box sized to the label.
    """

    def __init__(self, nodes, edges, w=None, h=None, r=None, box_h=30, arrows=True, label_at=0.5):
        self.nodes, self.edges = nodes, edges
        self.label_at = label_at
        self.r, self.bh, self.arrows = r, box_h, arrows
        xs = [v[0] for v in nodes.values()]
        ys = [v[1] for v in nodes.values()]
        self.w = w or max(xs) + 70
        self.h = h or max(ys) + 30

    def _half(self, key):
        v = self.nodes[key]
        if self.r:
            return self.r, self.r
        lines = str(v[2]).split("\n")
        return max(len(l) for l in lines) * FONT_W / 2 + 12, (self.bh + 15 * (len(lines) - 1)) / 2

    def _edge_end(self, a, b):
        (x1, y1), (x2, y2) = self.nodes[a][:2], self.nodes[b][:2]
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy) or 1

        def cut(key, sign):
            hw, hh = self._half(key)
            if self.r:
                return self.r
            tx = hw / abs(dx / L) if dx else 1e9
            ty = hh / abs(dy / L) if dy else 1e9
            return min(tx, ty) + 2
        s1, s2 = cut(a, 1), cut(b, -1)
        return (x1 + dx / L * s1, y1 + dy / L * s1, x2 - dx / L * s2, y2 - dy / L * s2)

    def svg(self):
        out = []
        for e in self.edges:
            a, b = e[0], e[1]
            lab = e[2] if len(e) > 2 else ""
            cls = e[3] if len(e) > 3 else "edge"
            x1, y1, x2, y2 = self._edge_end(a, b)
            out.append(_arrow(x1, y1, x2, y2, cls) if self.arrows else f'<line class="{cls}" x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(x2)}" y2="{_f(y2)}"/>')
            if lab:
                t = self.label_at
                mx, my = x1 + t * (x2 - x1), y1 + t * (y2 - y1)
                ang = math.atan2(y2 - y1, x2 - x1)
                ox, oy = -math.sin(ang) * 10, math.cos(ang) * 10
                if oy > 0:
                    ox, oy = -ox, -oy
                out.append(f'<text class="elab" x="{_f(mx + ox)}" y="{_f(my + oy + 3)}" text-anchor="middle">{_t(lab)}</text>')
        for key, v in self.nodes.items():
            x, y, label = v[0], v[1], v[2]
            cls = v[3] if len(v) > 3 else "node"
            hw, hh = self._half(key)
            if self.r:
                out.append(f'<circle class="{cls}" cx="{_f(x)}" cy="{_f(y)}" r="{self.r}"/>')
            else:
                out.append(f'<rect class="{cls}" x="{_f(x - hw)}" y="{_f(y - hh)}" width="{_f(2*hw)}" height="{_f(2*hh)}" rx="8"/>')
            lines = str(label).split("\n")
            for k, l in enumerate(lines):
                yy = y + 4.5 + (k - (len(lines) - 1) / 2) * 15
                out.append(f'<text class="ntext" x="{_f(x)}" y="{_f(yy)}" text-anchor="middle">{_t(l)}</text>')
        return self.w, self.h, "".join(out)


def side(*figs, gap=24):
    """Place several figures next to each other in one SVG."""
    parts, x, H = [], 0, max(f.svg()[1] for f in figs)
    for k, f in enumerate(figs):
        w, h, body = f.svg()
        body = body.replace("CLIP", f"CLIP{k}")
        parts.append(f'<g transform="translate({_f(x)},{_f((H - h) / 2)})">{body}</g>')
        x += w + gap
    return Raw(x - gap, H, "".join(parts))


_counter = [0]


def render(code):
    """Run a diagram block and return the <figure> HTML."""
    out = []

    def emit(fig, caption=""):
        out.append((fig, caption))

    ns = {"Plot": Plot, "Matrix": Matrix, "Graph": Graph, "row": row, "side": side, "Raw": Raw,
          "emit": emit, "math": math, "__name__": "diagram"}
    exec(compile(code, "<diagram>", "exec"), ns)
    if not out:
        raise ValueError("diagram block did not call emit()")
    html_parts = []
    for fig, caption in out:
        w, h, body = fig.svg()
        _counter[0] += 1
        body = body.replace("CLIP", f"c{_counter[0]}_")
        cap = f"<figcaption>{_t(caption)}</figcaption>" if caption else ""
        html_parts.append(f'<figure class="dg"><svg viewBox="-4 -4 {_f(w + 8)} {_f(h + 8)}" '
                          f'style="max-width:{_f(w + 8)}px" role="img" aria-label="{_t(caption or "diagram")}">'
                          f'{body}</svg>{cap}</figure>')
    return "".join(html_parts)
