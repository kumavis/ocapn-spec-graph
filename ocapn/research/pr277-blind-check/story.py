#!/usr/bin/env python3
"""Draws the 31-state counterexample for PR 277's concurrent-shortening rule
(traces/wide_pp3_e2e.txt) as an annotated diagram for a reader, not a raw trace.

    python3 story.py > traces/wide_pp3_e2e.story.svg

The events below are copied by hand from the trace; the step numbers are the
trace's state numbers. Names: P1..P4 are the four promises of the chain (the
answers of x, y1, y2, y3). Receipt and handling of a message are separate steps
in the model; an arrow ends at the receipt, and a reply starts where the
message was handled.
"""
from html import escape

XA, XB = 300, 640           # lifelines
NOTE_X = 690                # notes column
W = 1160
Y0, RH = 252, 27            # y of step 1, row height
LAST = 31

Z, WCOL = '#0b6fb3', '#d9480f'
F = {1: '#1b7f5c', 2: '#7b4fa8', 3: '#9a6700'}
SETUP = '#9aa4ad'
FG, DIM = '#1f2328', '#59636e'


def y(step):
    return Y0 + (step - 1) * RH


def x(vat):
    return XA if vat == 'A' else XB


# (from, sent at, received at or None, label, colour, weight, where along the arrow the label sits, label dy)
ARROWS = [
    ('A', 2, 3, 'x', SETUP, 1.2, 0.5, -5),
    ('B', 4, 5, 'y1', SETUP, 1.2, 0.72, 13),
    ('A', 6, 8, 'y2', SETUP, 1.2, 0.2, -5),
    ('B', 13, 16, 'y3', SETUP, 1.2, 0.22, -6),
    ('B', 4, 9, 'flush P1', F[1], 1.8, 0.3, -7),
    ('A', 11, 15, 'P1 flushed', F[1], 1.8, 0.2, -6),
    ('B', 22, 25, 'P1 is now P2', F[1], 1.8, 0.3, 16),
    ('A', 6, 10, 'flush P2', F[2], 1.8, 0.64, 16),
    ('B', 21, 24, 'P2 flushed', F[2], 1.8, 0.2, -6),
    ('A', 26, None, 'P2 is now P3', F[2], 1.8, 0.16, -6),
    ('B', 13, 17, 'flush P3', F[3], 1.8, 0.72, 16),
    ('A', 19, 20, 'P3 flushed', F[3], 1.8, 0.5, -6),
    ('B', 28, 29, 'P3 is now P4', F[3], 1.8, 0.3, -6),
    ('A', 7, 14, 'z, sent on P1', Z, 3.2, 0.44, -9),
    ('B', 14, 23, 'z, forwarded to P2', Z, 3.2, 0.2, -7),
    ('A', 23, None, 'z, forwarded to P3', Z, 3.2, 0.4, -9),
]

# (badge, vat the badge sits on, step, note lines)
NOTES = [
    (1, 'A', 7, ['A sends z on P1. P1 is hosted by B, so z goes to B.']),
    (2, 'A', 11, ['A answers "flush P1" and switches to a new promise.',
                  'Its own later sends on P1 wait there: w is queued (step 12).']),
    (3, 'B', 14, ['B forwards z along the chain. P1 resolved to P2,',
                  'which is hosted by A, so z goes back to A.']),
    (4, 'A', 19, ['The concurrent case. A is still waiting for B\'s answer to',
                  '"flush P2" when it handles B\'s "flush P3".',
                  'PR 277: answer at once. A sends "P3 flushed".']),
    (5, 'A', 23, ['z reaches A, addressed to P2, which resolved to P3 on B.',
                  'PR 277: keep forwarding to B. On the wire from A to B,',
                  'z is now behind the answer A sent at step 19.']),
    (6, 'B', 28, ['B has A\'s answer to "flush P3", so everything A sent before',
                  'that answer has arrived. B hands over the shorter reference:',
                  'P3 is now P4. But z was sent after the answer.']),
    (7, 'A', 31, ['w follows P1, P2, P3, P4 and is delivered to a2.',
                  'z is still on the wire, two hops from a2.',
                  'A sent z before w; a2 gets w first.']),
]

