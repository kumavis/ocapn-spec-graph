# What this project has to say to the OCapN authors

Status: **not posted.** The owner decided on 2026-12-09 that nothing here is
sent upstream for now; it is kept as a document. Nothing in this directory
has been posted to `ocapn/ocapn`, to its pull requests or issues, or to the
test suite's repository.

There are two parts. Each stands on the pinned texts named in
`../spec/sources.json` (the CapTP draft and Implementation Guide at
`ocapn/ocapn` d05fd19, pull request 277 at its head 054a400, the test suite
at 31f0b80) and says for each claim what it rests on.

## 1. Promise shortening (pull request 277): a correction and replacement text

- [`pr277-proposal/PROPOSAL.md`](pr277-proposal/PROPOSAL.md): where the pull
  request's argument for message order falls short, and what to change.
  Every claim is marked as following from the text, from the discussion,
  from a model-checked run, or from a run built by hand.
- [`pr277-proposal/REVISED-TEXT.md`](pr277-proposal/REVISED-TEXT.md): the
  replacement specification text.
- [`pr277-proposal/SOURCES.md`](pr277-proposal/SOURCES.md): what the authors
  and reviewers wrote, quoted or paraphrased.
- Evidence: the TLA+ model (`../spec/nodes/ordering.md`,
  `../gen/ordering/`), the four-party runs (`pr277-four-party/`), the
  diagrams (`diagrams/`), and the generated TypeScript runtime replayed
  against the model (`../replay/README.md`).

In one sentence: under the pull request's rule for two shortenings at once,
a later message can still overtake an earlier one on three and four vats;
under the replacement rule (the Holder sends nothing more toward a promise
once it has answered a flush for it) no run of the model or of the runtime
lost the order.

Known limits, to say with it: the model covers fixed workloads of two to
four vats; the replacement rule's four-vat workloads are complete for one of
four; liveness on promise cycles is not established; and with the rule as
implemented, an answer that was shortened is not told to its asker until
the asker listens (`../spec/holes/session-0026.md`).

## 2. Ambiguities and gaps in the pinned texts

- [`upstream-gaps/README.md`](upstream-gaps/README.md): 36 points where the
  pinned texts are ambiguous, silent, or disagree with each other or with
  the test suite, and an implementation had to choose. One row each: the
  gap, the passage, what this project chose, and the record
  (`../spec/holes/<id>.md`) that quotes the text with file and line. They
  are ordered by how much two implementations would disagree on the wire.

The ones most likely to stop two implementations from working together:
whether resolver descriptors count toward `op:gc-exports`; `op:listen` with
two fields in the draft and three in the suite; whether the accepting side
may speak first, and whether an established session may still be aborted as
crossed hellos; whether a deposited gift outlives its gifter's session (the
Implementation Guide says it cannot; this project keeps it); and that no
timeout is specified anywhere.

Two of them are about the test suite itself and would go to its
maintainers: it exports its own resolvers from position 0, which the draft
reserves for the bootstrap object, and its `op:listen` carries a field the
draft does not have.
