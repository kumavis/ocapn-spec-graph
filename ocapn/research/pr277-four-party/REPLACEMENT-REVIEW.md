# PR 277 on four vats: independent check of `REPLACEMENT-RUN.md`

Authority: `../pr277-proposal/REVISED-TEXT.md` (cited **RT:n** by line number, and by the run's own
labels R:Shortener-1 etc.), and for everything it does not restate the upstream draft
`CapTP Specification.md` of PR 277 (cited **Spec:n**), with its lines 410-462 and the `op:flush`
"Receiving" paragraph ignored. `REVIEW.md` section 5 was read for the comparison only.

## 1. Verdict

- All 20 rows are supported by the replacement text: 15 are Required, 5 are Permitted choices of the scenario. None is Not supported or Ruled out. Sessions are FIFO and the session table is right.
- Rows 10, 13 and 14 are what the text requires. But one sentence of the text (R:Shortener-3, on handoffs) literally contradicts "no handoff" at rows 10 and 14. That is a defect of the text, not of the run.
- The ordering claim holds in every interleaving I tried (9 families, section 3.5). The run's own argument is incomplete, though: it covers only interleavings shaped like the run. It should be replaced before the run is shown. The setup also omits two listeners that rows 3 and 7 depend on.

## 2. Row by row

| # | Classification | Note (quoted text and correction where needed) |
|---|---|---|
| 1 | Permitted | Scenario choice; Spec:636-641, Spec:673-678 (A gives a resolve-me-desc, so it is the listener on P1). |
| 2 | Permitted | The flush is a choice. RT:27-28: "If the promise was fulfilled with a promise, the Shortener MAY instead leave the listener waiting until that promise settles." The run chooses the flush. The citation is right. |
| 3 | Permitted | Same as 2. It also needs B to be the listener on P2. RT:25-27 sends the flush only when the Shortener "would notify the listener's resolver for the Shortener's promise" and makes it target "that resolver". The setup does not say that `y1` carries a resolve-me-desc. See correction K1. |
| 4 | Permitted | Scenario choice (Spec:195-198, Spec:645-647). The only timing constraint is that A sends it before it handles flush 1. |
| 5 | Required | RT:69-73, RT:108-112. The target resolver is A's resolve-me resolver for `x`, so A's promise for `x`'s answer now leads to `nA`. |
| 6 | Required | Given that A sends `w` (scenario): RT:75-80, "All such messages wait at the new local promise". |
| 7 | Permitted | Same as 2 (MAY wait instead). It needs C to be the listener on P3 (see K1). "which could be the Holder" (RT:25) and RT:15 (Holder = Terminator) are the right citations. |
| 8 | Required | Given that `z` reaches B before flush 2, which is a free interleaving: RT:32-34. B is Holder of nothing yet for P2, so ordinary routing of P1 to P2 applies. |
| 9 | Required | RT:44-47, RT:49-50, RT:69-73. B is concurrent: flush 1 is outstanding, and flush 2 is "for the promise it is shortening to" (P2). |
| 10 | Required | RT:55-57: "If its new local promise is still unresolved, that is the new local promise." RT:59-60 forbids P2. "No handoff" follows from Spec:304-306 and Spec:326-328, because `nB` is B's own export and not "imported from a different session". RT:40-41 literally says otherwise (see section 5, defect T1). "Sends 'P1 is `nB`'" names the effect, not the message: see K3. |
| 11 | Required | `y3` precedes flush 3 on D→C, and Spec:688-691 applies. The citation "R:Shortener-1 last sentence" is loose. Nobody listens on P4 and no shortening of P4 is under way, so the Shortener section does not apply. Cite Spec:688-691 only (K4). |
| 12 | Required | RT:49-50 ("MUST send its response ... at once") and RT:69-73. C is concurrent: flush 2 is outstanding until row 14. |
| 13 | Required | RT:51-54 and RT:77-80. Arriving after row 12 is a free interleaving (B→C against D→C). |
| 14 | Required | RT:55-57 and RT:59-60, as for row 10, including the same handoff defect and the same label issue. |
| 15 | Required | RT:36-42. The Holder (C) hosts P4, so even RT:40-41 taken literally gives no handoff. D does not listen on P4, so P4's fulfilment is unknown to D and the end of D's chain is P4. |
| 16 | Required | RT:83-86. |
| 17 | Required | RT:83-84. Nothing waits at `nB`. B shares `nB` with A, but no flush is due because A does not listen (RT:25-27 "and it would notify the listener's resolver"; RT:63-65 "and the Holder listens on it"). The row should say so (K5). |
| 18 | Required | Spec:159-161 and Spec:690-691 (a message to a resolved promise follows its resolution). Rows 17 and 18 may arrive in either order. If `w` comes first, it waits at `nB` and RT:83-84 applies. |
| 19 | Required | RT:83-84. `nC` (shared with B) now leads to P4 on C itself. That needs no flush (RT:28-30) and a notification only if B listens (K5). |
| 20 | Required | Spec:690-691. Rows 19 and 20 may arrive in either order. If `w` comes first, it waits at `nC` behind `z` (RT:83-84). |

