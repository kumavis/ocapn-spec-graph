#!/usr/bin/env python3
"""Draws a model-checker run as an annotated space-time diagram for a reader.

    python3 story.py <scenario.json> > <scenario>.svg

The scenario file is written by hand from a trace: its events are copied from
the trace it names, with the trace's state numbers as step numbers. Receipt
and handling of a message are separate steps in the models; an arrow ends at
the receipt. Scenario keys:

  title, subtitle, footer            strings
  chain: {boxes: [[name, what, where], ...], note: string}      optional
  vats: ["A", "B", ...]              lifelines, left to right
  last: N                            the trace's last state; first: its first numbered row (default 2)
  colours: {key: "#rrggbb"}          named colours used below
  legend: [[colour key, weight, label], ...]
  arrows: [{from, to, sent, received (or null), label, colour, weight,
            at (0..1 along the arrow, where the label sits), dy}]
  bars:   [{vat, from, to, colour, labels: [[step, text, bold?], ...]}]
            a message waiting at a vat, drawn beside its lifeline
  dots:   [{vat, step, colour, label, side?, dx?, bold?}]       local events
  waits:  [{vat, from, to, colour, label, label_step, solid?}]  a wait drawn on the other side of the
            lifeline: dashed for one that is not in the run (an annotation: what a different rule
            would do), solid for one that is
  notes:  [{n, vat, step, lines: [...], bold_last?, new?}]     new: its badges take the colour `new`
  callout: {colour, title, lines: [...]}                        a boxed remark under the notes
  end_note: string                   under the arrows still on the wire
"""
import json
import sys
from html import escape

sc = json.load(open(sys.argv[1]))
vats = sc['vats']
LAST = sc['last']
FIRST = sc.get('first', 2)                    # the first numbered row (2: a trace whose state 1 is the initial state)
COL = sc['colours']
FG, DIM = '#1f2328', '#59636e'

LEFT = 300 if sc.get('bars') else 110          # room for bar labels left of the first lifeline
GAP = 340 if len(vats) <= 2 else 250 if len(vats) == 3 else 225
X = {v: LEFT + i * GAP for i, v in enumerate(vats)}
NOTE_X = X[vats[-1]] + 50
W = NOTE_X + 470
HEAD = 190 if sc.get('chain') else 120
Y0, RH = HEAD + 62, 27
H = Y0 + (LAST - FIRST + 1) * RH + 118


def y(step):
    return Y0 + (step - FIRST + 1) * RH


out = []
add = out.append


def text(px, py, s, size=12, fill=FG, anchor='start', weight='normal', halo=False):
    h = ' class="halo"' if halo else ''
    add(f'<text x="{px:.1f}" y="{py:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}"{h}>{escape(s)}</text>')


add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
    'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Helvetica, Arial, sans-serif">')
add('<style>.halo{paint-order:stroke;stroke:#ffffff;stroke-width:4px;stroke-linejoin:round}</style>')
add(f'<rect width="{W}" height="{H}" fill="#ffffff"/>')
add('<defs>')
for key, col in COL.items():
    add(f'<marker id="h-{key}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
        f'<path d="M0,0.8 L10,5 L0,9.2 z" fill="{col}"/></marker>')
add('</defs>')

text(24, 34, sc['title'], 19, weight='600')
for i, line in enumerate(sc['subtitle'] if isinstance(sc['subtitle'], list) else [sc['subtitle']]):
    text(24, 56 + i * 17, line, 13, DIM)

if sc.get('chain'):
    cy = 112
    text(24, cy + 5, 'The chain:', 13, weight='600')
    bx = 110
    boxes = sc['chain']['boxes']
    for i, (n, what, where) in enumerate(boxes):
        add(f'<rect x="{bx}" y="{cy - 20}" width="158" height="40" rx="6" fill="#f6f8fa" stroke="#8c959f"/>')
        text(bx + 12, cy + 5, n, 15, weight='700')
        text(bx + 20 + 10 * len(n), cy - 3, what, 11.5, DIM)
        text(bx + 20 + 10 * len(n), cy + 12, where, 11.5, DIM)
        if i < len(boxes) - 1:
            add(f'<line x1="{bx + 160}" y1="{cy}" x2="{bx + 184}" y2="{cy}" stroke="{FG}" stroke-width="1.4"/>')
            add(f'<path d="M{bx + 184},{cy - 4} l8,4 l-8,4 z" fill="{FG}"/>')
        bx += 194
    for i, line in enumerate(sc['chain'].get('note', [])):
        text(110, cy + 40 + i * 16, line, 12, DIM)

