# Runs a coding exercise: the user's code, then (optionally) the tests.
# Used by assets/py-worker.js in the browser and by tools/check_code.py locally.
import ast
import contextlib
import io
import json
import traceback
import warnings

# pandas 2.2 in the browser warns about a missing optional dependency on import.
warnings.filterwarnings("ignore", message=r"\s*Pyarrow", category=DeprecationWarning)


def _short(v, n=160):
    s = repr(v)
    return s if len(s) <= n else s[:n] + " ..."


def _eq(got, want, tol):
    try:
        import numpy as np
        if isinstance(got, np.ndarray) or isinstance(want, np.ndarray):
            try:
                g = np.asarray(got, dtype=float)
                w = np.asarray(want, dtype=float)
            except (TypeError, ValueError):
                return False
            return g.shape == w.shape and bool(np.allclose(g, w, atol=tol, rtol=tol))
    except ImportError:
        pass
    if isinstance(want, bool) or isinstance(got, bool):
        return got == want
    if isinstance(want, float) or isinstance(got, float):
        try:
            return abs(float(got) - float(want)) <= tol * max(1.0, abs(float(want)))
        except (TypeError, ValueError):
            return False
    if isinstance(want, (list, tuple)) and isinstance(got, (list, tuple)):
        return len(got) == len(want) and all(_eq(a, b, tol) for a, b in zip(got, want))
    return got == want


def check(got, want, label="result", tol=1e-6):
    """Compare a result with the expected value (arrays and floats with a tolerance)."""
    if not _eq(got, want, tol):
        try:
            import numpy as np
            if isinstance(want, np.ndarray) and not isinstance(got, np.ndarray):
                raise AssertionError(f"{label}: expected a NumPy array of shape {want.shape}, got {_short(got)}")
            if isinstance(want, np.ndarray) and got.shape != want.shape:
                raise AssertionError(f"{label}: shape is {got.shape}, expected {want.shape}")
        except ImportError:
            pass
        raise AssertionError(f"{label}: got {_short(got)}, expected {_short(want)}")


def _fmt(e):
    if isinstance(e, SyntaxError) and e.filename == "<your code>":
        msg = f"Line {e.lineno}: SyntaxError: {e.msg}"
        if e.text:
            msg += "\n    " + e.text.rstrip()
        return msg
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<your code>"]
    where = ""
    if frames:
        f = frames[-1]
        where = f"Line {f.lineno}" + (f", in {f.name}" if f.name != "<module>" else "") + ": "
    return f"{where}{type(e).__name__}: {e}"


# ---- rules for constrained tasks ("no loops", "no @", ...), checked on the syntax tree before running
_RULES = {
    "loops": "loops (for, while, comprehensions, map, np.vectorize)",
    "matmul": "matrix products (@, dot, matmul, einsum, tensordot, inner)",
    "transpose": ".T or transpose",
    "linalg": "np.linalg",
    "imports": "extra imports",
    "compare": "comparisons, if, or position-selecting functions (argmax, where, sort, max, ...)",
}
_SELECT = {"argmax", "argmin", "where", "nonzero", "argwhere", "flatnonzero", "sort", "argsort", "searchsorted",
           "max", "min", "amax", "amin", "maximum", "minimum", "fmax", "fmin", "clip", "sign", "heaviside",
           "round", "rint", "floor", "ceil", "trunc", "fix", "unique", "nanmax", "nanmin", "select", "piecewise",
           "greater", "less", "equal", "not_equal", "greater_equal", "less_equal", "isclose", "allclose", "count_nonzero",
           "logical_and", "logical_or", "logical_not", "logical_xor", "any", "all", "lexsort", "partition", "argpartition"}


def _rule_name(r):
    if r.startswith("calls:"):
        return ", ".join(r[6:].split(","))
    return _RULES.get(r, r)