out = []
add = out.append


def text(px, py, s, size=12, fill=FG, anchor='start', weight='normal', halo=False):
    h = ' class="halo"' if halo else ''
    add(f'<text x="{px:.1f}" y="{py:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}"{h}>{escape(s)}</text>')


H = y(LAST) + 118
add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
    'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Helvetica, Arial, sans-serif">')
add('<style>.halo{paint-order:stroke;stroke:#ffffff;stroke-width:4px;stroke-linejoin:round}</style>')
add(f'<rect width="{W}" height="{H}" fill="#ffffff"/>')
add('<defs>')
for name, col in [('z', Z), ('s', SETUP)] + [(f'f{k}', c) for k, c in F.items()]:
    add(f'<marker id="h{name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path d="M0,0.8 L10,5 L0,9.2 z" fill="{col}"/></marker>')
add('</defs>')
MARK = {Z: 'hz', SETUP: 'hs', F[1]: 'hf1', F[2]: 'hf2', F[3]: 'hf3'}

# Header
text(24, 34, 'PR 277, concurrent shortening: w overtakes z', 19, weight='600')
text(24, 56, 'A sends z and then w on the same reference, P1. They must reach their object, a2, in that order. '
     'In this run, found by TLC, w arrives first.', 13, DIM)

# The chain
cy = 96
boxes = [('P1', 'answer of x', 'on B'), ('P2', 'answer of y1', 'on A'), ('P3', 'answer of y2', 'on B'),
         ('P4', 'answer of y3', 'on A'), ('a2', 'an object', 'on A')]
text(24, cy + 5, 'The chain:', 13, weight='600')
bx = 110
for i, (n, what, where) in enumerate(boxes):
    add(f'<rect x="{bx}" y="{cy - 20}" width="150" height="40" rx="6" fill="#f6f8fa" stroke="#8c959f"/>')
    text(bx + 12, cy + 5, n, 15, weight='700')
    text(bx + 46, cy - 3, what, 11.5, DIM)
    text(bx + 46, cy + 12, where, 11.5, DIM)
    if i < len(boxes) - 1:
        add(f'<line x1="{bx + 152}" y1="{cy}" x2="{bx + 176}" y2="{cy}" stroke="{FG}" stroke-width="1.4" marker-end="url(#hs)"/>')
    bx += 182
text(110, cy + 40, 'Each promise resolves to the next one, which lives on the other vat. Each such step makes its host send a flush '
     'to the other vat: flush P1, flush P2, flush P3.', 12, DIM)

# Legend
ly = 166
lx = 24
for col, wt, label in [(Z, 3.2, 'z (sent first)'), (WCOL, 3.2, 'w (sent second)'), (F[1], 1.8, 'flush P1'),
                       (F[2], 1.8, 'flush P2'), (F[3], 1.8, 'flush P3'), (SETUP, 1.2, 'messages that build the chain')]:
    add(f'<line x1="{lx}" y1="{ly}" x2="{lx + 34}" y2="{ly}" stroke="{col}" stroke-width="{wt}"/>')
    text(lx + 42, ly + 4, label, 12, DIM)
    lx += 58 + 6.3 * len(label)
add(f'<line x1="{lx}" y1="{ly}" x2="{lx + 34}" y2="{ly}" stroke="{DIM}" stroke-width="1.8" stroke-dasharray="6 4"/>')
text(lx + 42, ly + 4, 'still on the wire at the end', 12, DIM)