ly = HEAD - 8
lx = 24
for entry in sc['legend']:
    key, wt, label = entry[:3]
    dash = ' stroke-dasharray="6 4"' if key == 'wire' or (len(entry) > 3 and entry[3]) else ''
    add(f'<line x1="{lx}" y1="{ly}" x2="{lx + 34}" y2="{ly}" stroke="{COL.get(key, DIM)}" stroke-width="{wt}"{dash}/>')
    text(lx + 42, ly + 4, label, 12, DIM)
    lx += 58 + 6.3 * len(label)

top = y(FIRST - 1) - 8
for v in vats:
    role = sc.get('roles', {}).get(v)
    bw = 68 if not role else max(68, 16 + 6.6 * len(f'vat {v}: {role}'))
    add(f'<rect x="{X[v] - bw / 2}" y="{top - 34}" width="{bw}" height="28" rx="6" fill="#f6f8fa" stroke="#8c959f"/>')
    text(X[v], top - 15, f'vat {v}' + (f': {role}' if role else ''), 13, anchor='middle', weight='600')
    add(f'<line x1="{X[v]}" y1="{top - 6}" x2="{X[v]}" y2="{y(LAST) + 30}" stroke="#8c959f" stroke-width="1.4"/>')
text(24, top - 15, 'step', 11, DIM)
for s in range(FIRST, LAST + 1):
    add(f'<line x1="56" y1="{y(s)}" x2="{NOTE_X - 26}" y2="{y(s)}" stroke="#eaeef2" stroke-width="1"/>')
    text(44, y(s) + 4, str(s), 11, DIM, anchor='end')

for b in sc.get('bars', []):
    bx, col = X[b['vat']] - 9, COL[b['colour']]
    add(f'<line x1="{bx}" y1="{y(b["from"])}" x2="{bx}" y2="{y(b["to"])}" stroke="{col}" stroke-width="3.2"/>')
    add(f'<circle cx="{bx}" cy="{y(b["from"])}" r="4.5" fill="{col}"/>')
    add(f'<circle cx="{bx}" cy="{y(b["to"])}" r="6" fill="{col}"/>')
    for lab in b['labels']:
        text(bx - 13, y(lab[0]) + 4, lab[1], 13 if len(lab) > 2 and lab[2] else 12, col, anchor='end',
             weight='700' if len(lab) > 2 and lab[2] else 'normal')

for wt_ in sc.get('waits', []):
    wx, col = X[wt_['vat']] + 9, COL[wt_['colour']]
    wdash = '' if wt_.get('solid') else ' stroke-dasharray="5 4"'
    add(f'<line x1="{wx}" y1="{y(wt_["from"])}" x2="{wx}" y2="{y(wt_["to"])}" stroke="{col}" stroke-width="4"{wdash}/>')
    add(f'<circle cx="{wx}" cy="{y(wt_["from"])}" r="4.5" fill="{col}"/>')
    add(f'<circle cx="{wx}" cy="{y(wt_["to"])}" r="6" fill="{col if wt_.get("solid") else "#ffffff"}" stroke="{col}" stroke-width="3"/>')
    text(wx + 10, y(wt_.get('label_step', (wt_['from'] + wt_['to']) / 2)) + 4, wt_['label'], 12.5, col, weight='700', halo=True)

labels = []
for a in sc['arrows']:
    col, wt = COL[a['colour']], a.get('weight', 1.8)
    x1, y1 = X[a['from']], y(a['sent'])
    if a.get('received') is None:
        x2, y2 = X[a['to']], y(LAST) + 30
        extra = ' stroke-dasharray="7 5"'
    else:
        x2, y2 = X[a['to']], y(a['received'])
        extra = f' marker-end="url(#h-{a["colour"]})"'
    add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-width="{wt}"{extra}/>')
    add(f'<circle cx="{x1}" cy="{y1}" r="{2.2 + wt / 2:.1f}" fill="{col}"/>')
    if a.get('received') is None:
        add(f'<circle cx="{x2}" cy="{y2}" r="5" fill="#ffffff" stroke="{col}" stroke-width="2"/>')
    t = a.get('at', 0.5)
    labels.append((x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + a.get('dy', -6), a['label'], col, wt))
