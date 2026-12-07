"""Check the olympiad problems with local Python.

For every problem: each @verify block (run after the setup) must print the keyed answer; each code or
open part's @ref must pass its tests and obey its rules, and its @starter must not pass. Code parts run
after the setup and the reference code of the earlier code parts, as in the browser.

    python3 tools/check_problems.py            all problems
    python3 tools/check_problems.py emb-lowrank one problem (ids or prefixes)
"""
import contextlib
import io
import json
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "docs" / "assets"))
import build  # noqa: E402
import harness  # noqa: E402
import probbuild  # noqa: E402


def run_print(src):
    ns = {"__name__": "__main__"}
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec(compile(src, "<verify>", "exec"), ns)
    return buf.getvalue()


def main():
    want = [a for a in sys.argv[1:] if not a.startswith("-")]
    probs, errors = probbuild.build(build.CONTENT, None, build.md, build.highlight_py, write=False)
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    bad = 0
    for p in probs:
        if want and not any(p["id"].startswith(w) for w in want):
            continue
        prelude = (p["hidden"] + "\n" + p["setup"]) if p["hidden"] else p["setup"]
        for q in p["parts"]:
            tag = f"{p['id']}/{q['label']}"
            t0 = time.time()
            if q["type"] in ("mcq", "fill", "num", "text"):
                try:
                    out = run_print(prelude + "\n" + q["verify"]).strip().split("\n")[-1].strip()
                except Exception as e:  # noqa: BLE001
                    print(f"FAIL {tag:28} verify raised {type(e).__name__}: {e}")
                    bad += 1
                    continue
                key = "ABCDE"[q["answer"]] if q["type"] == "mcq" else str(q["answer"])
                if q["type"] == "num":
                    try:
                        ok = abs(float(out) - q["answer"]) <= q["tol"] + 1e-9
                    except ValueError:
                        ok = False
                elif q["type"] == "text":
                    ok = " ".join(out.split()).lower() == " ".join(key.split()).lower()
                else:
                    ok = out == key or (q["type"] == "fill" and out.lstrip("0") == key.lstrip("0"))
                print(f"{'ok  ' if ok else 'FAIL'} {tag:28} answer {key}  verify printed {out}")
                bad += not ok
            elif q["type"] in ("code", "open"):
                tests = json.dumps(q["tests"])
                forbid = json.dumps(q["forbid"])
                r = json.loads(harness._run(q["ref"], tests, True, prelude, forbid))
                rok = r["error"] is None and r["tests"] and all(t[1] for t in r["tests"])
                s = json.loads(harness._run(q["starter"], tests, True, prelude, forbid))
                sfail = s["error"] is not None or not s["tests"] or not all(t[1] for t in s["tests"])
                sc = "".join(f"  {x[0]}={x[1]:.4f} (full {x[3]})" for x in r.get("scores", []))
                msg = "" if rok else "  " + (r["error"] or "; ".join(f"{t[0]}: {t[2]}" for t in r["tests"] if not t[1]))
                print(f"{'ok  ' if rok and sfail else 'FAIL'} {tag:28} ref {'passes' if rok else 'FAILS'} ({len(q['tests'])} tests)"
                      f"  starter {'fails' if sfail else 'PASSES'}{sc}  {time.time() - t0:.1f}s{msg}")
                bad += not (rok and sfail)
                prelude = prelude + "\n" + q["ref"]
            else:
                print(f"ok   {tag:28} free (self-graded)")
    print(f"problems: {bad}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
