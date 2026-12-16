#!/usr/bin/env python3
"""Print a markdown table row per TLC run.  usage: table.py <out-dir> <run>...
Reads <out-dir>/<run>.txt (TLC output) and check/<run>.cfg (first line: bounds)."""
import re, sys, os
out, runs = sys.argv[1], sys.argv[2:]
here = os.path.dirname(os.path.abspath(__file__))
print('| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |')
print('|---|---|---|---|---|---|---|---|---|---|')
for r in runs:
    t = open(os.path.join(out, r + '.txt')).read()
    cfg = open(os.path.join(here, r + '.cfg')).read()
    b = re.search(r'\\\* bound: (.*)', cfg).group(1)
    b = b.replace('{', '').replace('}', '').replace('"', '')
    rule = re.search(r'Rule = "(\w+)"', cfg).group(1)
    inv = re.search(r'^INVARIANTS? (.*)$', cfg, re.M)
    prop = re.search(r'^PROPERT(Y|IES) (.*)$', cfg, re.M)
    checked = (inv.group(1) if inv else '') + ((' ' + prop.group(2)) if prop else '')
    v = re.search(r'Error: (Invariant|Action property) (\S+) is violated', t)
    if v: verdict = '**%s violated**' % v.group(2)
    elif 'No error has been found' in t: verdict = 'holds'
    else: verdict = 'stopped (time limit)'
    g = re.findall(r'([\d,]+) states generated, ([\d,]+) distinct states found', t)
    gen, dist = g[-1] if g else ('?', '?')
    if v: depth = 'trace %d' % len(re.findall(r'^State \d+: ', t, re.M))
    else:
        d = re.search(r'depth of the complete state graph search is (\d+)', t)
        depth = d.group(1) if d else '?'
    tm = re.search(r'Finished in (\S+(?: \S+)?) at', t)
    w = re.search(r'with (\d+) workers?', t)
    print('| `%s` | %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (
        r, rule, b, checked, verdict, gen, dist, depth, tm.group(1) if tm else '-', w.group(1) if w else '?'))
