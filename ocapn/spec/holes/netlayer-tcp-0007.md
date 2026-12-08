---
id: netlayer-tcp-0007
kind: hole
about: [TCP-END-5, TCP-SEND-3, TCP-CLOSE-2, TCP-CLOSE-3]
found-by: adversary-code
class: contradiction
status: open
blocks: false
blocks-reason: it needs a peer that writes without reading at the moment the netlayer is closed; the fix is one sentence of the node and no code
evidence: [spec/holes/evidence/netlayer-tcp/b1-close-resets-writing-peer.test.ts.txt]
---
# After `netlayer.close()`, a peer that is writing and not reading loses the frames sent before the end, which TCP-END-5 says it reads

The adversarial code review of the second generation (2026-12-08) found no
requirement that the code breaks, and one place where two requirements
cannot both hold.

- TCP-END-5: "So the peer reads every frame sent before the end, then end
  of stream". TCP-SEND-3: "Queued bytes are written before the end of
  stream ... also when the peer is not reading".
- TCP-CLOSE-2: `netlayer.close()` "releases the socket of every connection
  of the netlayer once the bytes queued on it are written, without waiting
  for the peer's end of stream", and TCP-CLOSE-3: the process can then
  exit.

The input that tells them apart: a peer connects, stops reading, and keeps
writing (the header `200000000:` and payload bytes); the embedder calls
`send(A)` and then `await netlayer.close()`; the peer then reads. The unit
hands A to the OS and releases the socket while the peer's bytes are still
arriving, so the OS resets the connection and the peer's kernel discards
the A it had not yet read: the peer received 0 bytes and an `EPIPE` error
in 50 of 50 runs (the evidence file, which imports the unit by absolute
path). With a peer that reads, A arrives in 50 of 50 runs.

The implementation follows TCP-CLOSE-2 with "written" read as handed to
the OS, as hole `netlayer-tcp-0004` records. No implementation can wait
for such a peer without breaking TCP-CLOSE-2 and TCP-CLOSE-3. The
consequence that hole does not state: an `op:abort` a session sends just
before `netlayer.close()` is lost for a peer that is writing without
reading, and that peer sees a reset.

What the review covered without a finding: 3,200 differential cases with
real sockets against a model (frames split at every size, bad tails,
handlers that throw, close or send), six ending scenarios 50 times each,
`send` after every kind of end, re-entry from handlers, process exit with
connections in seven states, 21 odd dial hosts, the scaling of the decoder
and of `send`, and a comparison with the first generation (clean).

## Resolution

Open. For the node's next revision: in TCP-END-5 and TCP-SEND-3, say that
the consequence holds for a connection whose socket is released by the
peer's end of stream, and that after `netlayer.close()` a peer that has
not read the frames may lose them to a reset. No code changes.