for d in sc.get('dots', []):
    col = COL[d['colour']]
    add(f'<circle cx="{X[d["vat"]]}" cy="{y(d["step"])}" r="5.5" fill="{col}"/>')
    side = d.get('side', 'right')
    off = d.get('dx', 12)
    text(X[d['vat']] + (off if side == 'right' else -off), y(d['step']) + 4, d['label'], 12.5, col,
         anchor='start' if side == 'right' else 'end', weight='700' if d.get('bold') else '600', halo=True)
for lxp, lyp, label, col, wt in labels:
    text(lxp, lyp, label, 12.5 if wt > 3 else 11.5, col, anchor='middle', weight='700' if wt > 3 else '600', halo=True)
if sc.get('end_note'):
    text(sc.get('end_note_x', X[vats[-1]]), y(LAST) + 54, sc['end_note'], 12, DIM, anchor='middle')

bottom = 0
for n in sc['notes']:
    # A note sits at its step's row, or below the note before it when that one is longer than the gap.
    ny = max(y(n['step']), bottom + 2)
    bottom = ny + 2 + len(n['lines']) * 16
    for cx_, cy_ in [(X[n['vat']] + 13, y(n['step']) - 11), (NOTE_X, ny - 2)]:
        add(f'<circle cx="{cx_}" cy="{cy_}" r="9.5" fill="{COL["new"] if n.get("new") else FG}"/>')
        text(cx_, cy_ + 4, str(n['n']), 11.5, '#ffffff', anchor='middle', weight='700')
    for i, line in enumerate(n['lines']):
        text(NOTE_X + 18, ny + 2 + i * 16, line, 12.5, FG,
             weight='600' if n.get('bold_last') and i == len(n['lines']) - 1 else 'normal')

if sc.get('callout'):
    c = sc['callout']
    col = COL[c['colour']]
    cy0 = bottom + 14
    ch = 30 + 16 * len(c['lines'])
    add(f'<rect x="{NOTE_X - 10}" y="{cy0}" width="{W - NOTE_X - 6}" height="{ch}" rx="6" fill="#ffffff" stroke="{col}" stroke-width="1.6"/>')
    cdash = '' if c.get('solid') else ' stroke-dasharray="5 4"'
    add(f'<line x1="{NOTE_X + 4}" y1="{cy0 + 17}" x2="{NOTE_X + 30}" y2="{cy0 + 17}" stroke="{col}" stroke-width="4"{cdash}/>')
    text(NOTE_X + 38, cy0 + 21, c['title'], 12.5, col, weight='700')
    for i, line in enumerate(c['lines']):
        text(NOTE_X + 4, cy0 + 40 + i * 16, line, 12.5, FG)
    # With a callout the footer stays in the bottom left, wrapped so that it ends before the
    # callout's left edge, whatever font the viewer uses (6.6 px a character is generous).
    import textwrap
    foot = sc['footer'] if isinstance(sc['footer'], list) else [sc['footer']]
    width = int((NOTE_X - 34 - 24) / 6.6)
    lines = [w for line in foot for w in textwrap.wrap(line, width)]
    fy = y(LAST) + (84 if sc.get('end_note') else 66)
    for i, line in enumerate(lines):
        text(24, fy + i * 16, line, 11.5, DIM)
    H = max(H, cy0 + ch + 24, fy + len(lines) * 16 + 12)
else:
    for i, line in enumerate(sc['footer'] if isinstance(sc['footer'], list) else [sc['footer']]):
        text(24, H - 34 + i * 16, line, 11.5, DIM)
add('</svg>')
# The height is known only now: set it in the header and the background.
out[0] = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
          'font-family="ui-sans-serif, system-ui, -apple-system, \'Segoe UI\', Helvetica, Arial, sans-serif">')
out[2] = f'<rect width="{W}" height="{H}" fill="#ffffff"/>'
print('\n'.join(out))
