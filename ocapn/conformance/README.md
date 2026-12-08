# Conformance harness

The project's outside measure of progress: how many tests of the pinned
[ocapn-test-suite](../.upstream/ocapn-test-suite) pass against this runtime.

- `server.ts` serves the runtime (`gen/netlayer-tcp` + `gen/peer`, which
  brings `gen/session`) on `127.0.0.1` with the `tcp-testing-only` transport,
  and prints its locator URI when ready. It is the reference for how the
  three units are joined, and only joins them:
  - one peer for the process (`createPeer`, `spec/nodes/peer.md`
    `## Contract`), with the crypto unit's `systemRandom` as its randomness
    and one turn queue, drained after every netlayer event;
  - each inbound connection is given to `peer.accept`; the peer's `dial` is
    the netlayer's `connect`, reported on the peer's `Connection` with
    `opened` or `failed` (the `TcpError`'s code);
  - netlayer events go to the `Connection`: `onOp` to `receive`,
    `onFrameError` and a `truncated` close to `receiveInvalid`, every other
    close except `local` (a close the peer made, or the shutdown after
    `peer.close`) to `closed`;
  - the suite's test objects are made on `peer.vat` and registered with
    `peer.register` under their swiss numbers; the sturdyref enlivener is
    `peer.enliven`.

  Sessions, dialling, crossed hellos, sturdyrefs and third-party handoffs
  are all the peer's; the harness has no logic of its own for them.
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
| `OCAPN_PEER_MODULE` | peer module the server loads (must export the peer Contract's `createPeer`); lets the same harness run against another implementation of the node, for comparison | `gen/peer/index.ts` |
| `OCAPN_CONFORMANCE_TRACE` | file the server appends every operation it sends and receives to, one line each with the time and a connection number | none |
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

24/24 with the generated `peer` unit (and the generated session, netlayer
and other units under it): the same 24 in every one of about 400 runs,
sequential and with up to 16 runs at once on 4 CPUs, with and without the
trace. The same 24 with a transcription of the peer node in place of the
generated unit (`OCAPN_PEER_MODULE`); run one test class at a time, the
operations both sent and received were the same on every connection, up to
keys, signatures and ports (only the interleaving of connections differed
from run to run).

Nothing fails. Notes on what the tests exercise:

- `op_start_session` crossed-hellos tests: the suite's sturdyref makes the
  enlivener dial the suite while the suite dials the server; the session
  engine settles the crossed hellos (SES-HS-6) and the peer runs the fetch
  on the session that is established (PEER-DIAL-3).
- `test_start_session_with_invalid_version`: the netlayer reports the
  undecodable frame through `onFrameError` while the connection can still
  send (TCP-RECV-6), so the session's `op:abort INVALID_MESSAGE` (SES-ERR-1)
  reaches the suite.
- `op_deliver.test_promise_pipeline_with_break`: the car factory is sent a
  list of numbers and throws; the answer is broken with `handler failed`.
- `third_party_handoffs`: the peer is exporter (`deposit-gift`,
  `withdraw-gift` on the bootstrap object; a reused handoff count and a bad
  handoff-receive signature are answered with broken promises), receiver
  (it dials the exporter named in a handoff-give, with or without a prior
  connection, and withdraws) and gifter (a Ref of the suite's exporter
  session passed to the requester's session becomes a `deposit-gift` and a
  signed handoff-give).

Dial timeout: when the peer closes a link it dialled, the server waits 30
seconds (`OCAPN_DIAL_TIMEOUT_MS`) and then calls `failed('dial timed out')`
on that dial's Connection. The call does nothing unless the dial is still
pending, which happens only when its session lost to crossed hellos and the
connection that was kept never became established (PEER-DIAL-4,
PEER-DIAL-5). The protocol states no timeout; the number is this server's
(decision `peer-dial-timeout`).

Seen once, harmless: under heavy load the server was stopped before it had
noticed that the runners' idle connections had gone, and `peer.close` sent
them `op:abort shutdown`. The results are not affected.

The suite's README says a car answers `"Vroom! I'm a …"` and the factory takes
a sequence of pairs; `tests/op_deliver.py` sends one `[color, model]` pair and
expects `"Vroom! I am a red zoomracer car!"`. The server follows the test.