def _rule_breaks(code, forbid, allow_imports=("numpy",)):
    """Return a list of 'Line n: ...' messages for every forbidden construct in the code."""
    try:
        tree = ast.parse(code, "<your code>", "exec")
    except SyntaxError:
        return []  # the run reports the syntax error itself
    bad = []

    def add(node, what):
        bad.append(f"Line {getattr(node, 'lineno', '?')}: {what}")

    loops = (ast.For, ast.AsyncFor, ast.While, ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)
    loop_calls = {"map", "filter", "vectorize", "apply_along_axis", "frompyfunc", "fromiter", "reduce"}
    mm_calls = {"dot", "matmul", "einsum", "tensordot", "inner", "vdot", "multi_dot"}
    banned = {n for r in forbid if r.startswith("calls:") for n in r[6:].split(",") if n}
    for node in ast.walk(tree):
        if banned and isinstance(node, (ast.Attribute, ast.Name)):
            name = node.attr if isinstance(node, ast.Attribute) else node.id
            if name in banned:
                add(node, f"uses {name}")
        if "compare" in forbid:
            if isinstance(node, ast.Compare):
                add(node, "uses a comparison")
            elif isinstance(node, (ast.If, ast.IfExp)):
                add(node, "uses if")
            elif isinstance(node, ast.Attribute) and node.attr in _SELECT:
                add(node, f"uses {node.attr}")
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in ("max", "min", "sorted", "round", "any", "all"):
                add(node, f"uses {node.func.id}")
        if "loops" in forbid:
            if isinstance(node, loops):
                add(node, "uses a loop (" + type(node).__name__.replace("Comp", " comprehension").replace("GeneratorExp", "generator") + ")")
            elif isinstance(node, ast.Call):
                f = node.func
                name = f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else ""
                if name in loop_calls:
                    add(node, f"calls {name}, which loops for you")
        if "matmul" in forbid:
            if isinstance(node, (ast.BinOp, ast.AugAssign)) and isinstance(node.op, ast.MatMult):
                add(node, "uses @")
            elif isinstance(node, ast.Attribute) and node.attr in mm_calls:
                add(node, f"uses {node.attr}")
        if "transpose" in forbid and isinstance(node, ast.Attribute) and node.attr in ("T", "transpose", "mT", "swapaxes", "moveaxis"):
            add(node, f"uses .{node.attr}")
        if "linalg" in forbid:
            if isinstance(node, ast.Attribute) and node.attr == "linalg":
                add(node, "uses np.linalg")
            elif isinstance(node, (ast.Import, ast.ImportFrom)):
                names = [a.name for a in node.names] + ([node.module] if isinstance(node, ast.ImportFrom) and node.module else [])
                if any("linalg" in n for n in names):
                    add(node, "imports linalg")
        if "imports" in forbid and isinstance(node, (ast.Import, ast.ImportFrom)):
            mods = [a.name for a in node.names] if isinstance(node, ast.Import) else [node.module or ""]
            for m in mods:
                if m.split(".")[0] not in allow_imports or (m != m.split(".")[0] and "linalg" in m):
                    add(node, f"imports {m}")
    line = lambda m: int(m[5:m.index(":")]) if m[5:m.index(":")].isdigit() else 0  # noqa: E731
    return sorted(dict.fromkeys(bad), key=line)


