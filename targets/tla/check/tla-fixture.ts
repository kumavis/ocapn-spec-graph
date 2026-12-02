// A tla unit for the fixture projects: `chan`, a toy model of a channel between two processes.
// The sender a sends messages 1..N to b; with Reorder = FALSE b receives them in order, with
// Reorder = TRUE it may take any message in flight, so FIFO order can be broken.
import './host.ts';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runAsync } from '../../../workflow/tools/specgraph.ts';
import { TLA_TOOLS, javaVersion } from '../tla.ts';
import { type Fixture, makeFixture, projectConfig } from '../../../workflow/tools/check/fixture.ts';

export const CHAN_MD = `---
id: chan
kind: behaviour
target: tla
depends: []
upstream: []
models: [alpha]
checked-only: [CHAN-FIFO-1]
---
# Channel

A model of a channel from process a to process b.

## Contract
The model is module \`Chan\` (file \`Chan.tla\`).

- CONSTANTS \`N\` (a natural: how many messages a sends) and \`Reorder\` (a
  boolean: whether b may take any message in flight, not only the oldest).
- VARIABLES \`chan\` (a sequence of message numbers in flight, oldest first),
  \`got\` (the sequence of message numbers b received), \`sent\` (how many a
  sent), \`history\` (the history, a sequence of records as the method's
  diagrams expect).
- \`Spec\` is the behaviour; \`Send\` and \`Deliver(i)\` are its actions.

## Requirements
- **CHAN-SEND-1** a sends the messages 1..N in order, one per Send step.
- **CHAN-DLV-1** A Deliver step moves the oldest message in flight to got;
  with Reorder, any message in flight.
- **CHAN-HIST-1** Every send and delivery is recorded in history.
- **CHAN-FIFO-1** Without Reorder, got is always a prefix of 1..N.
- **CHAN-REORD-1** With Reorder, b can receive message 2 before message 1.

## Vectors
- N = 2, no reordering: got goes <<>>, <<1>>, <<1, 2>>.

## Decisions
None.

## Open questions
None.
`;

export const CHAN_MODEL = `---- MODULE Chan ----
EXTENDS Naturals, Sequences, TLC
CONSTANTS N, Reorder
VARIABLES chan, got, sent, history

vars == <<chan, got, sent, history>>

\\* req: CHAN-HIST-1
Init == /\\ chan = <<>>
        /\\ got = <<>>
        /\\ sent = 0
        /\\ history = <<>>

\\* req: CHAN-SEND-1, CHAN-HIST-1
Send == /\\ sent < N
        /\\ sent' = sent + 1
        /\\ chan' = Append(chan, sent + 1)
        /\\ history' = Append(history, [type |-> "send", proc |-> "a", peer |-> "b", msg |-> sent + 1, label |-> "m" \\o ToString(sent + 1)])
        /\\ UNCHANGED got

\\* req: CHAN-DLV-1, CHAN-REORD-1, CHAN-HIST-1
Deliver(i) == /\\ i \\in 1..Len(chan)
              /\\ (Reorder \\/ i = 1)
              /\\ got' = Append(got, chan[i])
              /\\ chan' = [j \\in 1..(Len(chan) - 1) |-> IF j < i THEN chan[j] ELSE chan[j + 1]]
              /\\ history' = Append(history, [type |-> "deliver", proc |-> "b", peer |-> "a", msg |-> chan[i], label |-> "m" \\o ToString(chan[i])])
              /\\ UNCHANGED sent

Next == Send \\/ \\E i \\in 1..N : Deliver(i)

Spec == Init /\\ [][Next]_vars
====
`;

export const CHAN_PROPS = `---- MODULE ChanProps ----
EXTENDS Chan

\\* check: CHAN-FIFO-1
Fifo == \\A k \\in 1..Len(got) : got[k] = k

\\* check: CHAN-SEND-1, CHAN-DLV-1
TypeOK == /\\ sent \\in 0..N
          /\\ Len(chan) + Len(got) = sent

\\* A witness: its counterexample shows message 2 received before message 1.
\\* check: CHAN-REORD-1
InOrder == \\A k \\in 1..Len(got) : got[k] = k
====
`;

export const CHAN_CFG = `\\* bound: N = 3 messages, no reordering
CONSTANTS
  N = 3
  Reorder = FALSE
SPECIFICATION Spec
INVARIANT Fifo
INVARIANT TypeOK
`;

export const CHAN_REORDER_CFG = `\\* bound: N = 2 messages, reordering allowed
\\* expect: violation InOrder
CONSTANTS
  N = 2
  Reorder = TRUE
SPECIFICATION Spec
INVARIANT InOrder
`;

export const CHAN_END_CFG = `\\* bound: N = 2 messages
\\* expect: deadlock
\\* check: CHAN-SEND-1
CONSTANTS
  N = 2
  Reorder = FALSE
SPECIFICATION Spec
INVARIANT TypeOK
`;

