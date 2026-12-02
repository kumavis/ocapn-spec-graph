#!/usr/bin/env python3
"""Summarise a TLC counterexample from a log written by tlc.sh.
usage: trace.py logs/<file>.log
For each step: the action, then the new history records (wire sends and
receipts with the full wire message, local routings/deliveries), and the
changes to `flushes`."""
import re, sys

def tokens(s):
    i = 0
    while i < len(s):
        c = s[i]
        if c.isspace(): i += 1; continue
        if s.startswith("<<", i) or s.startswith(">>", i) or s.startswith("|->", i) or s.startswith(":>", i) or s.startswith("@@", i):
            n = 3 if s.startswith("|->", i) else 2
            yield s[i:i+n]; i += n; continue
        if c in "[](){},": yield c; i += 1; continue
        if c == '"':
            j = s.index('"', i+1); yield s[i:j+1]; i = j+1; continue
        m = re.match(r"[A-Za-z0-9_]+", s[i:])
        if m: yield m.group(0); i += len(m.group(0)); continue
        raise ValueError("bad char %r at %d" % (c, i))

class P:
    def __init__(s, txt): s.t = list(tokens(txt)); s.i = 0
    def peek(s): return s.t[s.i] if s.i < len(s.t) else None
    def nxt(s): s.i += 1; return s.t[s.i-1]
    def val(s):
        t = s.nxt()
        if t == "<<":
            out = []
            while s.peek() != ">>":
                out.append(s.val())
                if s.peek() == ",": s.nxt()
            s.nxt(); return tuple(out)
        if t == "{":
            out = []
            while s.peek() != "}":
                out.append(s.val())
                if s.peek() == ",": s.nxt()
            s.nxt(); return ("SET",) + tuple(out)
        if t == "[":
            out = {}
            while s.peek() != "]":
                k = s.nxt(); assert s.nxt() == "|->"; out[k] = s.val()
                if s.peek() == ",": s.nxt()
            s.nxt(); return out
        if t == "(":
            out = {}
            while s.peek() != ")":
                k = s.val(); assert s.nxt() == ":>"; out[k] = s.val()
                if s.peek() == "@@": s.nxt()
            s.nxt(); return out
        if t.startswith('"'): return t[1:-1]
        if t == "TRUE": return True
        if t == "FALSE": return False
        return int(t)

def fmt(v):
    if isinstance(v, tuple):
        if v and v[0] == "SET": return "{" + ", ".join(fmt(x) for x in v[1:]) + "}"
        return "<" + ",".join(fmt(x) for x in v) + ">"
    if isinstance(v, dict): return "[" + " ".join("%s=%s" % (k, fmt(x)) for k, x in v.items()) + "]"
    return str(v)

def short_cell(c):
    # compact cell names used in REPORT: q_x(A) etc.
    return fmt(c)

def states(log):
    txt = open(log).read()
    parts = re.split(r"^State (\d+): (.*)$", txt, flags=re.M)
    out = []
    for k in range(1, len(parts), 3):
        n, act, body = int(parts[k]), parts[k+1], parts[k+2]
        body = body.split("\n\n")[0]
        vs = {}
        for m in re.finditer(r"^/\\ (\w+) = (.*?)(?=^/\\ |\Z)", body, flags=re.M | re.S):
            vs[m.group(1)] = P(m.group(2)).val()
        out.append((n, act, vs))
    return out

def main():
    st = states(sys.argv[1])
    prevh, prevf = (), {}
    for n, act, vs in st:
        a = re.sub(r" line .*", "", act).strip("<>")
        print("%2d %s" % (n, a))
        h = vs.get("history", ())
        for r in h[len(prevh):]:
            if r["type"] in ("send", "deliver"):
                u, v, M = r["msg"]
                arrow = "send %s->%s" % (u, v) if r["type"] == "send" else "recv %s->%s" % (u, v)
                print("     %s %s" % (arrow, fmt(M)))
            else:
                print("     [%s] %s" % (r["proc"], r["label"]))
        f = vs.get("flushes", {})
        if isinstance(f, tuple): f = {}
        for k, x in f.items():
            if prevf.get(k) != x:
                print("     flushes[%s] = %s" % (fmt(k), fmt(x)))
        prevh, prevf = h, f
    last = st[-1][2]
    print("delivered:", fmt(last.get("delivered")))
    print("sent:", fmt(last.get("sent")))

if __name__ == "__main__":
    main()
