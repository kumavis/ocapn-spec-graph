# Conformance harness

The project's outside measure of progress: how many tests of the pinned
[ocapn-test-suite](../.upstream/ocapn-test-suite) pass against this runtime.

- `server.ts` serves the runtime (`gen/netlayer-tcp` + `gen/session`) on
  `127.0.0.1` with the `tcp-testing-only` transport: one vat for the process
  with one turn queue, one session per connection opened on that vat, and the
  suite's test objects, made once on the vat, at their swiss numbers in every
  session's `fetch`. It prints its locator URI when ready. It is also the
  reference for how the two units are joined. It is a stopgap until the
  `peer` unit (dialling, sturdyrefs, handoffs) exists: its sturdyref
  enlivener dials with the netlayer's `connect`, and it has no handoff layer.
- `run.ts` starts the server on an ephemeral port, runs the suite's
  `test_runner.py` once per test class (the runner cannot select a single
  test), stops the server, and prints one line per test and then
  `conformance: <passed>/<total> tests pass`.
- `pystub/stem/` is an empty stand-in for the Tor library `stem`, which the
  suite's runner imports even for TCP; it is put on `PYTHONPATH`.

## Running

```sh
npm run spec:fetch-upstream   # once: the suite lives in .upstream/ (not committed)
npm run progress              # node conformance/run.ts
```

Needs Python 3.10+ with `cryptography`. Environment:

| variable | meaning | default |
|---|---|---|
| `OCAPN_SESSION_MODULE` | session module the server loads (must export the session Contract's `createVat` and `Ref`) | `gen/session/index.ts` |
| `OCAPN_CONFORMANCE_PYTHON` | Python interpreter | `python3` |
| `OCAPN_CONFORMANCE_TEST_TIMEOUT` | seconds one test may run without a result before it is reported as hung | 90 |
| `OCAPN_CONFORMANCE_TIMEOUT` | seconds for the whole run | 600 |
| `OCAPN_CONFORMANCE_JOBS` | test classes run at once | 4 |

Exit status is 0 whenever the suite ran, whatever the count; 1 when the
harness itself failed (suite missing, server did not start or died, runner
crashed). A hung test is reported as `error` with `hung`, and the tests after
it in the same class as `not run`.

## What the number means

Each test is one behaviour the suite checks over the wire. The total is every
`test_*` method of the suite's `tests/*.py`. `pass` is the only outcome that
counts.

## Expected results

18/24 with the session engine of the second generation (`gen/session`), the
same 18 in five runs in a row, and the same 18 with the reviser's
transcription of the node; the operations both engines emitted were the same,
test for test (only the order in which two connections' ends were noticed
differed).

Pass: everything outside `tests/third_party_handoffs.py`, including

- both crossed-hellos tests. The enlivener (`gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB`)
  reads the sturdyref, uses the vat's established session with that peer if
  there is one, and otherwise dials it, opens a session with `expectedPeer`
  and answers at once with a local promise, resolved with a `fetch` question
  on the dialled session's bootstrap object once it is established (a
  handshaking session has no bootstrap Ref: `bootstrap()` throws
  `NOT_ESTABLISHED`, SES-API-3). The engine settles the crossed hellos
  (SES-HS-6): it aborts the dialled session with `CROSSED_HELLOS` when its key
  sorts first, else the suite's inbound one. When the dialled session loses,
  the enlivener uses the session that won, if it is established once the
  event has been handled; otherwise it breaks its promise.
- `test_start_session_with_invalid_version`: the netlayer now reports the
  undecodable frame through `onFrameError` while the connection can still
  send (TCP-RECV-6), so the session's `op:abort INVALID_MESSAGE` (SES-ERR-1)
  reaches the suite.
- `third_party_handoffs.HandoffRemoteAsExporter.test_handoff_receive_invalid_signature`,
  only because it expects a break: see below.

Fail, all for want of third-party handoffs (the `peer` unit's job; the
server passes no `exportHook`, `importHook` or `bootstrapMethods`):

- `HandoffRemoteAsExporter.test_valid_handoff`,
  `test_valid_handoff_wait_deposit_gift`,
  `test_handoff_receive_invalid_handoff_count`: the bootstrap object has no
  `deposit-gift` / `withdraw-gift`, so the withdrawal is broken with
  `unknown bootstrap method` (SES-BOOT-2) where the test expects `fulfill`.
- `HandoffRemoteAsReciever.test_valid_handoff_with_prior_connection`,
  `test_valid_handoff_without_prior_connection`: the greeter is handed a
  `desc:sig-envelope` (a handoff-give), which without an import hook stays a
  descriptor (SES-HOOK-2), not a reference; nothing dials the exporter, so the
  suite's `accept` times out after 5 s.
- `HandoffRemoteAsGifter.test_provides_valid_handoff_give`: the enlivener
  finds the suite's exporter session and sends `fetch` on it, but its answer
  is a question of that other session, which is not passable on the
  requester's session without an export hook (SES-EXP-3, SES-HOOK-1): the
  requester gets `break` with `unpassable value` and no `deposit-gift` is
  sent, so the test times out after 60 s waiting for one.

Timing: `op_abort.OpAbortTest.test_abort_before_setup` has passed in every
run since the netlayer lets the abort out before it ends the connection.

The suite's README says a car answers `"Vroom! I'm a …"` and the factory takes
a sequence of pairs; `tests/op_deliver.py` sends one `[color, model]` pair and
expects `"Vroom! I am a red zoomracer car!"`. The server follows the test.
