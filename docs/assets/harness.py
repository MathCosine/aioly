# Runs a coding exercise: the user's code, then (optionally) the tests.
# Used by assets/py-worker.js in the browser and by tools/check_code.py locally.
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


def _run(code, tests_json, do_tests):
    ns = {"__name__": "__main__"}
    out = {"error": None, "tests": []}
    try:
        exec(compile(code, "<your code>", "exec"), ns)
    except BaseException as e:  # noqa: BLE001 - report anything the user's code raises
        out["error"] = _fmt(e)
        return json.dumps(out)
    if do_tests:
        ns["check"] = check
        for name, src in json.loads(tests_json):
            try:
                exec(compile(src, "<test>", "exec"), ns)
                out["tests"].append([name, True, ""])
            except AssertionError as e:
                out["tests"].append([name, False, str(e) or "assertion failed"])
            except BaseException as e:  # noqa: BLE001
                out["tests"].append([name, False, _fmt(e)])
    return json.dumps(out)
