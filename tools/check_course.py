"""Run every Python cell of the course lessons with local Python, in page order, one session per
lesson (a cell flagged `fresh` gets its own session, and cells in a :::notebook box share theirs).
A cell may raise only if it is flagged `nocheck` (for example a lesson that shows an error on purpose).

    python3 tools/check_course.py          all lessons
    python3 tools/check_course.py I1 T2.3  units or lessons (prefixes)
"""
import json
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build  # noqa: E402
import coursebuild  # noqa: E402
import readbuild  # noqa: E402


def main():
    want = [a for a in sys.argv[1:] if not a.startswith("-")]
    harness = {}
    exec((ROOT / "docs" / "assets" / "harness.py").read_text(), harness)
    bad = 0
    for path in sorted((build.CONTENT / "course").glob("*.txt")):
        unit, errs = coursebuild.parse_unit(path)
        for les in unit["lessons"]:
            if want and not any(les["id"].startswith(w) for w in want):
                continue
            ctx = readbuild.Ctx(unit["id"], les["id"])
            ctx.course = True
            readbuild.render_body(les["lines"], ctx, build.highlight_py, build.diagrams)
            groups = {}
            for k, c in enumerate(ctx.cells):
                if c["t"] == "py" and not c["norun"]:
                    groups.setdefault(("f", k) if c["fresh"] else c["g"], []).append(k)
            t0 = time.time()
            msgs = []
            for g, ks in groups.items():
                res = json.loads(harness["_cells"](json.dumps([ctx.cells[k]["code"] for k in ks]), f"check:{les['id']}#{g}", True))
                for k, r in zip(ks, res):
                    if r["err"] and not ctx.cells[k]["nc"]:
                        msgs.append(f"cell {k}: {r['err'].strip().splitlines()[-1]}")
                    if not r["err"] and ctx.cells[k]["nc"] and "Error" not in r.get("out", ""):
                        pass
            n = sum(len(v) for v in groups.values())
            print(f"{'ok  ' if not msgs else 'FAIL'} {les['id']:7} {n:2} cells  {time.time() - t0:.1f}s  " + "; ".join(msgs))
            bad += bool(msgs)
    print(f"lessons failing: {bad}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
