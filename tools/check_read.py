#!/usr/bin/env python3
"""Run every cell of the reading pages and compare with the book's output.

    python3 tools/check_read.py [chapters...] [--fill]

With --fill, a cell whose output block is just "?" gets its real output
written into the source file (use this for new cells, never for the book's).

Cells run in page order in one namespace per section (notebook boxes get
their own), as in the browser. Cells marked nocheck are run but not compared.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ns = {}
exec((ROOT / "docs" / "assets" / "harness.py").read_text(), ns)


def norm(s):
    return "\n".join(l.rstrip() for l in s.strip("\n").split("\n")).strip()


def fill(ch, code, got):
    path = ROOT / "content" / "read" / f"ch{ch}.txt"
    src = path.read_text(encoding="utf-8")
    key = code + "\n```\n```output\n?\n```"
    if src.count(key) != 1:
        return False
    path.write_text(src.replace(key, code + "\n```\n```output\n" + got.rstrip("\n") + "\n```"), encoding="utf-8")
    return True


def main():
    do_fill = "--fill" in sys.argv
    want = {a for a in sys.argv[1:] if not a.startswith("--")}
    bad = 0
    total = 0
    for path in sorted((ROOT / "docs" / "data" / "read").glob("ch*.js"), key=lambda p: int(re.search(r"\d+", p.name).group())):
        ch = re.search(r"\d+", path.name).group()
        if want and ch not in want:
            continue
        s = path.read_text()
        data = json.loads(s[s.index("] = ") + 4:].rstrip().rstrip(";"))
        for sec in data["secs"]:
            groups = {}
            for k, c in enumerate(sec["cells"]):
                if c["t"] == "py" and not c["norun"]:
                    groups.setdefault(("f", k) if c["fresh"] else c["g"], []).append(k)
            for g, ks in groups.items():
                key = f"{sec['id']}#{g}"
                res = json.loads(ns["_cells"](json.dumps([sec["cells"][k]["code"] for k in ks]), key, True))
                for k, r in zip(ks, res):
                    c = sec["cells"][k]
                    total += 1
                    got = r["out"] + (r["err"] or "")
                    if c["out"] is not None and c["out"].strip() == "?":
                        if do_fill and not r["err"] and fill(ch, c["code"], r["out"]):
                            print(f"{sec['id']} cell {k}: filled in")
                        else:
                            print(f"{sec['id']} cell {k}: output is a placeholder" + (f" ({r['err']})" if r["err"] else ""))
                            bad += 1
                        continue
                    if r["err"] and not (c["out"] and "Error" in c["out"]):
                        print(f"{sec['id']} cell {k}: raised {r['err']}")
                        bad += 1
                    elif c["out"] is not None and not c.get("nc") and norm(got) != norm(c["out"]):
                        print(f"{sec['id']} cell {k}: output differs\n--- book\n{c['out']}\n--- got\n{got}")
                        bad += 1
                if len(res) < len(ks):
                    print(f"{sec['id']}: {len(ks) - len(res)} cells not run after an error")
    print(f"{total} cells run, {bad} problems")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
