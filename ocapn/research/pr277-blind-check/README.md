# Blind check of the op:flush ordering question

An agent that had seen neither the session-1 prototype
(`../flush-prototype/`) nor the revised `ordering` node modelled the op:flush
rules of CapTP pull request 277 from the pull request's text and checked the
end-to-end ordering guarantee. `REPORT.md` is its final report, written
2026-12-06. This directory is a research record: nothing here is spec, and
nothing here is locked.

## What the agent was given

It worked in a directory outside this repository holding only these files.
`REPORT.md` cites them by the paths shown.

| Path in the report | What it is | sha256 |
|---|---|---|
| `texts/CapTP-Specification-PR277-head.md` | `draft-specifications/CapTP Specification.md` at `ocapn/ocapn` pull request 277, commit `054a400` | `2986890c…ddff2768` |
| `texts/CapTP-Specification-pinned-draft.md` | the same file at the pinned commit `d05fd192be530b448e6d80c14714b9ff16644c4e` | `6f0ced6f…41b9907a` |
| `texts/ordering-node-before-flush.md` | `ocapn/spec/nodes/ordering.md` at commit `c31c92c`, the last revision before op:flush was added | `d3ad7fb3…e0f7e458` |
| `texts/tla-constraints.md` | `ocapn/spec/constraints/tla.md` | `127add2a…b8a0ddc3` |
| `base/Ordering.tla` | the locked model `ocapn/gen/ordering/Ordering.tla` (copied here as `base/Ordering.tla`) | `20976529…236566bf` |
| `../tools/tla2tools-v1.7.4.jar` | the pinned TLA+ tools that `fetch-tools` downloads to `.tools/` | `936a2620…1e050e88` |

The texts are not copied here: each is recoverable from the commit named. To
re-run, put the jar at `../tools/tla2tools-v1.7.4.jar` relative to this
directory, or edit the path in `tlc.sh`.

When it resumed on 2026-12-06, the agent was also given a one-paragraph
description of a second candidate rule, told only that it had been proposed
independently. The report
calls it **C2**. It is the working default that the revised `ordering` node
carries (hole `ordering-0025`).

## What the coordinator re-ran

Three runs, on 2026-12-06, from this directory's files:

| Run | Rule | Result |
|---|---|---|
| `rs_route_forward_pp4_e2e` | the pull request as written, scope widened | guarantee violated, 37-state trace |
| `rs_delay_forward_pp4_all` | the agent's first fix (FIX) | guarantee violated, 32-state trace |
| `rs_none_forward_pp4_all` | C2 | no error, 412,259 states |

The verdicts and trace lengths match the report. Nothing else in the report
has been re-run by anyone but the agent.

## Diagram

`traces/wide_pp3_e2e.svg` is the 31-state counterexample for the pull
request's rule (the report's section 5.2) as a space-time diagram: one
lifeline per vat, one arrow per wire message, `z` and `w` highlighted.
`node diagram.ts traces/<trace>.txt "<title>" > traces/<trace>.svg` draws any
trace of `traces/` the same way, with the renderer of the tla target.

`traces/wide_pp3_e2e.story.svg` (`python3 story.py`) is the same run drawn
for a reader: the chain of four promises named P1 to P4, the three flushes in
a colour each, the messages that only build the chain in grey, `z` and `w`
heavy, and seven numbered notes at the steps that matter. Its events are
copied by hand from the trace; the step numbers are the trace's states.

The run is the shortest for this workload: with one TLC worker (a strictly
breadth-first search) and the leanest switches that still violate the
guarantee (`Policy="forward"`, `DeferRemote=FALSE`), the counterexample is
again 31 states (2,111,531 distinct states, 2026-12-07). A chain of two
promises does not violate the guarantee once the flush trigger covers
objects (`pp2`, report section 4), so three chained shortenings are the
fewest among the workloads tried; no search over other workloads was made.

## More than two vats (added 2026-12-07)

The agent was asked whether the concurrent-shortening failure needs two
vats that alternate roles. `REPORT.md` section 11 has the workloads, every
run and a walked trace; `results3.txt` the raw lines. All runs use the
narrowing `Restrict`.

- With two shortenings on four vats (`abcd`: B shortens A's path to C while
  C shortens B's path to D) the pull request's rule holds: 1,133,464 states,
  and 7,452,355 with both forwarding policies and deferral.
- With three shortenings it is violated on three vats (25 states), on four
  (29 to 34 states) and on five vats with every vat distinct in every
  shortening (`abcde`, 32 states, one worker: a shortest run;
  `traces/abcde_route_e2e_shortest.txt`).
- The node's rule (C2) holds, completed, on `abcd`, `abcb` and `babc`; on
  the four larger workloads its runs stopped at a 20-minute limit with no
  violation (3.3 to 5.2 million states).

The coordinator ran one of the four to completion afterwards: C2 on `abcdc`,
the workload of the four-vat diagrams (`flush/c2_abcdc_rs_all.cfg`, four
workers, 66 minutes). It holds: 25,449,904 distinct states, depth 84, every
invariant and both temporal properties, no deadlock
(`results4-c2-abcdc.txt`). An earlier attempt with two workers stopped at a
110-minute limit at 22.0 million states. `abcdb`, `abcda` and `abcde` are
not completed. None of the agent's other runs has been re-run by the
coordinator.
