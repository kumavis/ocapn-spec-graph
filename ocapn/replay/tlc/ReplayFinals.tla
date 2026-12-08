---------------------------- MODULE ReplayFinals ----------------------------
(* Harness module (replay/, not part of the ordering unit): prints `delivered` *)
(* in every Done state, so that the set of final delivery orders the model     *)
(* reaches can be compared with the engine's. Uses only names the ordering     *)
(* node's Contract gives a property module (Done, delivered).                  *)
EXTENDS Ordering, TLC

FinalsShown == Done => PrintT(<<"FINAL", delivered>>)
=============================================================================
