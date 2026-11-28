#!/usr/bin/env python3
"""Run every coding exercise's reference solution (must pass all tests) and starter
(must fail at least one), using the same harness as the browser.

    python3 tools/check_code.py            # all chapters
    python3 tools/check_code.py 10 11      # some chapters
"""
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
HARNESS = (ROOT / "docs" / "assets" / "harness.py").read_text()

RUNNER = HARNESS + r'''
import sys, json
payload = json.loads(sys.stdin.read())
print(_run(payload["code"], json.dumps(payload["tests"]), True))
'''


def run(code, tests):
    p = subprocess.run([sys.executable, "-c", RUNNER], input=json.dumps({"code": code, "tests": tests}),
                       capture_output=True, text=True, timeout=60)
    last = [l for l in p.stdout.splitlines() if l.startswith("{")]
    if not last:
        return {"error": "no result: " + p.stderr[-500:], "tests": []}
    return json.loads(last[-1])


def main():
    data_js = (ROOT / "docs" / "data" / "code.js").read_text()
    data = json.loads(data_js[data_js.index("=") + 1:].strip().rstrip(";"))
    chs = sys.argv[1:] or sorted(data, key=int)
    bad = 0
    for ch in chs:
        for ex in data.get(ch, []):
            sol = run(ex["solution"], ex["tests"])
            ok = sol["error"] is None and all(t[1] for t in sol["tests"])
            st = run(ex["starter"], ex["tests"])
            starter_fails = st["error"] is not None or not all(t[1] for t in st["tests"])
            flag = "ok " if ok and starter_fails else "BAD"
            if flag == "BAD":
                bad += 1
            print(f"{flag} {ex['id']:24s} solution {'pass' if ok else 'FAIL'} ({len(ex['tests'])} tests)"
                  f"  starter {'fails' if starter_fails else 'PASSES'}")
            if not ok:
                print("    ", sol["error"] or [t for t in sol["tests"] if not t[1]])
    print("problems:", bad)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