def _run(code, tests_json, do_tests, prelude="", forbid_json="[]"):
    ns = {"__name__": "__main__"}
    out = {"error": None, "tests": [], "scores": []}
    forbid = json.loads(forbid_json or "[]")
    if prelude:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                exec(compile(prelude, "<setup>", "exec"), ns)
        except BaseException as e:  # noqa: BLE001
            out["error"] = f"The problem's setup code failed: {type(e).__name__}: {e}"
            return json.dumps(out)
    breaks = _rule_breaks(code, forbid) if forbid else []
    if breaks:
        out["tests"].append(["Rules: no " + ", no ".join(_rule_name(r) for r in forbid), False, "\n".join(breaks)])
        if do_tests:
            return json.dumps(out)
    try:
        exec(compile(code, "<your code>", "exec"), ns)
    except BaseException as e:  # noqa: BLE001 - report anything the user's code raises
        out["error"] = _fmt(e)
        return json.dumps(out)
    if do_tests:
        ns["check"] = check

        def report(value, zero, full, label="score"):
            """Open-ended tasks: map a metric linearly from `zero` (0 points) to `full` (all points)."""
            v = float(value)
            frac = 1.0 if v >= full else 0.0 if v <= zero else (v - zero) / (full - zero)
            out["scores"].append([label, v, zero, full, frac])
            if frac < 1.0:
                raise AssertionError(f"{label} = {v:.4f}: full marks from {full}, nothing at {zero} or below")

        ns["report"] = report
        for name, src in json.loads(tests_json):
            try:
                exec(compile(src, "<test>", "exec"), ns)
                out["tests"].append([name, True, ""])
            except AssertionError as e:
                out["tests"].append([name, False, str(e) or "assertion failed"])
            except BaseException as e:  # noqa: BLE001
                out["tests"].append([name, False, _fmt(e)])
    return json.dumps(out)


# ---- reading pages: notebook-style cells that share one namespace per session key
import ast  # noqa: E402
import contextlib  # noqa: E402
import io  # noqa: E402

_NS = {}
import os  # noqa: E402

os.environ.setdefault("MPLBACKEND", "Agg")      # draw figures off-screen; they are sent back as PNGs
warnings.filterwarnings("ignore", message=".*non-interactive.*")
warnings.filterwarnings("ignore", message=".*FigureCanvasAgg.*")


def _figures():
    """PNG images (base64) of the figures a cell left open, then close them."""
    import sys
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    import base64
    out = []
    for num in plt.get_fignums():
        buf = io.BytesIO()
        plt.figure(num).savefig(buf, format="png", dpi=110, bbox_inches="tight")
        out.append(base64.b64encode(buf.getvalue()).decode("ascii"))
    plt.close("all")
    return out


def _fmt_cell(e):
    if isinstance(e, SyntaxError) and e.filename == "<cell>":
        msg = f"Line {e.lineno}: SyntaxError: {e.msg}"
        if e.text:
            msg += "\n    " + e.text.rstrip()
        return msg
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename == "<cell>"]
    where = f"Line {frames[-1].lineno}: " if frames else ""
    return f"{where}{type(e).__name__}: {e}"


def _fresh_session():
    """Undo module-level state a previous page may have changed, like a new kernel would."""
    import sys
    np = sys.modules.get("numpy")
    if np is not None:
        np.set_printoptions(precision=8, threshold=1000, edgeitems=3, linewidth=75, suppress=False,
                            nanstr="nan", infstr="inf", formatter=None, sign="-", floatmode="maxprec")
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is not None:
        plt.close("all")


def _cells(cells_json, key, reset):
    if reset or key not in _NS:
        _NS[key] = {"__name__": "__main__"}
        _fresh_session()
    ns = _NS[key]
    res = []
    for src in json.loads(cells_json):
        buf = io.StringIO()
        err = None
        try:
            with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                tree = ast.parse(src, "<cell>", "exec")
                last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
                exec(compile(tree, "<cell>", "exec"), ns)
                if last is not None:
                    val = eval(compile(ast.Expression(last.value), "<cell>", "eval"), ns)
                    if val is not None:
                        print(repr(val))
        except BaseException as e:  # noqa: BLE001 - show whatever the cell raises
            err = _fmt_cell(e)
        try:
            imgs = _figures()
        except Exception as e:  # noqa: BLE001
            imgs = []
            err = err or f"Could not draw the figure: {e}"
        res.append({"out": buf.getvalue()[:20000], "err": err, "imgs": imgs})
        if err:
            break
    return json.dumps(res)