## 3. Checks 2 to 6

### 3.2 Sessions and order

Every message is on the session the row names. The table at the end agrees with the rows and lists every
message. Each receive follows its send. Receive order equals send order on all six sessions:
A→B 2, 8, 10, 18; B→A 5, 16; B→C 3, 13, 14, 20; C→B 9, 17; C→D 7, 15; D→C 11, 12, 19. The run sends no
`op:gc-*` messages and no `op:listen` messages beyond the resolve-me-descs. Both omissions are harmless for ordering.

### 3.3 The three new rows

- **Row 10.** RT:55-57 settles it: "When the response from its own Holder arrives, the first Shortener fulfills the Holder's new resolver with the reference at the current end of its chain. If its new local promise is still unresolved, that is the new local promise." RT:59-60 excludes the alternative: "The first Shortener MUST NOT pass the second Shortener's promise". RT:84-85 confirms it: "The reference may be a promise hosted by the Shortener itself".
  - Pulling the other way: RT:37-39 says "This is the shorter reference the op:flush was sent for, unless that reference has itself been resolved since (see below)". The "(see below)" points to the Important paragraph, so it agrees. RT:40-41 does pull the other way: "If the Holder and the peer hosting that reference are not the same peer, this will involve a Third Party Handoff". Here A ≠ B, so read literally it demands a handoff of B's own promise. Base handoffs exist only for a reference "imported from a different session" (Spec:304-306), so the run is right and the sentence is wrong (T1).
- **Row 13.** RT:51-54 settles it: "every message it would send to the second Shortener's promise waits at the new local promise ... This includes messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to the second Shortener." RT:77-79 says the same: "whether the message is its own or one it is forwarding for another peer".
  - Pulling the other way: RT:32-34 says "the Shortener MUST continue to forward any promise pipelining messages received from the Holder to the promise being shortened". Read alone, "forward" suggests sending `z` on to D, which was PR 277's reading. The closing clause "as it does any other message sent to that promise" reconciles the two, because any other message to P2 now waits at `nC`. This is reconcilable but should be made explicit (T2).
- **Row 14.** RT:55-57 and RT:59-60 settle it, as for row 10. P3 is "the second Shortener's promise", so passing it is ruled out. RT:40-41 pulls the other way, as for row 10 (B ≠ C).

### 3.4 Anything missing

The text requires no message the run omits. I checked the following:

- **Further flushes.**
  - `nA` → `nB` (row 16): `nA` is shared with nobody, so no flush.
  - `nB` → `nC` (row 17): `nC` is on another peer, but RT:25-27 and RT:63-65 require a flush only if A listens on `nB`.
  - `nC` → P4 (row 19): P4 is hosted by C itself, so RT:28-30 applies and there is no flush in any case.
- **Can A not listen?** Yes. Spec:680-682 makes `op:listen` optional ("can be sent"). Spec:731-733 says further listens "should be sent" only "if future notifications are desired". The flush to A at row 5 consumed A's resolve-me resolver, so A has no standing listener on `nB`. That A does not listen is a permitted choice and a matter of reading. An implementation that listens automatically on every imported promise would trigger a fourth flush, from B to A. That flush preserves the order: B forwards A's messages to `nB` while it waits, and afterwards passes `nC` by a handoff deposited behind them.
- **Listener notifications.** If B listens on `nC`, row 19 adds a C→B fulfilment (`nC` is `c2`). That message is harmless. The run should state that B does not listen (K5/K6).
- **D when P4 is fulfilled.** D sent `y3` without a resolve-me-desc and does not listen, so D does nothing. After row 15, D has no outstanding role.
- **Setup gap.** The flushes at rows 3 and 7 target "the listener's resolver" (RT:25-27). So B must listen on P2 and C on P3. The setup never says so, while `REVIEW.md` does (`rB_P2`, `rC_P3`). See K1.

### 3.5 The ordering argument

**Step by step.**

