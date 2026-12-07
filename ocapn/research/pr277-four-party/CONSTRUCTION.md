# PR 277 concurrent shortening on four parties: a hand construction

A line-by-line conversion of the two-party counterexample in
`ocapn/research/pr277-blind-check/REPORT.md` §5.2 (trace
`traces/wide_pp3_e2e.txt`, diagram `story.py`) into an event ordering among four
**distinct** vats A, B, C, D.

`PR:<n>` cites a line of the pull request at its head commit `054a400`:
`/home/user/ocapn-spec-graph/ocapn/.upstream/ocapn-pr277/draft-specifications/CapTP Specification.md`.
`2p-k` cites step k of the two-party trace.

**Bottom line.** The violation **does** convert to four distinct vats. `w`
reaches the final object `a2` before `z`, with every step required or permitted
by the PR text. The two-party run's "a vat is several roles at once" is **not**
what makes the error possible: the only role-collapses the conversion keeps
(`Shortener(k)` = `Holder(k+1)`) are *inherent to the concurrent case* and
cannot be split; everything else lands on four different peers. The decisive
race is on session **C→D**, where the concurrent-case confirmation `confirm3`
sits ahead of the forwarded `z` (PR:457 + PR:444-445), exactly as it sat on
session A→B in the two-party run. The third-party handoffs add latency to `w`'s
path but do **not** reorder `z` ahead of `w`; the withdrawal-waits-for-deposit
rule (PR:401-402) is satisfied on every session and never fires as a barrier.

The owner's two-shortening shape ("B facilitating an A–C shortening while C
facilitates a B–D shortening") is **not sufficient on its own**: the overtaking
needs the concurrent case to sit at a shortening `z` has *already been forwarded
through*, which requires a shortening above it. So the chain is extended by one
(a third shortening, D facilitating a C–A shortening) and returns to A. §4
explains why two shortenings cannot fail and this one can.

---

## 1. The setup

Four vats **A, B, C, D**, each with one application object and hosting one
promise of the chain:

- `bob` on **B**, `c1` on **C**, `d1` on **D**, `a2` on **A** (the final object).
- `P1` = answer of `x`, **hosted by B**.
- `P2` = answer of `y1`, **hosted by C**.
- `P3` = answer of `y2`, **hosted by D**.
- `P4` = answer of `y3`, **hosted by A** (its resolution is `a2`).

**The application messages that build the chain** (each receiver, handling its
message, pipelines the next and resolves its own answer to that next answer —
ordinary promise pipelining, PR:189-198, PR:688-691):

| msg | sender → receiver → object | answer | resolve-me | resolves |
|-----|----------------------------|--------|-----------|----------|
| `x`  | A → B → `bob` | `P1` on B | A listens on `P1` (`rA_P1`) | — |
| `y1` | B → C → `c1`  | `P2` on C | B listens on `P2` (`rB_P2`) | `P1` → `P2` |
| `y2` | C → D → `d1`  | `P3` on D | C listens on `P3` (`rC_P3`) | `P2` → `P3` |
| `y3` | D → A → `a2`  | `P4` on A | **none** (no listen) | `P3` → `P4` |

`P4` resolves to `a2`, an object on A's own peer, so there is no fourth
shortening (and `y3` carries no resolve-me, so no flush for `P4`; cf. 2p where
`y3` also had `rm=none`).

**Roles.** Each resolution "`Pk` fulfilled with a promise on another peer"
(PR:412, PR:429) is a shortening:

| shortening | Shortener (hosts `Pk`) | Holder (holds `Pk`) | Terminator (hosts `Pk+1`) | flush |
|---|---|---|---|---|
| S1 `P1`→`P2` | **B** | **A** | **C** | `flush1` B→A |
| S2 `P2`→`P3` | **C** | **B** | **D** | `flush2` C→B |
| S3 `P3`→`P4` | **D** | **C** | **A** | `flush3` D→C |

In each shortening the Holder ≠ Terminator, so each handover is a **third-party
handoff** (PR:437-438, PR:302-408):

| handoff | Gifter | Receiver | Exporter | gift |
|---|---|---|---|---|
| H1 | B | A | C | ref to `P2` on C |
| H2 | C | B | D | ref to `P3` on D |
| H3 | D | C | A | ref to `P4` on A |

