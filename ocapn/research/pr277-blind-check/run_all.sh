#!/bin/bash
# Re-runs every result in REPORT.md.  usage: ./run_all.sh <section>...   (from work/)
# sections: base off primary scope wide concurrent fix fixmain witness pp4
# Each run appends one line to results.txt (and writes logs/flush__<name>.log).
cd "$(dirname "$0")"
R=results.txt
run() { # name workload kind switches...
  local n=$1; shift; ./gen.py "$n" "$@" >/dev/null && ./tlc.sh flush "$n.cfg" OrderingProps | tee -a $R; }
BASEW="local bounce bounce3 handoff chain localchain twolisten bouncep handoffp"
NEWW="pp1 pp2 pp2w pp3"
POL="both forward hold"
for s in "$@"; do case $s in
base)  # step 1: the given configurations, unchanged
  for w in $BASEW; do ./tlc.sh base OrderingProps.$w.cfg OrderingProps | tee -a $R; done
  for w in bounce chain; do ./tlc.sh base OrderingProps.$w.witness.cfg OrderingProps | tee -a $R; done ;;
off)   # step 3: flush off == base (state counts)
  for w in $BASEW; do run off_$w $w main FlushOn=FALSE; done ;;
primary) # literal reading: Scope=promise, BypassRule=route, PassRule=end, DeferRemote=TRUE
  for p in $POL; do for w in $BASEW $NEWW; do run prim_${p}_${w}_e2e $w e2e Policy=$p; done; done ;;
scope) # concurrent-case counterexample under the literal scope (object case excluded by the property)
  for p in $POL; do run prim_${p}_pp3_conc pp3 wit:E2EFifoOrNoConcurrent Policy=$p; done ;;
wide)  # Scope=wide (flush also for an object on another peer), else primary
  for p in $POL; do for w in $BASEW $NEWW; do run wide_${p}_${w}_e2e $w e2e Scope=wide Policy=$p; done; done ;;
concurrent) # other readings, pp3, wide scope
  run wide_rec_pp3_e2e   pp3 e2e Scope=wide PassRule=recorded
  run wide_nodef_pp3_e2e pp3 e2e Scope=wide DeferRemote=FALSE
  run prim_rec_pp3_conc  pp3 wit:E2EFifoOrNoConcurrent PassRule=recorded
  run prim_nodef_pp3_conc pp3 wit:E2EFifoOrNoConcurrent DeferRemote=FALSE
  for p in forward hold; do run wide_none_${p}_pp3_e2e pp3 e2e Scope=wide BypassRule=none Policy=$p; done ;;
fix)   # the fix: Scope=wide + BypassRule=delay, E2E
  for p in $POL; do for w in $BASEW $NEWW; do run fix_${p}_${w}_e2e $w e2e Scope=wide BypassRule=delay Policy=$p; done; done
  run fix_rec_pp3_e2e pp3 e2e Scope=wide BypassRule=delay PassRule=recorded
  run fix_nodef_pp3_e2e pp3 e2e Scope=wide BypassRule=delay DeferRemote=FALSE ;;
fixmain) # the fix: all other guarantees + deadlock (liveness in the terminating sense)
  for p in $POL; do for w in $BASEW $NEWW; do run fixm_${p}_${w} $w main Scope=wide BypassRule=delay Policy=$p; done; done ;;
witness) # non-vacuity, under the fix and under the primary reading (pp3)
  for cfgset in "fix:Scope=wide BypassRule=delay" "prim:Scope=promise"; do
    tag=${cfgset%%:*}; sw=${cfgset#*:}
    for P in NoFlushSent NoFlushCompletes NoQueuedOnNewProm NoConcurrentFlush NoForwardDuringFlush NoDivertDuringFlush; do
      for w in pp2 pp3; do run wit_${tag}_${w}_$P $w wit:$P $sw; done; done; done ;;
iso)   # literal scope, object case suppressed as far as the switches allow (forward only, no defer):
       # route vs delay differ only in the concurrent case
  for w in bounce pp1; do run litdelay_${w}_e2e $w e2e BypassRule=delay; done   # part 2 of the fix alone
  for w in pp2 pp3; do for b in route delay none; do
    run iso_${b}_${w}_e2e $w e2e Policy=forward DeferRemote=FALSE BypassRule=$b; done; done
  for sc in promise wide; do run wit_hold_${sc}_pp3_NoConcurrentFlush pp3 wit:NoConcurrentFlush Policy=hold Scope=$sc; done ;;
pp4)   # four links: forward-only and hold-only policies, fix and primary
  for p in forward hold; do run fix_${p}_pp4_e2e pp4 e2e Scope=wide BypassRule=delay Policy=$p; done
  for p in forward hold; do run wide_${p}_pp4_e2e pp4 e2e Scope=wide Policy=$p; done ;;
esac; done
