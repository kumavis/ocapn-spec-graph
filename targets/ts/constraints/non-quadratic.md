---
id: non-quadratic
kind: constraint
scope: all
targets: [ts]
check: scaling-test
---
# No quadratic behaviour

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.

- **NQ-1** Time and memory are O(n log n) or better in the size of any input
  an untrusted party controls (bytes received, element counts, nesting
  depth), unless the node's contract states a different bound.
- **NQ-2** Recursion depth driven by input an untrusted party controls is
  bounded by an explicit limit stated in the node's contract; exceeding it is
  a reported error, not a stack overflow.

Check: each unit's checks include a scaling test for the inputs an untrusted
party controls, named `NQ-1: ...`:

- run the operation at size n and at 8n and assert that the ratio of the two
  times is below 24 (linear gives about 8, n log n a little more, quadratic
  about 64);
- measure CPU time with `process.cpuUsage` (user + system), not wall-clock
  time, take the best of a few repetitions, and choose n large enough that the
  smaller run is well above timer resolution;
- the test must stay green with several suites running in parallel on the same
  machine (verify by running four copies at once);
- give the test a time budget: abort the 8n run (or skip it, failing the test)
  once it has used a fixed multiple of the n run's time, so a quadratic
  implementation fails in seconds instead of running for hours.

The tool checks only that a test named `NQ-1: ...` exists; what it measures is
the check writer's responsibility.

A choice, not the method: it guards code that reads input from parties it
does not trust (bytes received, uploaded files, request bodies). The tool
requires an `NQ-1` test in every unit in scope, whether or not the unit reads
such input, so narrow `scope` to the units that do. The ratio of 24 and the
four-copy rule held on the project this entry was written for; they are not
measured limits.