export const CHAN_FILES: Record<string, string> = {
  'spec/nodes/chan.md': CHAN_MD,
  'gen/chan/Chan.tla': CHAN_MODEL,
  'gen/chan/check/ChanProps.tla': CHAN_PROPS,
  'gen/chan/check/ChanProps.cfg': CHAN_CFG,
  'gen/chan/check/ChanProps.reorder.cfg': CHAN_REORDER_CFG,
  'gen/chan/check/ChanProps.end.cfg': CHAN_END_CFG,
};

export const TICK_MD = `---
id: tick
kind: behaviour
target: tla
depends: []
upstream: []
checked-only: [TICK-LIVE-1]
---
# Tick

A counter modulo M.

## Contract
The model is module \`Tick\` (file \`Tick.tla\`): CONSTANT \`M\` (a positive
natural), VARIABLE \`x\` (a natural); \`Spec\` counts modulo M with weak
fairness; \`Unbounded\` counts up without bound.

## Requirements
- **TICK-STEP-1** x starts at 0 and each step takes it to (x + 1) mod M.
- **TICK-LIVE-1** x returns to 0 infinitely often.
- **TICK-GROW-1** Unbounded counts up from 0 without bound.

## Vectors
- M = 3: x goes 0, 1, 2, 0, ...

## Decisions
None.

## Open questions
None.
`;

export const TICK_MODEL = `---- MODULE Tick ----
EXTENDS Naturals
CONSTANT M
VARIABLE x

\\* req: TICK-STEP-1, TICK-GROW-1
Init == x = 0

\\* req: TICK-STEP-1
Step == x' = (x + 1) % M

Spec == Init /\\ [][Step]_x /\\ WF_x(Step)

\\* req: TICK-GROW-1
Unbounded == Init /\\ [][x' = x + 1]_x
====
`;

export const TICK_PROPS = `---- MODULE TickProps ----
EXTENDS Tick

\\* check: TICK-STEP-1
InRange == x \\in 0..(M - 1)

\\* check: TICK-LIVE-1
Returns == []<>(x = 0)

\\* A witness that x never reaches 5 within the bound.
\\* check: TICK-STEP-1
Reaches5 == <>(x = 5)

\\* check: TICK-GROW-1
NonNegative == x >= 0
====
`;

export const TICK_FILES: Record<string, string> = {
  'spec/nodes/tick.md': TICK_MD,
  'gen/tick/Tick.tla': TICK_MODEL,
  'gen/tick/check/TickProps.tla': TICK_PROPS,
  'gen/tick/check/TickProps.cfg': `\\* bound: M = 3
CONSTANT M = 3
SPECIFICATION Spec
INVARIANT InRange
PROPERTY Returns
`,
  'gen/tick/check/TickProps.temporal.cfg': `\\* bound: M = 3
\\* expect: violation Reaches5
CONSTANT M = 3
SPECIFICATION Spec
PROPERTY Returns Reaches5
`,
};

/** Shared across the test files of one run: the pinned jar, fetched once. */
const CACHE = path.join(os.tmpdir(), 'specgraph-tla-tools-cache');

let cached: string | null | undefined;

/**
 * The pinned tla2tools.jar, fetched once into a shared cache directory with `fetch-tools`
 * (null, with a visible message, when Java is absent or the download fails: tests that need
 * TLC then skip).
 */
export async function tlaJar(): Promise<string | null> {
  if (cached !== undefined) return cached;
  if (javaVersion('java') === null) {
    process.stderr.write('# tla tests: Java was not found; the tests that need TLC are skipped\n');
    cached = null;
    return cached;
  }
  fs.mkdirSync(path.join(CACHE, 'spec'), { recursive: true });
  // A project that names the tla target (fetch-tools is its command).
  fs.writeFileSync(path.join(CACHE, 'spec', 'config.json'), projectConfig());
  const r = await runAsync(['--root', CACHE, 'fetch-tools'], CACHE);
  const jar = path.join(CACHE, '.tools', TLA_TOOLS.file);
  if (r.code !== 0 || !fs.existsSync(jar)) {
    process.stderr.write(`# tla tests: fetch-tools failed (${r.stderr.trim()}); the tests that need TLC are skipped\n`);
    cached = null;
  } else cached = jar;
  return cached;
}

/** The reason to skip a test that needs TLC, or false. */
export async function needsTlc(): Promise<string | false> {
  return (await tlaJar()) === null ? 'Java or the TLA+ tools are not available' : false;
}

/** A fixture project with the ts units of fixture.ts, the chan unit, and the cached jar linked into .tools/. */
export async function makeTlaFixture(files: Record<string, string> = {}, opts: { bare?: boolean; noJar?: boolean } = {}): Promise<Fixture> {
  const f = makeFixture({ ...CHAN_FILES, ...files }, opts.bare === true ? { bare: true } : {});
  const jar = opts.noJar === true ? null : await tlaJar();
  if (jar !== null) {
    fs.mkdirSync(path.join(f.root, '.tools'), { recursive: true });
    try {
      fs.linkSync(jar, path.join(f.root, '.tools', TLA_TOOLS.file));
    } catch {
      fs.copyFileSync(jar, path.join(f.root, '.tools', TLA_TOOLS.file));
    }
  }
  return f;
}
