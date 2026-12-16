#!/usr/bin/env python3
"""Summarise a TLC counterexample: the step names, and the history variables
(sent, dlv, dobj) of the last state.  usage: summarize.py <tlc-output> <out>"""
import re, sys
src, dst = sys.argv[1], sys.argv[2]
text = open(src).read()
err = re.search(r'Error: (Invariant|Action property) (\S+) is violated', text)
states = re.split(r'\n(?=State \d+: )', text)
steps = []
for st in states:
    m = re.match(r'State (\d+): <(\w+)', st)
    if m:
        steps.append((int(m.group(1)), m.group(2)))
last = states[-1] if steps else ''
def var(name):
    m = re.search(r'^/\\ ' + name + r' = (.*?)(?=\n/\\ |\n\n|\Z)', last, re.S | re.M)
    return re.sub(r'\s+', ' ', m.group(1)).strip() if m else '?'
with open(dst, 'w') as f:
    f.write('# Summary of %s\n' % src.split('/')[-1])
    f.write('violated: %s\n' % (err.group(2) if err else 'none'))
    f.write('steps (%d states): %s\n' % (len(steps), ' '.join('%d:%s' % s for s in steps)))
    f.write('("Next" is an application step: AppSend, AppResolve or Listen)\n')
    for v in ('sent', 'dlv', 'dobj'):
        f.write('%s = %s\n' % (v, var(v)))
