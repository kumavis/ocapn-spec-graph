#!/bin/bash
# Re-runs every result in REPORT.md.  usage: ./run_all.sh <section>...   (from work/)
# sections: base off primary scope wide concurrent fix fixmain witness pp4
# Each run appends one line to results.txt (and writes logs/flush__<name>.log).
cd "$(dirname "$0")"
R=results.txt
run2() { local n=$1; shift; ./gen.py "$n" "$@" >/dev/null && ./tlc.sh flush "$n.cfg" OrderingProps | tee -a results2.txt; }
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
# ---- sections added after the pause (results2.txt) ----
for s in "$@"; do case $s in
t1small) # PR as written (route), pp3, readings x policies; hold first (small)
  for p in hold forward both; do for pr in end recorded; do for df in TRUE FALSE; do
    [ "$p$pr$df" = "bothendTRUE" ] && continue   # = wide_pp3_e2e, already run
    run2 r_${p}_${pr}_${df}_pp3_e2e pp3 e2e Scope=wide Policy=$p PassRule=$pr DeferRemote=$df; done; done; done
  for p in hold forward both; do run2 r_${p}_pp3_wflush pp3 wit:NoFlushSent Scope=wide Policy=$p
                                 run2 r_${p}_pp3_wconc pp3 wit:NoConcurrentFlush Scope=wide Policy=$p; done ;;
t1iso) # literal scope, forward, no defer: route/delay/none (D2 under the literal scope); literal + delay on bounce, pp1
  for w in pp2 pp3; do for b in route delay none; do
    run2 iso_${b}_${w}_e2e $w e2e Policy=forward DeferRemote=FALSE BypassRule=$b; done; done
  for w in bounce pp1; do run2 litdelay_${w}_e2e $w e2e BypassRule=delay; done ;;
t2small) # fix (wide+delay): main for every workload, hold and forward (pp3 forward last)
  for p in hold forward; do for w in $BASEW pp1 pp2 pp2w; do run2 fixm_${p}_${w} $w main Scope=wide BypassRule=delay Policy=$p; done; done ;;
t3small) # second candidate C2 (wide + none + end): main+E2E, all workloads but pp3, three policies
  for p in hold forward both; do for w in $BASEW pp1 pp2 pp2w; do run2 c2_${p}_${w}_all $w all Scope=wide BypassRule=none Policy=$p; done; done
  for p in hold forward both; do run2 c2_${p}_pp3_wconc pp3 wit:NoConcurrentFlush Scope=wide BypassRule=none Policy=$p; done ;;
big) # the large pp3 runs, 25-minute cap
  TMO=1500 run2 c2_hold_pp3_all pp3 all Scope=wide BypassRule=none Policy=hold
  TMO=1500 run2 fixm_forward_pp3 pp3 main Scope=wide BypassRule=delay Policy=forward
  TMO=1500 run2 fixm_hold_pp3 pp3 main Scope=wide BypassRule=delay Policy=hold
  TMO=1500 run2 c2_forward_pp3_all pp3 all Scope=wide BypassRule=none Policy=forward
  TMO=1500 run2 fixm_both_pp3 pp3 main Scope=wide BypassRule=delay Policy=both
  TMO=1500 run2 c2_both_pp3_all pp3 all Scope=wide BypassRule=none Policy=both ;;
p4) # four links; hold first, then forward, 25-minute cap
  for b in route delay none; do TMO=1500 run2 p4_${b}_hold pp4 all Scope=wide BypassRule=$b Policy=hold; done
  for b in route delay none; do TMO=1500 run2 p4_${b}_forward_e2e pp4 e2e Scope=wide BypassRule=$b Policy=forward; done ;;
esac; done
# ---- final sections (results2.txt) ----
for s in "$@"; do case $s in
wits) # rule-independent concurrent-case witness, pp2/pp3 x policies x rules; cycle for C2
  for b in route delay none; do for p in hold forward both; do for w in pp2 pp3; do
    run2 ws_${b}_${p}_${w} $w wit:NoConcurrentFlushS Scope=wide BypassRule=$b Policy=$p; done; done; done
  for p in both forward; do run2 cyc_none_${p}_wconcS cyc cyw:NoConcurrentFlushS Scope=wide BypassRule=none Policy=$p; done ;;