1. "`z` is on B→C before response 2": true in the run (rows 8 and 9), but not in every interleaving (I2 below).
2. "C sends '`nB` := `nC`' only after it has received response 2, so after it has received `z`": true when `z` precedes response 2 on B→C.
3. "`w` can leave B toward C only after B has received '`nB` := `nC`'": true only when `w` goes through B. It fails in I5, where `w` goes A→C directly.
4. "At C both are routed to `nC`": fails in I6, where `z` has already left C for D before C answered flush 3.

So the argument proves the claim only for interleavings shaped like the run. The claim itself survived
every case I tried.

**Interleavings tried** (in each, `z` and `w` follow the same chain: P1, P2, P3, P4, `c2`).

- **I1 (the run).** Order holds. Decided by RT:51-54 and RT:83-84.
- **I2: `z` reaches B after B answered flush 2.** `z` waits at `nB` (RT:77-79, RT:51-52). Response 1 follows `z` on A→B.
  - (a) If `nB` is still unresolved, B passes `nB`, and `w` queues at `nB` behind `z` (RT:56-58).
  - (b) If `nB` is already fulfilled with `nC`, `z` was pipelined on B→C when that happened (RT:83-84). B then passes `nC` (RT:58-59) by a handoff whose deposit goes on B→C after `z`. C returns the gift only after the deposit (Spec:401-402), so `w`, on A→C, reaches `nC` after `z`. Order holds.
- **I3: `w` leaves A before flush 1 arrives.** `w` follows `z` on A→B to P1, and B treats both alike. If flush 2 arrives between them at B, `z` goes on B→C to P2 and `w` waits at `nB`. `nB` resolves only from C's answer to response 2, which follows `z` on B→C. Order holds.
- **I4: `w` leaves A late (after `nA` is resolved).** `w` goes to `nB`, or to what `nB` became. Same as I1 or I2. Order holds.
- **I5: response 1 reaches B before flush 2 (B not concurrent).** B passes P2 on C by a handoff (RT:36-42), with the deposit on B→C after `z`. `w` goes A→C to P2 after the gift is returned, so after C has handled `z`. At C, `w` is routed exactly as `z` was: either to `nC` behind `z`, or to D behind `z`. Order holds, but `w` never passes through B. This case is not covered by the run's argument.
- **I6: `z` reaches C before flush 3.** C forwards `z` to P3 on C→D (RT:32-34; nothing to wait at yet). C then answers flush 3 on C→D behind `z`. D receives `z` first and forwards it to P4 on D→C (RT:32-34, D awaiting response 3). D then sends "`nC` := P4" on D→C behind it. `w` reaches `nC` and waits until that arrives, so `z` is at P4 first. Order holds. This case is not covered by the run's argument.
- **I7: `nC` resolved (row 19) before `z` reaches C.** `z` goes P2 → P3 → `nC` → P4 and is delivered at once. At response 2, C passes P4 ("If the new local promise has been fulfilled since", RT:58-59). `w` arrives later by any route. Order holds.
- **I8: D defers flush 3 (RT:27-28 MAY).**
  - C has no `nC`. It forwards `z` to P3 on C→D. At response 2, C passes P3 on D by a handoff deposited on C→D after `z` (RT:36-42; not the Important case).
  - `w` reaches D after the withdrawal, so after `z`. D forwards both to P4 on D→C in order.
  - If D later flushes (once P4 settles to `c2`, an object on C), the cases above apply.
  - Order holds.
- **I9: response 3 and "`nC` := P4" at other times relative to `z`.** Either `z` reaches C before C answers flush 3 (I6), or after it, in which case `z` waits at `nC`, or passes through it if `nC` has resolved (I1, I7). In each case the arrival of "`nC` := P4" at C follows `z`'s arrival at P4, or else `z` is queued at `nC` ahead of `w`. Order holds.

The common mechanism is threefold. A Holder sends nothing to a flushed promise after its response
(RT:77-81). A Shortener never passes a reference beyond where messages it received may still wait
(RT:59-61). A passed third-party reference is deposited behind everything the passer has already sent
to that host. **I found no interleaving that loses the order.** This is a hand case analysis, not a
model-checked proof.

### 3.6 The comparison table

- **Row 10.** Correct for both runs (REVIEW rows 10 and 16-17: deposit on B→C, withdrawal on A→C).
- **Row 13.** Correct (REVIEW rows 12-13).
- **Row 14.** Correct (REVIEW row 14).
- **"16-20".** Correct in substance, but the PR 277 events are rows 16-22 of `REVIEW.md`, and `w` is first there only by a free race. REVIEW: "The run shows that the text permits the violation, not that it forces it." The row should say so (K8).

