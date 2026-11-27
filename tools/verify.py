#!/usr/bin/env python3
"""Run every ```python block that appears in a question stem and print its
output next to the keyed answer, so code-output questions can be checked.

    python3 tools/verify.py content/ch2.txt [q2-014 ...]

Blocks run notebook-style (numpy and pandas pre-imported as np, pd): the value of a final
bare expression is shown.
Blocks marked ```python  with a first line '# norun' are skipped.
"""
import pathlib
import re
import subprocess
import sys

HARNESS = r'''
import ast, sys
src = sys.stdin.read()
tree = ast.parse(src)
last = None
if tree.body and isinstance(tree.body[-1], ast.Expr):
    last = ast.Expression(tree.body.pop().value)
import numpy, pandas
ns = {"__name__": "__main__", "np": numpy, "pd": pandas}
try:
    exec(compile(tree, "<q>", "exec"), ns)
    if last is not None:
        v = eval(compile(last, "<q>", "eval"), ns)
        if v is not None:
            print(repr(v))
except Exception as e:
    print(f"!! {type(e).__name__}: {e}")
'''


def main():
    path = pathlib.Path(sys.argv[1])
    only = set(sys.argv[2:])
    text = path.read_text(encoding="utf-8")
    blocks = re.split(r"^(?====\s)", text, flags=re.M)
    for b in blocks:
        if not b.startswith("==="):
            continue
        header = b.split("\n", 1)[0]
        qid = header.split()[1]
        if only and qid not in only:
            continue
        stem = re.split(r"^H:", b, maxsplit=1, flags=re.M)[0]
        codes = re.findall(r"```python\n(.*?)\n\s*```", stem, flags=re.S)
        if not codes:
            continue
        key = re.findall(r"^- \[x\] (.*)$", b, flags=re.M) + re.findall(r"^A: (.*)$", b, flags=re.M)
        for code in codes:
            lines = code.split("\n")
            ind = min((len(l) - len(l.lstrip()) for l in lines if l.strip()), default=0)
            code = "\n".join(l[ind:] for l in lines)
            if code.startswith("# norun"):
                continue
            r = subprocess.run([sys.executable, "-c", HARNESS], input=code, capture_output=True,
                               text=True, timeout=30)
            out = (r.stdout + r.stderr).strip()
            print(f"--- {header}")
            print(out if out else "(no output)")
            print(f"    key: {' | '.join(key)}")


if __name__ == "__main__":
    main()