# Lifelines and step numbers
top = y(1) - 8
for vat in 'AB':
    add(f'<rect x="{x(vat) - 34}" y="{top - 34}" width="68" height="28" rx="6" fill="#f6f8fa" stroke="#8c959f"/>')
    text(x(vat), top - 15, f'vat {vat}', 13, anchor='middle', weight='600')
    add(f'<line x1="{x(vat)}" y1="{top - 6}" x2="{x(vat)}" y2="{y(LAST) + 30}" stroke="#8c959f" stroke-width="1.4"/>')
text(24, top - 15, 'step', 11, DIM)
for s in range(2, LAST + 1):
    add(f'<line x1="56" y1="{y(s)}" x2="{NOTE_X - 26}" y2="{y(s)}" stroke="#eaeef2" stroke-width="1"/>')
    text(44, y(s) + 4, str(s), 11, DIM, anchor='end')

# w's wait, along A's lifeline
add(f'<line x1="{XA - 9}" y1="{y(12)}" x2="{XA - 9}" y2="{y(31)}" stroke="{WCOL}" stroke-width="3.2"/>')
add(f'<circle cx="{XA - 9}" cy="{y(12)}" r="4.5" fill="{WCOL}"/>')
add(f'<circle cx="{XA - 9}" cy="{y(31)}" r="6" fill="{WCOL}"/>')
text(XA - 22, y(12) + 4, 'A sends w on P1: queued at A', 12, WCOL, anchor='end', weight='600')
text(XA - 22, y(21) + 4, 'w waits at A', 12, WCOL, anchor='end')
text(XA - 22, y(27) + 4, 'P1 is now P2: w moves on, still at A', 12, WCOL, anchor='end')
text(XA - 22, y(30) + 4, 'P3 is now P4, which is a2', 12, WCOL, anchor='end')
text(XA - 22, y(31) + 4, 'a2 receives w', 13, WCOL, anchor='end', weight='700')

# Arrows
labels = []
for frm, s, r, label, col, wt, t, dy in ARROWS:
    to = 'B' if frm == 'A' else 'A'
    x1, y1 = x(frm), y(s)
    if r is None:
        x2, y2 = x(to), y(LAST) + 30
        dash = ' stroke-dasharray="7 5"'
        end = ''
    else:
        x2, y2 = x(to), y(r)
        dash = ''
        end = f' marker-end="url(#{MARK[col]})"'
    add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-width="{wt}"{dash}{end}/>')
    add(f'<circle cx="{x1}" cy="{y1}" r="{2.2 + wt / 2:.1f}" fill="{col}"/>')
    if r is None:
        add(f'<circle cx="{x2}" cy="{y2}" r="5" fill="#ffffff" stroke="{col}" stroke-width="2"/>')
    lxp, lyp = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + dy
    labels.append((lxp, lyp, label, col, wt))
for lxp, lyp, label, col, wt in labels:
    text(lxp, lyp, label, 12.5 if wt > 3 else 11.5, col, anchor='middle', weight='700' if wt > 3 else '600', halo=True)
text(XB, y(LAST) + 54, 'z and "P2 is now P3" have not reached B', 12, DIM, anchor='middle')

# Notes
for n, vat, s, lines in NOTES:
    bxp = x(vat) + (13 if vat == 'B' else 13)
    for cx_, cy_ in [(bxp, y(s) - 11), (NOTE_X, y(s) - 2)]:
        add(f'<circle cx="{cx_}" cy="{cy_}" r="9.5" fill="{FG}"/>')
        text(cx_, cy_ + 4, str(n), 11.5, '#ffffff', anchor='middle', weight='700')
    for i, line in enumerate(lines):
        text(NOTE_X + 18, y(s) + 2 + i * 16, line, 12.5, FG, weight='600' if n in (4, 5, 7) and i == len(lines) - 1 else 'normal')

text(24, H - 20, 'TLC: "Invariant E2EFifo is violated." Workload pp3 of this directory\'s model, PR 277\'s rule with the flush trigger widened to objects; '
     '31 states is the shortest run TLC finds (one worker, breadth-first).', 11.5, DIM)
add('</svg>')
print('\n'.join(out))