## 4. Corrections before the run is drawn

- **K1 (Setup, the `y1` and `y2` bullets).** Add: "`y1` carries a resolve-me-desc, so B is the listener on P2. `y2` carries one, so C is the listener on P3. `y3` carries none: D does not listen on P4."
- **K2 (rows 2, 3, 7, Rule column).** Append: "(the flush is chosen; R:Shortener-1 lets the Shortener wait instead)".
- **K3 (message labels).** Use the actual resolver fulfilments, which the diagram will show as arrows:
  - Row 10: "Sends '`nA` := `nB`' (fulfils A's new resolver with `nB`) on B→A".
  - Row 14: "Sends '`nB` := `nC`' on C→B".
  - Row 15: "Sends '`nC` := P4' on D→C".
  - Rows 16, 17, 19 and the session table: the same labels.
  - Rows 10 and 14, Rule column: add "no handoff: `nB` (`nC`) is the Shortener's own export, Spec 'Third Party Handoffs' (a reference imported from a different session)".
- **K4 (row 11, Rule column).** Replace "ordinary delivery; R:Shortener-1 last sentence (its own object: no flush)" with "ordinary delivery (`op:deliver` Receiving); nobody listens on P4".
- **K5 (rows 17 and 19, State after).**
  - Row 17: add "no flush to A: A does not listen on `nB` (R:Shortener-1, R:Important-last)".
  - Row 19: add "`nC` now leads to P4 on C itself: no flush (R:Shortener-1 last sentence); B does not listen on `nC`".
- **K6 ("Not shown").** Add "B does not listen on `nC`; no `op:gc-*` messages are shown."
- **K7 ("Why the order holds").** Replace the paragraph with the argument of section 3.5: the three-part mechanism plus the case list I1-I9 (at least I2, I5, I6), or restrict the heading to "in every interleaving in which B answers flush 2 after `z` and before response 1, and C answers flush 3 before `z`". As written, the heading claims more than the paragraph proves.
- **K8 (comparison table, last line).** Change "16-20" to "16-20 (REVIEW rows 16-22)". In the PR 277 column, add "(in that run: the race at C is free)".

## 5. Places where the replacement text is unclear or silent

- **T1 (RT:40-41).** The text says: "If the Holder and the peer hosting that reference are not the same peer, this will involve a Third Party Handoff."
  - Read literally, this demands a handoff when the reference is the Shortener's own new local promise. The Important paragraph requires passing exactly that (RT:56-57; RT:84-85 "a promise hosted by the Shortener itself").
  - Fix: "If the reference is hosted by neither the Holder nor the Shortener, this will involve a Third Party Handoff."
- **T2 (RT:32-34).** The text says: "MUST continue to forward any promise pipelining messages received from the Holder to the promise being shortened, as it does any other message sent to that promise."
  - The verb "forward" invites the PR 277 reading (send on to the Terminator). That conflicts with RT:53-54 "MUST NOT forward its Holder's messages to the second Shortener".
  - Fix: "MUST continue to handle ... exactly as it handles any other message sent to that promise (including, in the case below, holding it at a new local promise)".
- **T3 (RT:37-38 against RT:58-59).** "the reference at the current end of its chain" against "it is the reference that promise was fulfilled with".
  - One step or the whole chain? In I7, C could pass P4 or `c2`, and with listeners B could pass `nC`, P4 or `c2`. Ordering is unaffected here, but "chain" is undefined.
- **T4 (RT:13).** The text says: "Terminator: The peer hosting the promise or object that the Shortener will be passing to the Holder." Under the Important case the Shortener passes its own promise, so the Terminator is the Shortener itself. The Notes (RT:15-20) do not mention that case.
- **T5 (RT:27-28).** The text says: "the Shortener MAY instead leave the listener waiting until that promise settles."
  - It does not say how the Shortener learns of the settlement (it must `op:listen` itself).
  - It does not say that the flush rule applies again when the settled value is on another peer (I8: P4 settles to `c2` on C, the Holder).
- **T6 (RT:63-65).** The text says: "and the Holder listens on it."
  - Whether a Holder listens on a promise it received as a fulfilment is left to the base `op:listen` "should ... if future notifications are desired" (Spec:731-733).
  - So whether A's path is ever shortened is an implementation choice. This does not harm ordering, but the text should say that not listening is allowed and leaves the path through the Shortener.
