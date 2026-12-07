# PR 277 on four vats: independent check of `REPLACEMENT-RUN-2.md`

Authorities: `../pr277-proposal/REVISED-TEXT.md`, cited **RT:n** by line number (and by the run's labels,
R:Shortener-1 = RT:26-34, R:Shortener-2 = RT:36-40, R:Shortener-3 = RT:42-51, R:Important-a/b/c =
RT:58-59 / RT:60-63 / RT:64-70, R:Important-last = RT:72-75, R:Holder-1/2/3 = RT:79-83 / RT:85-91 /
RT:93-96, R:Receiving = RT:118-122). For the rest, the upstream draft `CapTP Specification.md` of PR 277,
cited **Spec:n**, with its lines 410-462 and its `op:flush` "Receiving" paragraph (Spec:774-778) ignored
except in check 5, where they are cited **PR:n**. `REVIEW.md` section 5 and `REPLACEMENT-REVIEW.md` were
read for comparison only.

## 1. Verdict

- All 22 rows are supported: 16 Required (rows 12 and 16 each with a Permitted part: A's pipelining of `w` on the withdrawal's answer, and the content of C's reply to the withdrawal), 6 Permitted (the scenario's own sends, the chosen flushes, row 18). None is Not supported or Ruled out. Sessions are FIFO; the session table is right but omits the A↔C session set-up.
- The conclusion holds: once `z` is on B→C ahead of the deposit, `w` cannot be handled at C before `z`, and both end at `nC` in that order. I found no interleaving with these arrivals that loses the order.
- Five wording corrections before drawing (rows 12, 13, 16, 21, and the PR 277 paragraph); one message (session set-up A↔C) should be listed. The claim about PR 277's text is right, under the same reading `REVIEW.md` uses (C answers flush 3 at once).

## 2. Row by row

| # | Classification | Note (quoted text and correction where needed) |
|---|---|---|
| 1 | Permitted | Scenario choice. Spec:636-641, Spec:673-678 (A gives a resolve-me-desc). |
| 2 | Permitted | RT:26-29 requires the flush; RT:29-31 "the Shortener MAY instead leave the listener waiting until that promise settles". The flush is the run's choice. |
| 3 | Permitted | As row 2 (B listens on P2: `y1` carries a resolve-me-desc, setup of `REPLACEMENT-RUN.md`). That B receives flush 2 only at row 20 is a free delay on C→B. |
| 4 | Permitted | Scenario choice; Spec:195-198, Spec:645-647. It must precede A's handling of flush 1, which it does. |
| 5 | Required | RT:79-83 and RT:118-122 ("Do this without waiting"). |
| 6 | Required | Given that A sends `w` (scenario): RT:88-90 "All such messages wait at the new local promise". |
| 7 | Permitted | As row 2; P4 is on C, the Holder ("which could be the Holder", RT:27). |
| 8 | Required | RT:36-40: B "sends them on toward what the promise was fulfilled with, unless it has itself answered an `op:flush` for that reference". B has not received flush 2. |
| 9 | Required | End of B's chain (RT:44-48): P1 is fulfilled with P2, "a reference on another peer", so the end is P2. RT:49-50: "If the reference is hosted by neither the Holder nor the Shortener, this will involve a Third Party Handoff." Spec:326-331: deposit on B→C and a give to A. B→C already carries `z` (row 8), so the deposit is behind it. RT:43 "in the same step" is respected. |
| 10 | Required | Spec:688-691. Nobody listens on P4. |
| 11 | Required | RT:58-59 "It MUST send its response to the second Shortener at once." C is concurrent: flush 2 (row 3) is outstanding. |
| 12 | Required, with one Permitted choice | Withdrawal: Spec:385 "you MUST send the `desc:handoff-receive` to the Exporter's `withdraw-gift` method"; Spec:379 "Establish a connection to the Exporter if one does not exist" (not shown, see check 7). Sending `w` on the withdrawal's answer now is **Permitted**, not required: Spec:386-387 makes the withdrawal's answer the promise for the gift, RT:93-94 pipelines waiting messages "on that reference, in order", and Spec:645-647 allows a `desc:answer` target. A may also hold `w` until row 18 and send it to P2; it then reaches C after the deposit all the same. Correction C1. |
| 13 | Required | Spec:1162-1170: "A local promise is created and exported ... If the promise has not yet been deposited, wait until it has and then fulfill the promise with the gift". It is the withdrawal's promise that waits, not the message. Wording C2. |
| 14 | Required | Spec:690-691: "Messages sent to this promise MUST be delivered to the object when the promise resolves". |
| 15 | Required | RT:60-63 "every message it would send to the second Shortener's promise waits at the new local promise ... This includes messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to the second Shortener." Also RT:38-40 and RT:85-89. |
| 16 | Required (routing of `w`); Permitted (the reply to A) | Spec:1169-1170 fulfils the withdrawal's promise with the gift, P2; Spec:690-691 releases `w` to it; P2 leads to P3, which C may no longer address (RT:86-89 "whether the message is its own or one it is forwarding for another peer"), so `w` waits at `nC` behind `z` (RT:89-90). The reply "here is P2" is one permitted reading: the base text says only that the result "should be delivered to the specified resolver object when available" (Spec:696-697), and for `op:listen` that a promise fulfilled with a promise on the same peer is not reported until settled (Spec:751-754). C may equally reply later with `c2`. No flush is due either way: RT:32-34 "A promise fulfilled with a promise or an object hosted by the Shortener itself ... does not require an `op:flush`". Wording C3. |
| 17 | Required | End of D's chain: P3 → P4, a reference on another peer (RT:44-48). P4 is hosted by the Holder, so no handoff (RT:49-50). |
| 18 | Permitted | Follows the reply chosen at row 16. |
| 19 | Required | RT:93-94; Spec:690-691. P4 was fulfilled with `c2` at row 10. |
| 20 | Required | RT:79-83 ("whatever `op:flush` messages of its own are outstanding" — none here), "MUST NOT wait". |
| 21 | Required | The end of the chain is `c2`, but the sentence that gets there is RT:67-68, not the definition at RT:44-48 alone. Read alone, RT:45-48 stops at P3 (P2 is fulfilled with P3, "a reference on another peer"). RT:48-49 defers: "unless the Shortener has answered an `op:flush` for that reference since (see below)", and RT:67-68 settles it: "If the new local promise has been fulfilled since, the end of the chain is found from what that promise was fulfilled with, as above." From P4: a promise C hosts, fulfilled, leading to `c2`, "an object the Shortener hosts". Passing it is allowed: no handoff (RT:49-50), and nothing waits at `nC` any more (RT:68-70 forbids only references "beyond a promise at which messages it has received may still be waiting"). Citation C4. |
| 22 | Required | RT:93-94. Nothing waits at `nB`. |

