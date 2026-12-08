---
id: session-0027
kind: hole
about: [SES-PRM-1, SES-PRM-2, SES-PRM-3, SES-RTE-1, SES-SET-1, SES-SET-2, SES-BOOT-1, SES-BOOT-2, SES-VAL-2, SES-VAL-3, SES-VAL-4, SES-EXP-3, SES-REL-2, SES-NOT-1, SES-DLV-1, SES-ERR-2, SES-ERR-3, SES-ERR-4, SES-FL-3, SES-FL-5, SES-FL-6, SES-HOOK-1, SES-HOOK-2, SES-END-3, SES-TURN-2, SES-SND-2]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [spec/holes/evidence/session/mutation-2026-12-08/extra.json]
---
# Mutation testing of the fourth generation's checks: 71 faults that the 259 checks do not catch

The first mutation round of the unit (2026-12-08,
`gen/session/mutation.json`): 1,151 mechanical mutants, all run, 951 killed
(15 of them by timeout), 200 survived; 66 semantic mutants written by the
reviewer, 49 killed, 17 survived. Of the 217 survivors: 146 equivalent (142
mechanical, 4 semantic), none unpromised, 71 gaps (58 mechanical, 13
semantic). Score 951 of 1,009 mechanical, 94.3%; with the semantic mutants
1,000 of 1,071, 93.4%.

The semantic mutants aimed at the last revision were all killed by the
suite as it stood: the start of an accepting session, one session per peer,
position 0, a Holder that forwards after a flush, a second flush for one
fulfilment, the flush faults.

The gaps, by topic (each has a killing test in the evidence folder that
fails on its mutant and passes on the unmutated code):

- Promise queues and chains (SES-PRM-1, SES-PRM-2, SES-PRM-3, SES-RTE-1,
  SES-SET-1): a promise fulfilled with a pending promise that already has
  messages or callbacks loses them; messages queued on a promise fulfilled
  with an already broken one are never broken; a cycle through a chain is
  not detected.
- Bootstrap (SES-BOOT-1, SES-BOOT-2, SES-VAL-4): a fetch also calling
  `bootstrapMethods`; a foreign Ref from `fetch`; an absent `fetch`;
  `fetch` called despite bad arguments.
- A released question (SES-EXP-3, SES-REL-2, SES-RTE-1, SES-NOT-1): still
  used as a live position after `op:gc-answers`.
- Check before apply (SES-DLV-1, SES-ERR-2, SES-ERR-3, SES-ERR-4,
  SES-FL-3): after an abort the operation goes on (a turn enqueued, the
  import hook called); `op:get` to an unknown export or a live answer.
- Ended sessions (SES-RTE-1, SES-NOT-1, SES-HOOK-1, SES-END-3, SES-TURN-2,
  SES-FL-3): the export hook still called; released questions broken; a
  waiting message or a flush turn that runs after its session ended.
- Handoff descriptors the application passes (SES-VAL-3, SES-SET-2):
  `desc:sig-envelope` and `desc:handoff-receive` written or copied wrongly.
- Structs and records (SES-VAL-2, SES-VAL-3): of two or more entries,
  written or converted wrongly.
- Frozen values (the Contract's "Values", SES-SET-2): Refs, received
  structs and records, copied descriptors, handler results, settlements.
- Flush (SES-FL-5, SES-FL-6): the response passing the target's recorded
  value and not its End when the turn runs.
- Sending (SES-SND-2, SES-VAL-3): the question's resolver export allocated
  before its arguments are written.

## Resolution

The reviewer's 53 tests are ported as `adv-` tests (13 files
`gen/session/check/adv-*.test.ts` and the helper `adv-helpers.ts`, beside
the earlier `adv-frozen-values.test.ts`); nothing they assert was changed,
and no implementation file changed. Run by the coordinator, 2026-12-08:
the suite passes 312 of 312 on the code as locked, twice; all 217
survivors were run again against it: the 71 gaps are killed (70 by a
failing test, one, the promise cycle that loops for ever, by the timeout),
the 146 equivalents survive, verdict "no unclassified survivor and no
gap". Locked with `lock --regenerated`.

To promote at the node's next revision: a vector row or a stated property
for each `adv-` test.
