// A lean unit for the fixture projects: `chan`, a toy model of a channel from one party to
// another. The sender sends 0, 1, 2, ... ; the channel delivers the oldest message in flight,
// or, when reordering is allowed, any of them. The guarantee: without reordering, what was
// received followed by what is in flight is exactly 0..sent-1. It holds for every number of
// messages; it is stated for a channel that does not reorder (a restriction), and the broader
// failure — with reordering, message 1 can arrive first — is stated and proved too.
import './host.ts';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type Fixture, decisionMd, handle } from '../../../workflow/tools/check/fixture.ts';
import { LEAN_TOOLCHAIN } from '../lean.ts';
import { FETCHED_MARKER, leanVersion } from '../tools.ts';

export const LEAN_TARGET = path.resolve(import.meta.dirname, '..', 'target.ts');

export const CHAN_MD = `---
id: chan
kind: behaviour
target: lean
depends: []
upstream: []
checked-only: [CHAN-FIFO-1, CHAN-REACH-1]
restrictions: [CHAN-NOREORD-1]
---
# Channel

A model of a channel from a sender to a receiver.

## Contract
The model is module \`Chan.Model\` (file \`Model.lean\`), namespace \`Chan\`:

- \`structure State\` with fields \`sent : Nat\` (how many messages were sent),
  \`queue : List Nat\` (the messages in flight, oldest first) and \`got : List Nat\`
  (the messages received, in order); \`init : State\`.
- \`Step (reorder : Bool) : State → State → Prop\`, the transition relation, and
  \`Reachable (reorder : Bool) : State → Prop\`, the states reachable from \`init\`.

## Requirements
- **CHAN-STATE-1** The state is the count of messages sent, the messages in
  flight and the messages received; initially all are empty or zero.
- **CHAN-SEND-1** A send step sends the next message, numbered by the count of
  messages sent so far, and appends it to the messages in flight.
- **CHAN-DLV-1** A deliver step moves the oldest message in flight to the
  messages received.
- **CHAN-NOREORD-1** The guarantees are stated for a channel that does not
  reorder; with reordering, a deliver step may take any message in flight.
- **CHAN-FIFO-1** Without reordering, the messages received followed by the
  messages in flight are exactly 0 to sent - 1, in order, in every reachable
  state, for any number of messages.
- **CHAN-REACH-1** Without reordering, a state where messages 0 and 1 were
  received is reachable.

## Vectors
- send, send, deliver, deliver: got goes [], [0], [0, 1].

## Decisions
- Guarantees are stated without reordering: fifo-only (CHAN-NOREORD-1).

## Open questions
None.
`;

export const CHAN_MODEL = `namespace Chan

-- req: CHAN-STATE-1
structure State where
  sent : Nat
  queue : List Nat
  got : List Nat
deriving DecidableEq, Repr

-- req: CHAN-STATE-1
def init : State := ⟨0, [], []⟩

-- req: CHAN-SEND-1, CHAN-DLV-1, CHAN-NOREORD-1
inductive Step (reorder : Bool) : State → State → Prop
  | send (s : State) : Step reorder s ⟨s.sent + 1, s.queue ++ [s.sent], s.got⟩
  | deliver (s : State) (m : Nat) (q : List Nat) : s.queue = m :: q → Step reorder s ⟨s.sent, q, s.got ++ [m]⟩
  | deliverAny (s : State) (pre : List Nat) (m : Nat) (post : List Nat) :
      reorder = true → s.queue = pre ++ m :: post → Step reorder s ⟨s.sent, pre ++ post, s.got ++ [m]⟩

-- req: CHAN-STATE-1
inductive Reachable (reorder : Bool) : State → Prop
  | init : Reachable reorder init
  | step {s t : State} : Reachable reorder s → Step reorder s t → Reachable reorder t

end Chan
`;

export const CHAN_STATEMENTS = `import Chan.Model

namespace Chan

-- check: CHAN-FIFO-1, CHAN-NOREORD-1
def InOrder : Prop := ∀ s, Reachable false s → s.got ++ s.queue = List.range s.sent

-- check: CHAN-REACH-1
def CanDeliverTwo : Prop := ∃ s, Reachable false s ∧ s.got = [0, 1]

-- The broader failure: with reordering, message 1 can be received first.
-- check: CHAN-FIFO-1
-- without: CHAN-NOREORD-1
def ReorderBreaksOrder : Prop := ∃ s, Reachable true s ∧ s.got = [1]

end Chan
`;

