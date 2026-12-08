# Conformance harness

The project's outside measure of progress: how many tests of the pinned
[ocapn-test-suite](../.upstream/ocapn-test-suite) pass against this runtime.

- `server.ts` serves the runtime (`gen/netlayer-tcp` + `gen/session`) on
  `127.0.0.1` with the `tcp-testing-only` transport, one session per
  connection, and the suite's test objects at their swiss numbers. It prints
  its locator URI when ready. It is also the reference for how the two units
  are joined.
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
| `OCAPN_SESSION_MODULE` | session module the server loads | `gen/session/index.ts` |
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

## Expected failures

Observed with the first runtime slice (one netlayer, one session per
connection, no peer-to-peer dialling, no handoffs): 15/24.

Need the multi-session layer (a peer that dials other peers) and the
**sturdyref enlivener** (`gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB`, not served, so
fetching it breaks with `unknown swiss number` and the test fails inside
`fetch_object`):

- `op_start_session.OpStartSessionTest.test_crossed_hellos_mitigation_aborts_inbound`
- `op_start_session.OpStartSessionTest.test_crossed_hellos_mitigation_outbound_aborts`
- `third_party_handoffs.HandoffRemoteAsGifter.test_provides_valid_handoff_give`

Need third-party handoffs:

- `third_party_handoffs.HandoffRemoteAsExporter.test_valid_handoff`,
  `test_valid_handoff_wait_deposit_gift`, `test_handoff_receive_invalid_handoff_count`:
  the bootstrap object has no `deposit-gift` / `withdraw-gift`, so the
  withdrawal breaks with `unknown bootstrap method` where the test expects
  `fulfill`. (`test_handoff_receive_invalid_signature` passes only because it
  expects a break.)
- `third_party_handoffs.HandoffRemoteAsReciever.test_valid_handoff_with_prior_connection`,
  `test_valid_handoff_without_prior_connection`: the greeter is handed a
  `desc:sig-envelope` (a handoff-give) instead of a reference; the runtime
  cannot dial the exporter, so the suite's `accept` times out after 5 s.

Not a missing layer:

- `op_start_session.OpStartSessionTest.test_start_session_with_invalid_version`:
  the suite sends `captpVersion` `"invalid-version-number"`. The messages
  frame decoder rejects it (`UNSUPPORTED_VERSION`), so the netlayer ends the
  connection with `frame-error` and writes nothing (TCP-RECV-3, TCP-END-3)
  before the glue hears of it; the session's `op:abort INVALID_MESSAGE`
  (SES-ERR-1) has no open connection left to go on. The suite expects an
  `op:abort` and reads end of stream instead.

Timing-dependent:

- `op_abort.OpAbortTest.test_abort_before_setup` passed in every full run so
  far but fails about half the time when run alone (`BrokenPipeError`). The
  suite sends `op:abort` and then `op:start-session`; the session ends and the
  netlayer closes the socket without waiting for the peer (TCP-END-3), so if
  the start-session arrives after the close the kernel resets the connection
  and the suite's next write fails with `BrokenPipeError`, which the test
  does not accept (it accepts `TimeoutError` or `ConnectionAbortedError`).

The suite's README says a car answers `"Vroom! I'm a …"` and the factory takes
a sequence of pairs; `tests/op_deliver.py` sends one `[color, model]` pair and
expects `"Vroom! I am a red zoomracer car!"`. The server follows the test.
