---
id: netlayer-tcp-0008
kind: hole
about: [TCP-RECV-1, TCP-RECV-6, TCP-RES-1, TCP-CONN-2, TCP-CONN-3, TCP-DIAL-1, TCP-DIAL-2, TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1, TCP-END-6, TCP-CLOSE-2, TCP-SEND-3]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/extra.json]
---
# Mutation testing of the second generation's checks: 25 faults that the 112 checks do not catch

The first mutation round of the unit (2026-12-08, `gen/netlayer-tcp/mutation.json`):
147 mechanical mutants, all run, 115 killed (37 of them by timeout), 32
survived; 55 semantic mutants written by the reviewer, 30 killed, 25
survived. Of the 57 survivors: 31 equivalent, 1 unpromised, 25 gaps.
Score 145 of 170, 85.3%.

The gaps, by requirement (each has a killing test in the evidence folder,
which fails on its mutant in 3 of 3 runs and passes on the unmutated code
in 10 or 50 of as many runs):

- TCP-RECV-1, TCP-RECV-6, TCP-RES-1: bytes received after the end are still
  pushed to the decoder (the unit holds 68 MB after 64 MiB arrive after a
  local close).
- TCP-CONN-3: a socket error after `close()` changes the `CloseInfo` from
  `local` to `socket-error`.
- TCP-DIAL-1: a closed netlayer still opens a connection before rejecting;
  port 65535 refused; a port hint with a leading zero still dialled; an
  empty `host` reported as `BAD_HINT` in place of `MISSING_HINT`'s order.
- TCP-DIAL-2: the host hint ignored and 127.0.0.1 always dialled; a host
  that makes `net.connect` throw leaves `netlayer.close()` unfulfilled.
- TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1: port 65535 refused; port 1 bound
  to an OS-assigned port while the location says 1.
- TCP-END-6: `onClose` before the queued bytes are written, on the
  frame-error, handler-error and end-of-stream paths (the checks cover
  `close()` only); one shared `CloseInfo` object for every connection.
- TCP-CONN-2: the socket ended, not destroyed, after `onConnection` throws.
- TCP-CLOSE-2: `netlayer.close()` waits for the peer's end of stream.
- TCP-RECV-6: `onFrameError` called after the connection can no longer
  send.
- TCP-SEND-3: frames dropped under backpressure.
- TCP-RECV-1: `frameOptions` not applied on outbound connections.

The unpromised survivor (`netlayer.close()` ending its connections only
after it returns) is the reading already recorded in hole
`netlayer-tcp-0004`.

A side finding about the tool: a test that starts a detached child process
leaves it running when `mutate` kills a mutant's suite on timeout; the
reviewer killed two such children by hand.

## Resolution

The reviewer's 20 killing tests are ported as `adv-` tests
(`gen/netlayer-tcp/check/adv-endings.test.ts`, `adv-send.test.ts`,
`adv-dial.test.ts`, `adv-listen.test.ts`, `adv-receiving.test.ts`, with the
helper `adv-child-recv1.ts`); nothing they assert was changed, and no
implementation file changed. Run by the coordinator, 2026-12-08: the suite
passes 132 of 132 on the code as locked, three times; all 57 survivors
were run again against it, and the 25 gaps are killed (verdict: no
unclassified survivor and no gap). Locked with `lock --regenerated`.

To promote at the node's next revision: a vector row or a stated property
for each `adv-` test.