**The two messages.** A, holding `P1`, sends `z` then `w` on that reference
(pipelined to `P1`). Both must be delivered to **`a2`** (the object `P1`
ultimately ends at, through `P2`→`P3`→`P4`), in order `z` then `w`. `z` is sent
*before* A has processed `flush1` (so it travels on the old reference to `P1`);
`w` is sent *after* (so it is queued on A's new local promise `np1`). This is
the timing of 2p-7 vs 2p-12 and is the crux: `z` escapes onto the wire, `w` does
not.

**Why the chain returns to A / why three shortenings.** The owner's shape has
two shortenings (S1, S2) and puts the concurrent case at B. That is a
*shallow* concurrent case (B = Shortener1), and §4 shows it cannot overtake: `z`
leaves B before B's confirmation does. The two-party run's decisive concurrent
case is the **middle** one (at the vat that is `Shortener2` and `Holder3`). To
reproduce it the chain needs a third shortening S3; its Terminator is a fourth
promise `P4`, which we place back on A so that A is both the origin (`Holder1`)
and the final object's host (`Terminator3`). A, B, C, D are still four distinct
vats; the chain simply visits B, C, D and returns to A.

---

## 2. Role mapping from the two-party run

In the two-party run only A and B exist, so each plays several roles. The map
below sends each role to one of the four vats. The guiding identity, forced by
how the chain is built (the host of `Pk` resolves it by pipelining a message
whose answer is `Pk+1`, so it *holds* `Pk+1`), is

> **`Shortener(k)` = `Holder(k+1)` = host of `Pk`.**

This equality is the concurrent case itself (a Shortener still awaiting its
Holder's flush response receives, as a Holder, the next flush). It is **inherent**
and is the one collapse the conversion must keep. Everything else separates.

| two-party role | 2p vat | 4-party vat | note |
|---|---|---|---|
| origin of `z`,`w`; `Holder1` | A | **A** | |
| `Shortener1` (hosts `P1`) | B | **B** | |
| `Holder2` (holds `P2`) | B | **B** | = `Shortener1`: **inherent collapse** (concurrent at B) |
| `Terminator1` (hosts `P2`) | A | **C** | split off A — was only A because the 2p chain bounced A↔B |
| `Shortener2` (hosts `P2`) | A | **C** | = `Terminator1` (a Terminator that also shortens, PR:423-424) |
| `Holder3` (holds `P3`) | A | **C** | = `Shortener2`: **inherent collapse** (concurrent at C — the decisive one) |
| `Terminator2` (hosts `P3`) | B | **D** | split off B |
| `Shortener3` (hosts `P3`) | B | **D** | = `Terminator2` |
| `Terminator3` (hosts `P4`) | A | **A** | chain returns to A |
| final object `a2` | A | **A** | |

So 2p-A splits into **A** (`Holder1`, `Terminator3`, `a2`) and **C**
(`Shortener2`, `Holder3`, `P2`); 2p-B splits into **B** (`Shortener1`,
`Holder2`, `P1`) and **D** (`Shortener3`, `P3`). The split cuts between roles
*two shortenings apart* — roles that shared a vat in 2p only because the chain
alternated between two peers.

### The seven numbered notes of `story.py`, mapped

| 2p note (step) | two-party | four-party |
|---|---|---|
| 1 (7) A sends `z` on `P1`→B | A→B | **A→B** (same) |
| 2 (11) A answers `flush1`, `w` queued on `np1` | A local | **A local** (`np1` on A) |
| 3 (14) B forwards `z` along chain to `P2` | B→A | **B→C** (`P2` now on C) |
| 4 (19) **concurrent case**; answer at once | A, sends `confirm3` A→B | **C**, sends `confirm3` **C→D** |
| 5 (23) `z` forwarded, behind the confirm on the wire | A→B, behind `confirm3` | **C→D, behind `confirm3`** |
| 6 (28) the handover of the shortened ref lets the chain settle | B→A | **D→C** (then handoff H3 to A) |
| 7 (31) `w` delivered to `a2`; `z` still in flight | A local | **A local** |

### Where a two-party message "never touches the wire" — the places conversion could fail

These are the hops that are **local** in 2p because sender and next hop are the
same vat, and that become **wire hops** among four vats. Each is a place the
conversion could have failed (an extra FIFO session that might reorder things):

1. **`w`'s whole post-flush journey.** In 2p `w` rides `np1→P2→np3→P4→a2`, all
   **local on A**, because A hosts every one of those. Split four ways this
   becomes: `np1`(A) `→` `P2`(C) [wire **A→C**], `P2→np3` **local on C** (because
   C is both `Shortener2` and `Holder3`, so `P3`'s local reference *is* `np3`),
   `np3`(C) `→` `P4`(A) [wire **C→A**], `P4→a2` **local on A**. So `w` takes
   **two** wire hops: **A→C** and **C→A**.
   - *This is the hop that decides the conversion.* `w` stays alive as a
     violation **only because** `P2→np3` remains local on C: C being
     `Holder3` means the resolution of `P2` (= `P3`) points at C's own local
     promise `np3`, not at the wire to D. So `w` **skips D and B entirely** and
     its two hops (A→C, C→A) are **disjoint from every session `z` uses**
     (A→B, B→C, C→D, D→A). `w` and `z` never share a FIFO session, so `w`'s
     2-hop path can beat `z`'s 4-hop path. See §5 D1 for the reading this rests on.
2. **`confirm3` and the forwarded `z` share a session.** In 2p both are A→B
   because 2p-A is `Holder3` *and* `Shortener2`. Among four vats that collapse
   is kept (both roles on C), so both are **C→D** naturally — no two-party
   artifact is needed to put them on one session. This is why the overtaking
   survives.
3. **The three handovers are handoffs now.** In 2p each Shortener fulfils the
   Holder's new resolver with a same-peer reference (no handoff). Among four
   vats each is Holder ≠ Terminator, so each is a handoff with a deposit and a
   withdrawal on the wire (§3, §5 D4).

---

## 3. The event ordering

One row per event, in global order. "send `m` X→Y" puts `m` on directed session
X→Y (FIFO); "recv `m` @Y" takes it off. Local turns change only the acting vat.
Step numbers follow the two-party trace's state numbers (2p-k) where they align;
handoff sub-steps are inserted. FIFO and causal consistency were checked
mechanically (`scratchpad/fifocheck.py`: all sessions consistent, `w` before `z`).

| # | vat | event (session) | state change | PR sentence |
|---|-----|------------------|--------------|-------------|
| 1 | A | send `x` **A→B** | `P1` will be A's answer; A listens on `P1` | PR:636-641 sending creates a promise; PR:673-678 `resolve-me-desc` to be notified |
| 2 | B | recv `x` | route to `bob` | PR:684-686 "delivered to the object referenced by `to-desc`" |
| 3 | B | deliver `x`→`bob` (local); send `y1` **B→C**; send `flush1` **B→A** | `P1`→`P2`(on C); B is `Shortener1`, records flush1{holder A, tgt `P2`} | PR:429-431 "the Shortener sends the Holder an `op:flush` … targeting the listener's resolver for the Shortener's promise" |
| 4 | C | recv `y1`; route to `c1` | — | PR:688-691 answer promise created at answer-pos |
| 5 | C | deliver `y1`→`c1` (local); send `y2` **C→D**; send `flush2` **C→B** | `P2`→`P3`(on D); C is `Shortener2`, records flush2{holder B, tgt `P3`} | PR:429-431 |
| 6 | A | send `z` **A→B** (on `P1`) | `z` on old remote reference to `P1` | PR:195-198 pipelining to a promise via `desc:answer`; PR:646-649 |
| 7 | D | recv `y2`; route to `d1` | — | PR:688-691 |
| 8 | A | recv `flush1` | A is `Holder1` | PR:452 "When a Holder receives an `op:flush`" |
| 9 | B | recv `flush2` | B is `Holder2` | PR:452 |
| 10 | A | **flush1 turn** (local): make `np1`; redirect A's ref `P1`→`np1`; send `confirm1` **A→B** | `np1` local on A | PR:452-455 "creates a new promise-resolver pair and fulfills the target resolver … with the new promise"; PR:457-458 "then sends the new resolver" |
| 11 | A | route `w` → `np1` (local) | `w` queued on `np1` | PR:453-455 "prevents any further promise pipelining messages being sent through this promise to the Shortener" |
| 12 | D | deliver `y2`→`d1` (local); send `y3` **D→A**; send `flush3` **D→C** | `P3`→`P4`(on A); D is `Shortener3`, records flush3{holder C, tgt `P4`} | PR:429-431 |
| 13 | B | recv `z` (on `P1`); forward: send `z_P2` **B→C** (to `P2`) | B is `Shortener1` awaiting flush response | PR:433-434 "MUST continue to forward any … messages received from the Holder to the promise being shortened"; (concurrent, flush2 already recv) PR:442-443 "forward any messages from the Holder to the second Shortener" |
| 14 | B | recv `confirm1` | B (`Shortener1`) now holds A's new resolver `nrA1` | PR:436 "The response from the Holder will contain a reference to a new resolver" |
| 15 | A | recv `y3`; route to `a2` | — | PR:688-691 |
| 16 | C | recv `flush3` | C is `Holder3` | PR:452 |
| 17 | A | deliver `y3`→`a2` (local) | `P4` = answer of `y3`, delivered to `a2` | PR:684-686 |
| 18 | C | **flush3 turn** (local) — **CONCURRENT**: make `np3`; redirect C's ref `P3`→`np3`; mark flush2.by; send `confirm3` **C→D** | C is `Shortener2` (flush2 outstanding) **and** `Holder3` | PR:440-442 the concurrent case ("becomes aware of a yet-shorter promise … by receiving its own `op:flush`"); PR:452-455 make `np3`; **PR:457-458 "The Holder then sends the new resolver"** — sent **at once** |
| 19 | D | recv `confirm3` | D (`Shortener3`) now holds C's new resolver `nrC3` | PR:436 |
| 20 | B | **flush2 turn** (local) — CONCURRENT: make `np2`; redirect B's ref `P2`→`np2`; mark flush1.by; send `confirm2` **B→C** | B is `Shortener1` (flush1 outstanding) **and** `Holder2` | PR:440-442; PR:452-458 |
| 21 | B | **flush1 confirm turn** (local): fulfil `nrA1` with the **intermediate** ref `P2` (concurrent ⇒ not shorter); handoff H1: send `deposit_g1` **B→C**, send `fulfill_nrA1`(give `hg1`) **B→A** | flush1 done | **PR:444-445 "MUST pass the reference to the second Shortener, even if it has access to an even shorter promise"**; PR:437-438 "will involve a Third Party Handoff"; PR:330-341 deposit gift |
| 22 | C | recv `z_P2` (on `P2`); forward: send `z_P3` **C→D** (to `P3`) | C is `Shortener2` concurrent; `z` is from the Holder side (arrives on B→C) | PR:442-443 "forward any messages from the Holder to the second Shortener"; this send is **behind `confirm3`** on C→D (step 18) |
| 23 | C | recv `confirm2` | C (`Shortener2`) now holds B's new resolver `nrB2` | PR:436 |
| 24 | A | recv `fulfill_nrA1` (give `hg1` for `P2`@C); send `withdraw1` **A→C** | A holds a handoff-give for `P2`; must redeem it | PR:371-387 Receiver validates and sends `desc:handoff-receive` via `withdraw-gift`; PR:520-528 |
| 25 | C | **flush2 confirm turn** (local): fulfil `nrB2` with intermediate `P3` (concurrent ⇒ not shorter); handoff H2: send `deposit_g2` **C→D**, send `fulfill_nrB2`(give `hg2`) **C→B** | flush2 done (off critical path — B has nothing riding `np2`) | PR:444-445; PR:437-438; PR:330-341 |
| 26 | C | recv `withdraw1`; recv `deposit_g1`; send `return_g1` **C→A** (= `P2`@C) | gift returned to A | PR:389-402 Exporter: "If the gift has already been deposited return the gift; otherwise return the gift when it is received" |
| 27 | A | recv `return_g1`; resolve `np1`→`P2`(on C); route `w` → send `w_P2` **A→C** (pipeline `w` on `P2`) | `w` leaves A on its direct handed-off reference to `P2` | PR:460-462 "any messages sent to the Holder's promise since receiving the `op:flush` are promise pipelined on the shorter promise reference" |
| 28 | D | **flush3 confirm turn** (local): D is `Shortener3`, **not** concurrent (flush3.by=False) ⇒ passes the ref it holds, `P4`@A; handoff H3: send `deposit_g3` **D→A**, send `fulfill_nrC3`(give `hg3`) **D→C** | flush3 done | PR:436-438 "The Shortener proceeds to fulfill the new resolver with the shorter promise … will involve a Third Party Handoff" |
| 29 | C | recv `fulfill_nrC3` (give `hg3` for `P4`@A); send `withdraw3` **C→A** | C holds a handoff-give for `P4` | PR:371-387; PR:520-528 |
| 30 | C | recv `w_P2` (on `P2`); route `w` → `np3` (local on C) | `w` held on C's local `np3`; **not** sent to D | **PR:447-448 "the first Shortener MUST still prevent any other messages from being sent through to the second Shortener"**; PR:688-691 ordinary resolution of `P2`→`P3` lands on C's local `np3` (C = `Holder3`) |
| 31 | A | recv `withdraw3`; recv `deposit_g3`; send `return_g3` **A→C** (= `P4`@A) | gift returned to C | PR:389-402 (deposit `deposit_g3` precedes `z_P4` on D→A, so H3 completes before `z`'s last hop) |
| 32 | C | recv `return_g3`; resolve `np3`→`P4`(on A); route `w` → send `w_P4` **C→A** (pipeline `w` on `P4`) | `w` leaves C for `P4` on A | PR:460-462 |
| 33 | A | recv `w_P4` (on `P4`, resolved to `a2`); **deliver `w`→`a2`** (local) | **`w` delivered** | PR:688-691 "Messages sent to this promise MUST be delivered to the object when the promise resolves" |
| 34 | D | recv `z_P3` (on `P3`, after `confirm3` by FIFO); forward: send `z_P4` **D→A** (to `P4`) | `z`'s long path finally reaches its last hop | PR:442-443 forward to the shortened promise |
| 35 | A | recv `z_P4` (on `P4`); **deliver `z`→`a2`** (local) | **`z` delivered — after `w`** | PR:688-691 |

Critical sessions (verified FIFO-consistent):

- **C→D**: `y2`(s5) · `confirm3`(s18) · `z_P3`(s22) · `deposit_g2`(s25). D
  receives `confirm3` (step 19) **before** `z_P3` (step 34). This is the
  overtaking, identical in shape to 2p's A→B.
- **D→A**: `y3`(s12) · `deposit_g3`(s28) · `z_P4`(s34). `deposit_g3` arrives
  before `z_P4`, so H3 completes (A can return the gift) before `z`'s last hop —
  the withdrawal never has to wait, and `z` is still strictly behind.
- **`w` uses only A→C and C→A**; **`z` uses A→B, B→C, C→D, D→A**. Disjoint.

---

## 4. The outcome: a violation on four distinct vats

The ordering ends with **`w` delivered to `a2` (step 33) before `z` (step 35)**,
every step required or permitted by the text. ORD-E2E-1 is violated.

**Minimal set of events that cause it** (remove any one and `z` precedes `w`):

1. **Step 18** — C, in the concurrent case, sends `confirm3` on **C→D** *at
   once* (PR:457-458 "The Holder then sends the new resolver"), while its own
   flush2 is still outstanding (PR:440-442).
2. **Step 22** — C forwards `z` to the second Shortener D on **C→D**
   (PR:442-443), necessarily *after* step 18, so FIFO on C→D puts `z` behind
   `confirm3`.
3. **Step 28** — D, having consumed `confirm3` first, performs the S3 handover
   (fulfils `nrC3` with `P4`), which propagates the shortened reference to C
   (`Holder3`) and lets `w` reach `P4`@A via **C→A** — a session `z` never uses.
4. **Steps 30, 32** — because C is both `Shortener2` and `Holder3`, `w` stays
   local on C (`P2`→`np3`) and is then pipelined straight to `P4`@A, **skipping
   D**, so `w`'s path and `z`'s path are disjoint and `w`'s is shorter.

**Sentence at fault.** As in REPORT §5.2: the concurrent-case rule
**PR:444-445** forces the intermediate (not shortest) reference to be passed, so
`z` is routed the full long way, while **PR:457-458** lets the Holder send the
confirmation immediately, with **no ordering constraint relative to the
pipelined messages the same vat forwards to the same second Shortener
afterwards** (PR:442-443). Those two sends share session C→D; the confirmation
wins the race and unblocks `w`'s short, disjoint path while `z` is stuck behind
it. There is no barrier in the text that holds the confirmation until the
in-flight forwarded messages have drained.

**Why two shortenings (the owner's exact shape) do not fail.** Put the
concurrent case at B (B = `Shortener1` = `Holder2`), with only S1 and S2. The
overtaking would have to happen on **B→C**, between `confirm2` (B→C) and the
forwarded `z` (B→C). But `z` arrives at B on the very first hop (A→B) and B
forwards it to C (step 13) *before* B has even received or handled `flush2`
(B receives `flush2` at step 9, handles it at step 20). So on B→C the order is
`z` **then** `confirm2` — `z` is ahead, and it stays ahead. The confirmation can
only get ahead of `z` at a shortening `z` reaches *late*, i.e. one that `z` has
already been forwarded through — which needs a shortening above it. Hence the
decisive concurrent case must be the **middle** one, and the chain needs **three**
shortenings (and, to keep four vats and a terminal object, returns to A). This
is precisely the two-party run's structure (its concurrent overtaking is at
`Shortener2`, 2p-19/2p-23), not the first shortening.

**Role-collapse check.** The only roles kept on one vat are
`Shortener(k)`=`Holder(k+1)` (B for k=1, C for k=2) — the concurrent case
itself, inherent and unavoidable. The split of 2p-A into {A, C} and 2p-B into
{B, D} is clean; no step relies on A=C or B=D. A appears at both ends of the
chain (`Holder1` and `Terminator3`) but plays no role that C or any other vat
also needs. So this is a genuine four-distinct-vat violation.

---

## 5. Doubts — where the text is ambiguous and what I am least sure of

Ranked, most load-bearing first.

**D1 (decisive). How does the Shortener treat a pipelined message that arrives
from a *third party*, not from its coordinated Holder, during flushing?**
`w` arrives at C on `P2` from **A** (A→C, step 27/30), not from C's Holder B.
- Sentence: PR:447-448 "While the first Shortener still forwards messages from
  the Holder to the second Shortener during flushing, the first Shortener MUST
  still prevent any other messages from being sent through to the second
  Shortener."
- Reading taken: `w` is an "other message"; C does **not** send it through to D;
  by ordinary resolution (PR:688-691) `P2`→`P3` and C's own reference to `P3`
  is its local `np3` (C = `Holder3` created it at step 18), so `w` lands on
  `np3` and later rides `P4` to A — never visiting D. This keeps `w`'s path
  disjoint from `z`'s and is what makes the violation.
- Alternative reading: C forwards `w` to D on the old reference to `P3` (treating
  it like any pipelined message to `P2`). Then `w` joins C→D *behind* `z_P3`
  (`z_P3` sent step 22, `w` not until step 30), FIFO keeps `z` ahead on the
  shared tail C→D→A, and **there is no violation**.
- The outcome depends on this. I took the first reading because PR:447-448
  explicitly forbids sending other messages through to the second Shortener,
  and because it matches how the two-party model routes `w` (2p-27/30/31: `w`
  advances on local promises, never forwarded to the far peer). But the text
  does not *spell out* that "other messages" are routed onto the Holder's new
  local promise; it only says they must be prevented from reaching D. A reviewer
  could argue the Shortener simply queues them and later pipelines them on the
  shorter reference `P3`-on-D — which would send `w` to D after all. **This is
  the single point most worth attacking.**

**D2. Is `z`, arriving at C from B, "a message from the Holder" that C must
forward to the second Shortener (D)?** (PR:433-434, PR:442-443.)
- Reading taken: yes. `z` arrives on session B→C; B is C's Holder (for S2); so C
  forwards it to the second Shortener D (step 22). This is the ordinary chain
  forwarding and matches 2p-14/2p-23.
- Alternative: C distinguishes `z` (originally A's message, merely relayed by B)
  from B's own messages and holds it. The text keys everything on "messages from
  the Holder" and gives C no way to see past the immediate sender B, so I think
  the taken reading is the natural one. If it were wrong, `z` would also be held
  and the comparison with `w` changes — but note D1 and D2 pull in opposite
  directions: the violation needs `z` forwarded (D2 "from Holder") **and** `w`
  held (D1 "other"), distinguished only by which session each arrives on
  (B→C vs A→C). That the whole counterexample rests on C routing two messages to
  `P2` differently according to their arrival session is the honest heart of the
  doubt.

**D3. "even if it has access to an even shorter promise" (PR:444-445) — does the
Holder's new local promise resolve to the *intermediate* reference?** I read
`np1`→`P2` (on C), `np3`→`P4` (on A): each Holder's promise resolves to exactly
the next link, never a skip. If instead the concurrent Shortener could pass a
genuinely shorter reference, `w` might shortcut even faster (still a violation)
or the chain might collapse (possibly no violation). I took the literal "pass the
[second Shortener's] reference", matching T6/T9 in REPORT §2 and 2p.

**D4. Handoff timing — could the withdrawal-waits-for-deposit rule (PR:401-402)
reorder things?** On every handoff the deposit is sent on the Gifter→Exporter
session and, in this interleaving, arrives before the matching withdrawal needs
answering (H1: `deposit_g1` B→C before C must return; H3: `deposit_g3` D→A
before `z_P4` even reaches A). So the Exporter never has to stall, and the rule
never fires as a barrier. I am fairly confident here, but I did not explore
interleavings where a withdrawal *beats* its deposit; such a stall would only
delay `w` further and could, in the worst case, let `z` catch up. I claim only
that **a** legal ordering violates, not that all do — which is all a
counterexample needs. (This matches the model-checker's "exists a run" result.)

**D5. "then sends" as a same-turn barrier (PR:457-458, T11/T12 in REPORT §2).**
I treat the Holder's make-local-promise and send-new-resolver as one turn on one
FIFO session, so `confirm` is ordered after the redirect but with nothing
ordering it against later-forwarded pipelined messages. The two-party report
flags the atomic-vs-turn reading as not outcome-changing for the violation
(it only removes interleavings); I inherit that.

**Least-sure step.** Step 30 (D1). Everything else is ordinary pipelining,
ordinary handoff, or a direct quote of the shortening rules. If step 30's reading
is rejected, the construction yields **no** violation and the protection is
exactly: `w` would then share the FIFO tail C→D→A with `z`, and `z`, reaching C
first (two quick hops vs `w`'s handoff-delayed arrival), would be forwarded onto
C→D ahead of `w` and delivered first.

---

## 6. Machine-friendly event list

`step, from, to, label, send_step, recv_step` (`to` = `local:VAT` for a local
turn/delivery; `recv_step` = `-` if never received in this run). Messages only;
local turns are the `local:` rows. FIFO/causality verified by
`scratchpad/fifocheck.py`.

```
1,  A, B,        x,            1,  2
3,  B, C,        y1,           3,  4
3,  B, A,        flush1,       3,  8
5,  C, D,        y2,           5,  7
5,  C, B,        flush2,       5,  9
6,  A, B,        z,            6,  13
10, A, B,        confirm1,     10, 14
12, D, A,        y3,           12, 15
12, D, C,        flush3,       12, 16
13, B, C,        z_P2,         13, 22
18, C, D,        confirm3,     18, 19
20, B, C,        confirm2,     20, 23
21, B, C,        deposit_g1,   21, 26
21, B, A,        fulfill_nrA1, 21, 24
22, C, D,        z_P3,         22, 34
24, A, C,        withdraw1,    24, 26
25, C, D,        deposit_g2,   25, 36
25, C, B,        fulfill_nrB2, 25, 27
26, C, A,        return_g1,    26, 27
27, A, C,        w_P2,         27, 30
28, D, A,        deposit_g3,   28, 31
28, D, C,        fulfill_nrC3, 28, 29
29, C, A,        withdraw3,    29, 31
31, A, C,        return_g3,    31, 32
32, C, A,        w_P4,         32, 33
34, D, A,        z_P4,         34, 35
2,  B, local:B,  deliver_x,    2,  2
4,  C, local:C,  deliver_y1,   5,  5
7,  D, local:D,  deliver_y2,   12, 12
10, A, local:A,  flush1_turn,  10, 10
11, A, local:A,  route_w_np1,  11, 11
17, A, local:A,  deliver_y3,   17, 17
18, C, local:C,  flush3_turn_CONCURRENT, 18, 18
20, B, local:B,  flush2_turn_CONCURRENT, 20, 20
21, B, local:B,  flush1_confirm_turn,    21, 21
25, C, local:C,  flush2_confirm_turn,    25, 25
28, D, local:D,  flush3_confirm_turn,    28, 28
30, C, local:C,  route_w_np3,  30, 30
33, A, local:A,  DELIVER_w_a2, 33, 33
35, A, local:A,  DELIVER_z_a2, 35, 35
```
