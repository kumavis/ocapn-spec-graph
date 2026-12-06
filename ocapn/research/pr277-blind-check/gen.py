#!/usr/bin/env python3
"""Generate TLC cfgs for work/flush.  usage: gen.py <name> <workload> <kind> [K=V ...]
kind: main (all guarantees except E2E, deadlock on) | e2e (E2EFifo only) | wit:<P1,P2,..>
K=V override switches: FlushOn Policy Scope PassRule BypassRule DeferRemote"""
import sys, os
MAIN_INV = ["TypeOK","FieldTypes","P2PFifo","SameTarget","NoDup","DoneDelivered","DoneNotified",
            "GiftWaits","PresenceKind","TermOnlyWhenDone","ResolveTargetUnresolved","OwnListenerHeld",
            "ListenOnlyOnPromises","FlushDone"]
ACTION = {"CellsKept","FwdStable","NoForwardDuringFlush","NoDivertDuringFlush","NoNotifyFirstStep","NoRouteFirstStep"}
name, wl, kind = sys.argv[1:4]
sw = dict(FlushOn="TRUE", Policy='"both"', Scope='"promise"', PassRule='"end"', BypassRule='"route"', DeferRemote="TRUE", Restrict="FALSE")
for a in sys.argv[4:]:
    k, v = a.split("=", 1)
    if k not in sw: sys.exit("bad switch " + k)
    sw[k] = v if v in ("TRUE", "FALSE") else '"%s"' % v
L = ['\\* bound: workload "%s" (fixed program, see WL in Ordering.tla); finite by construction, no state constraint, VIEW View; switches %s'
     % (wl, " ".join("%s=%s" % kv for kv in sw.items()))]
L.append('CONSTANT Workload = "%s"' % wl)
for k, v in sw.items(): L.append("CONSTANT %s = %s" % (k, v))
L += ["SPECIFICATION Spec", "VIEW View"]
if kind == "main":
    L += ["INVARIANT"] + ["  " + i for i in MAIN_INV] + ["PROPERTY", "  CellsKept", "  FwdStable", "CHECK_DEADLOCK TRUE"]
elif kind == "cyc":   # cycle workload: nothing can ever be delivered, so DoneDelivered/DoneNotified are dropped
    L += ["INVARIANT"] + ["  " + i for i in ["TypeOK","FieldTypes","NoDup","TermOnlyWhenDone","NoFwdCycle","FlushDone"]] + ["PROPERTY", "  CellsKept", "  FwdStable", "CHECK_DEADLOCK TRUE"]
elif kind == "cycc":  # cycle workload, states with a local forwarding loop not expanded (End undefined there)
    L += ["CONSTRAINT", "  NoFwdCycle", "INVARIANT"] + ["  " + i for i in ["TypeOK","FieldTypes","NoDup","TermOnlyWhenDone","FlushDone"]] + ["PROPERTY", "  CellsKept", "  FwdStable", "CHECK_DEADLOCK TRUE"]
elif kind.startswith("cyw:"):  # witness on the cycle workload under the same constraint
    L += ["CONSTRAINT", "  NoFwdCycle", "INVARIANT"] + ["  " + p for p in kind[4:].split(",")] + ["CHECK_DEADLOCK FALSE"]
elif kind == "all":   # main + E2EFifo in one run
    L += ["INVARIANT"] + ["  " + i for i in MAIN_INV + ["E2EFifo"]] + ["PROPERTY", "  CellsKept", "  FwdStable", "CHECK_DEADLOCK TRUE"]
elif kind == "e2e":
    L += ["INVARIANT", "  E2EFifo", "CHECK_DEADLOCK FALSE"]
elif kind.startswith("wit:"):
    ps = kind[4:].split(",")
    inv = [p for p in ps if p not in ACTION]; act = [p for p in ps if p in ACTION]
    if inv: L += ["INVARIANT"] + ["  " + p for p in inv]
    if act: L += ["PROPERTY"] + ["  " + p for p in act]
    L += ["CHECK_DEADLOCK FALSE"]
os.makedirs(os.path.join(os.path.dirname(__file__), "flush", "cfg"), exist_ok=True)
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "flush", name + ".cfg"), "w").write("\n".join(L) + "\n")
print(name + ".cfg")
