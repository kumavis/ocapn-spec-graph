#!/usr/bin/env python3
"""Render results.txt (lines written by tlc.sh via run_all.sh) as a markdown table."""
import re, sys
rows = []
for line in open(sys.argv[1] if len(sys.argv) > 1 else "results.txt"):
    f = [x.strip() for x in line.split("|")]
    cap = "600"
    if len(f) > 2 and f[2].startswith("cap="):
        cap = f[2][4:]; f = f[:2] + f[3:]
    if len(f) < 6: continue
    name = f[0].split("/")[-1].replace(".cfg", "")
    rc = f[1].replace("rc=", "")
    st = f[2].replace("distinct=", "")
    t = f[3]
    res = f[4]
    n = int(f[5].replace("trace_states=", "") or 0)
    if rc in ("124", "143"):
        verdict = "PARTIAL: cap %s s reached, no violation" % cap; m = re.search(r"([\d,]+) distinct", st); st = (m.group(1) if m else "?") + "+"
    elif "No error" in res: verdict = "holds"
    else:
        m = re.search(r"(Invariant|Action property) (\w+) is violated", res)
        verdict = "violated: %s, %d-state trace (%d steps)" % (m.group(2) if m else res, n, n - 1)
    rows.append((name, verdict, st, t))
print("| run (cfg in work/flush/) | result | distinct states | time |")
print("|---|---|---|---|")
for r in rows: print("| `%s` | %s | %s | %s |" % r)