restr) # pp4 under Restrict (always resolve-me, no voluntary listen); calibration on pp3 first
  TMO=1500 run2 rs_route_forward_pp3_e2e pp3 e2e Scope=wide Policy=forward Restrict=TRUE
  TMO=1500 run2 rs_route_forward_pp3_ws pp3 wit:NoConcurrentFlushS Scope=wide Policy=forward Restrict=TRUE
  TMO=1500 run2 rs_route_forward_pp4_ws pp4 wit:NoConcurrentFlushS Scope=wide Policy=forward Restrict=TRUE
  TMO=1500 run2 rs_route_forward_pp4_e2e pp4 e2e Scope=wide Policy=forward Restrict=TRUE
  TMO=1500 run2 rs_delay_forward_pp4_all pp4 all Scope=wide BypassRule=delay Policy=forward Restrict=TRUE
  TMO=1500 run2 rs_none_forward_pp4_all pp4 all Scope=wide BypassRule=none Policy=forward Restrict=TRUE ;;
restrboth)
  TMO=1500 run2 rs_route_both_pp4_e2e pp4 e2e Scope=wide Policy=both Restrict=TRUE
  TMO=1500 run2 rs_delay_both_pp4_all pp4 all Scope=wide BypassRule=delay Policy=both Restrict=TRUE
  TMO=1500 run2 rs_none_both_pp4_all pp4 all Scope=wide BypassRule=none Policy=both Restrict=TRUE ;;
esac; done
for s in "$@"; do case $s in
restrnodef) # pp4, Restrict, forward, DeferRemote=FALSE: does the fix's pp4 violation need deferral?
  TMO=1500 run2 rs_delay_forward_nodef_pp4_all pp4 all Scope=wide BypassRule=delay Policy=forward DeferRemote=FALSE Restrict=TRUE
  TMO=1500 run2 rs_none_forward_nodef_pp4_all pp4 all Scope=wide BypassRule=none Policy=forward DeferRemote=FALSE Restrict=TRUE
  TMO=1500 run2 rs_route_forward_nodef_pp4_e2e pp4 e2e Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE
  TMO=1500 run2 rs_delay_forward_rec_pp4_all pp4 all Scope=wide BypassRule=delay Policy=forward PassRule=recorded Restrict=TRUE
  TMO=1500 run2 rs_none_hold_pp4_all pp4 all Scope=wide BypassRule=none Policy=hold Restrict=TRUE
  TMO=1500 run2 rs_delay_hold_pp4_all pp4 all Scope=wide BypassRule=delay Policy=hold Restrict=TRUE ;;
esac; done
for s in "$@"; do case $s in
p4nodef) # pp4 unrestricted, forward, no deferral
  TMO=1500 run2 p4_delay_forward_nodef_all pp4 all Scope=wide BypassRule=delay Policy=forward DeferRemote=FALSE
  TMO=1500 run2 p4_none_forward_nodef_all pp4 all Scope=wide BypassRule=none Policy=forward DeferRemote=FALSE ;;
esac; done
# ---- more than two vats (results3.txt) ----
run3() { local n=$1; shift; ./gen.py "$n" "$@" >/dev/null && TMO=${TMO:-1200} ./tlc.sh flush "$n.cfg" OrderingProps | tee -a results3.txt; }
for s in "$@"; do case $s in
mv_pr) # PR rule on the multi-vat workloads (Restrict, forward, no deferral)
  run3 ab_route_fwd_nodef_wB abcd wit:NoConcurrentAtB Scope=wide Policy=forward DeferRemote=FALSE
  for P in NoConcurrentAtB NoDivertDuringFlush; do run3 ab_route_fwd_nodef_rs_$P abcd wit:$P Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE; done
  run3 ab_route_fwd_nodef_rs_e2e abcd e2e Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE
  run3 ab_endall_fwd_nodef_rs_e2e abcd e2e Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE PassRule=endall
  for w in abcb babc abcdc abcdb abcda abcde; do
    run3 v_${w}_rs_ws $w wit:NoConcurrentFlushS Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE
    run3 v_${w}_rs_e2e $w e2e Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE; done
  WK=1 run3 v_abcde_rs_e2e_w1 abcde e2e Scope=wide Policy=forward DeferRemote=FALSE Restrict=TRUE ;;
mv_more)
  run3 ab_route_both_rs_e2e abcd e2e Scope=wide Policy=both Restrict=TRUE
  for w in abcd abcde abcda abcdc abcdb abcb babc; do
    run3 c2_${w}_rs_all $w all Scope=wide BypassRule=none Policy=forward DeferRemote=FALSE Restrict=TRUE; done
  for w in abcd abcde; do run3 c2_${w}_both_rs_all $w all Scope=wide BypassRule=none Policy=both Restrict=TRUE; done
  run3 ab_route_fwd_nodef_e2e abcd e2e Scope=wide Policy=forward DeferRemote=FALSE ;;
esac; done