export const CHAN_PROOFS = `import Chan.check.Order

namespace Chan

-- proves: CHAN-FIFO-1, CHAN-NOREORD-1
theorem inOrder : InOrder := by
  intro s h
  induction h with
  | init => rfl
  | step _ st ih =>
    cases st with
    | send => simp [List.range_succ, ← ih]
    | deliver m q hq => simp_all
    | deliverAny _ _ _ hr _ => exact absurd hr (by decide)

-- proves: CHAN-REACH-1
theorem canDeliverTwo : CanDeliverTwo :=
  ⟨_, .step (.step (.step (.step .init (.send _)) (.send _)) (.deliver _ 0 [1] rfl)) (.deliver _ 1 [] rfl), rfl⟩

-- proves: CHAN-FIFO-1
theorem reorderBreaksOrder : ReorderBreaksOrder :=
  ⟨_, .step (.step (.step .init (.send _)) (.send _)) (.deliverAny _ [0] 1 [] rfl rfl), rfl⟩

end Chan
`;

export const FIFO_DECISION = decisionMd('fifo-only', { status: 'needs-owner', affects: ['CHAN-NOREORD-1'], title: 'Guarantees are proved for a channel that does not reorder', body: '## Decision\nThe ordering guarantee is stated without reordering.\n\n## Alternatives\n- With reordering: false (ReorderBreaksOrder).\n' });

export const CHAN_FILES: Record<string, string> = {
  'spec/nodes/chan.md': CHAN_MD,
  'spec/decisions/fifo-only.md': FIFO_DECISION,
  'gen/chan/Model.lean': CHAN_MODEL,
  'gen/chan/check/Order.lean': CHAN_STATEMENTS,
  'gen/chan/proofs/Order.lean': CHAN_PROOFS,
};

/** Shared across the test files of one run: where a fetched toolchain is looked for. */
export const CACHE = path.join(os.tmpdir(), 'specgraph-lean-tools-cache');

let cached: string | null | undefined;

/**
 * A Lean toolchain for the tests: SPECGRAPH_LEAN_TOOLCHAIN (a toolchain directory), or one
 * fetch-lean unpacked into the shared cache (`node workflow/tools/specgraph.ts --root <cache>
 * fetch-lean` with a spec/config.json naming the target). Null, with a visible message, when
 * there is none: the tests that need Lean then skip (the download is too large for a test run).
 */
export function leanToolchain(): string | null {
  if (cached !== undefined) return cached;
  const env = process.env['SPECGRAPH_LEAN_TOOLCHAIN'];
  const fetched = path.join(CACHE, '.tools', LEAN_TOOLCHAIN.dir);
  const dir = env !== undefined && env !== '' ? path.resolve(env) : fs.existsSync(path.join(fetched, FETCHED_MARKER)) ? fetched : null;
  if (dir === null || leanVersion(path.join(dir, 'bin', 'lean')) === null) {
    process.stderr.write(`# lean tests: no Lean toolchain (set SPECGRAPH_LEAN_TOOLCHAIN to a Lean ${LEAN_TOOLCHAIN.version} toolchain directory, or run fetch-lean into ${CACHE}); the tests that need Lean are skipped\n`);
    cached = null;
  } else cached = dir;
  return cached;
}

/** The reason to skip a test that needs Lean, or false. */
export const needsLean = (): string | false => (leanToolchain() === null ? 'no Lean toolchain' : false);

/** A project with the lean target alone (the default target), its constraint library, and the chan unit; the toolchain named in its config. */
export function makeLeanFixture(files: Record<string, string> = {}, opts: { bare?: boolean; config?: Record<string, unknown> } = {}): Fixture {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-lean-')));
  const f = handle(root);
  const tc = leanToolchain();
  f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET }, defaultTarget: 'lean', ...(tc !== null ? { lean: { toolchain: tc, ...opts.config } } : opts.config !== undefined ? { lean: opts.config } : {}) }, null, 2) + '\n');
  f.write('spec/constraints/lean.md', fs.readFileSync(path.resolve(import.meta.dirname, '..', 'constraints', 'lean.md'), 'utf8'));
  f.write('package.json', '{ "private": true, "type": "module" }\n');
  for (const [rel, content] of Object.entries(opts.bare === true ? files : { ...CHAN_FILES, ...files })) f.write(rel, content);
  return f;
}