## 3. Checks 2 to 7

### 3.2 Sessions and order

Every message is on the session its row names. Receive order equals send order on all eight sessions:
A→B 2, 8, 9; B→A 5, 12; B→C 3, 15, 16, 21; C→B 20, 22; C→D 7, 17; D→C 10, 11, 19; A→C 13, 14; C→A 18.

- `z` and the deposit on B→C: `z` sent at row 8, deposit at row 9, so C receives `z` (15) before the deposit (16). Forced: `z` precedes response 1 on A→B (rows 4, 5), and B forwards `z` when it handles it (RT:36-38), before it handles response 1.
- The withdrawal and `w` on A→C: both sent at row 12, withdrawal first; received 13, 14.
- Flush 2 on C→B: sent at row 3, nothing else is on C→B until row 21, so its arrival at row 20 is a free delay. B's row 9 is right for B's knowledge at that point; R:Holder-1 (RT:79-80) applies at row 20 even though B is no longer a Shortener.
- Missing from the table: the `op:start-session` exchange on A→C and C→A that must precede the withdrawal unless A and C already have a session (Spec:379).

### 3.3 The handoff rows

- **May A pipeline `w` early?** Yes, permitted. The withdrawal is an `op:deliver` with an answer position (Spec:527-537); "When a message is sent with an `answer-pos` specified, the promise on the remote session can then be referenced and messaged with the `desc:answer` descriptor" (Spec:195-197); Spec:386-387 makes that answer "resolve to the deposited gift". Not required: A may wait for row 18.
- **What the Exporter does.** Spec:401-402: "If the gift has already been deposited return the gift; otherwise return the gift when it is received." Spec:1164-1170: create and export a local promise, verify, and if the gift is not deposited "wait until it has and then fulfill the promise with the gift". So the withdrawal is handled at once; its promise stays unresolved.
- **Messages pipelined on it.** Spec:690-691: "Messages sent to this promise MUST be delivered to the object when the promise resolves (unless the promise breaks)." So `w` at C can neither be delivered nor routed onward before the deposit arrives.
- **Deposit before `z`?** Impossible: both on B→C, `z` first (3.2).
- **Routing at row 16.** The gift is P2 (C's answer for `y1`, deposited by B). P2 is fulfilled with P3, and C fulfilled its resolver for P3 with `nC` at row 11, so the only place `w` can go is `nC`, behind `z` (RT:89-90 "in the order the Holder handles them"). Row 16 is right.

### 3.4 The rows that rest on the replacement text

- **Row 9.** Flush 2 unreceived, so B has answered no flush for P2: RT:44-48 give P2 on C as the end; RT:49-50 "If the reference is hosted by neither the Holder nor the Shortener, this will involve a Third Party Handoff." Settled.
- **Row 15.** RT:61-63 "This includes messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to the second Shortener." Also RT:38-40 "they then wait at its new local promise". C must hold `z` at `nC`. Settled.
- **Row 21.** RT:67-68 (quoted at row 21) settles `c2`; RT:45-48 alone would stop at P3 (section 5, U1). C may pass an object it hosts: RT:47 lists "an object the Shortener hosts" as an end, and RT:49-50 requires a handoff only for a reference hosted by neither Holder nor Shortener.

### 3.5 The claim about PR 277's text

Each step checked against PR:429-462:

1. "At row 15 C forwards `z` to D, behind response 3." Right: PR:442-444 "the first Shortener MUST continue to forward any messages from the Holder to the second Shortener until the first Shortener receives the flush response from the Holder". C has not received response 2. Response 3 was sent at row 11, so `z` is behind it on C→D. This presumes C answered flush 3 at once at row 11; PR 277 neither requires nor forbids that (the reading `REVIEW.md` calls A1(i)). The arrivals are stated as the same, so the presumption is part of them.
2. "At row 16 `w` goes to C's new local promise." Right: `w` is from A, not from C's Holder B, so PR:447-448 applies, "the first Shortener MUST still prevent any other messages from being sent through to the second Shortener", together with PR:454-455.
3. "D answers response 3 before `z` reaches it." Forced by FIFO on C→D. PR:436-438: D fulfils `nC`'s resolver with P4 (Holder = Terminator, no handoff), on D→C. Only then does D receive `z` and forward it to P4, on D→C behind "`nC` := P4".
4. "`w` is delivered when '`nC` := P4' arrives, and `z` comes back from D afterwards." Right: PR:460-462 pipelines `w` on P4 = `c2`; `z` arrives later on D→C. So with these arrivals `w` reaches `c2` before `z`. Given that D handles its messages in arrival order, the loss is forced, not a race (unlike `REVIEW.md` section 5, where it was a race).

The run's "What differs" table should also mark row 19 (under PR 277 only `w` is delivered there), and its claim "Rows 9, 12 to 14 and 16 ... are the same under both texts" is right (row 16: PR:447-448 there, RT:86-90 here).

### 3.6 Trying to break the conclusion

Given C receives `w` before `z` (rows 13-15):

- **The deposit.** It is on B→C behind `z`; B forwards `z` before it handles response 1 (RT:36-38, A→B FIFO), and the deposit is sent while handling response 1 (RT:43). C can release `w` only at the deposit (Spec:1169-1170, Spec:690-691). Holds.
- **`nC` resolves before `z` arrives** ("`nC` := P4" on D→C overtakes `z` on B→C). Then `z` at arrival goes P2 → P3 → `nC` → P4 → `c2` and is delivered at once; `w` is released only by the later deposit and follows the same path. Holds, by B→C FIFO and Spec:1169-1170.
- **`z` arrives at C before C has answered flush 3.** RT:38-39: C forwards `z` to D. If the deposit also comes before flush 3, `w` follows `z` on C→D; D forwards both on D→C in order (RT:36-38, as Shortener of S3). If flush 3 is answered between them, response 3 is behind `z` on C→D, so D forwards `z` on D→C before it sends "`nC` := P4"; `w` waits at `nC` (RT:86-90) and is released only by that message (RT:93-94). Holds. RT:90-91: "when the response arrives, every message the Holder sent to the flushed promise has arrived before it."
- **D defers its flush** (RT:29-31). D listens on P4, learns `c2`, and "This paragraph then applies to what the promise settled to" (RT:31-32): `c2` is an object on another peer (the Holder), so the flush is still sent, only later. That reduces to the previous case. Holds.
- **A holds `w` until it has P2** (row 12 alternative). `w` reaches C after "here is P2", which C sends only after the deposit. Holds.
- **C replies to the withdrawal with something beyond `nC`.** RT:68-70 forbids this only for the Holder's new resolver; for the withdrawal's answer RT:32-34 keeps A's path through C (the answer is fulfilled with P2, on C). And `w` is already at C. Holds in this run; see U2.

I found no way to lose the order.

### 3.7 Anything missing

- The `op:start-session` exchange on A↔C before row 12, unless a session already exists (Spec:379, Spec:476-477). The run should list it or state that the session exists.
- Nothing else. No further flush is due: `nA`, `nC`, `nB` are each shared with nobody who listens; the withdrawal's answer is fulfilled with a promise C hosts (RT:32-34). `op:gc-*` omissions are harmless.

## 4. Corrections before the run is drawn

- **C1, row 12, Event:** replace "`nA` resolves to the withdrawal's answer, so `w` is pipelined on it: sent on A→C" with "opens a session with C if it has none; `nA` resolves to the withdrawal's answer, and `w` is pipelined on it: sent on A→C (permitted: A may instead hold `w` until row 18 and send it to P2; it then reaches C after the deposit all the same)". Rule: add "Spec:Handoffs (Receiver: MUST send the withdrawal)".
- **C2, row 13, Event:** replace "The deposit has not arrived: the withdrawal waits" with "The deposit has not arrived: C creates the withdrawal's promise and leaves it unresolved until the deposit arrives". Also the intro (lines 12-13): replace "its rule that a withdrawal that arrives before its deposit waits for the deposit" with "its rule that the Exporter fulfils a withdrawal that arrives before its deposit only when the deposit arrives, and the rule of `op:deliver` that messages sent to an unresolved answer wait until it resolves".
- **C3, row 16, Event:** replace "Sends \"here is P2\" on C→A" with "Fulfils A's resolver for the withdrawal: here with P2 (C may instead wait and reply with `c2`; no flush in either case, P2 being C's own)". Rule: add "R:Shortener-1 last sentence".
- **C4, row 21, Rule:** replace "R:Shortener-3 (the end of the chain as defined there), **R:Important-c**" with "**R:Important-c** (\"If the new local promise has been fulfilled since, the end of the chain is found from what that promise was fulfilled with\"), then R:Shortener-3's definition from P4".
- **C5, the PR 277 paragraph:** after "at row 15 C forwards `z` to D, behind response 3" add "(PR 277 lets C answer flush 3 at once, as at row 11, without requiring it)"; end the paragraph with "D handles response 3 before `z`, so the loss is forced, not a race". In the "What differs" table add row 19: "PR 277: `w` is delivered to `c2`, `z` is still on its way back from D | Replacement: `z`, then `w`".
- **C6, "Not shown" and the session table:** add "the `op:start-session` exchange on A↔C before row 12, if A and C have no session yet".

## 5. Where the replacement text is unclear or silent

- **U1. End of the chain through a flushed reference (row 21).** RT:45-48 follows only "a promise the Shortener hosts that has itself been fulfilled" and stops at "a reference on another peer". P3 is such a reference, so read alone the definition yields P3, which RT:68-69 then forbids ("MUST NOT pass the second Shortener's promise"). The run is right only through RT:48-49 "(see below)" and RT:67-68. Suggest adding to RT:45-48: "A reference on another peer for which the Shortener has answered an `op:flush` is followed through the new local promise it created."
- **U2. "Fulfilled with" in R:Shortener-1 for a chain of the Shortener's own promises.** RT:32-34: "A promise fulfilled with a promise or an object hosted by the Shortener itself keeps the Holder's path through the Shortener and does not require an `op:flush`." The withdrawal's answer is fulfilled with P2 (C's), which leads to P3 on D. In this run C has answered flush 3, so it does not matter. Had the deposit arrived before flush 3, it is unclear whether C must flush A (following the chain) or not (P2 is its own). Either keeps the order of messages already at C. The text should say whether the chain is followed, as RT:44-48 does for the end of the chain.
- **U3. Base text, not the replacement: what and when C tells A at row 16.** Spec:696-697 "should be delivered to the specified resolver object when available" against Spec:751-754 (no report of a same-peer promise until settled). The run's "here is P2" is one reading.
- **U4. Silence that the run relies on correctly.** The replacement text does not mention handoffs beyond RT:49-50. The order in this run rests on two base rules it does not restate: the deposit is sent in the step that handles the response, so behind every message forwarded earlier on the same session (RT:43 gives the step, Spec:335-337 the session), and pipelined messages wait at an unresolved withdrawal (Spec:690-691, Spec:1169-1170). A sentence in RT:49-51 saying so would make the argument checkable from the replacement text alone.
