// Child process of adv-ended-not-kept.test.ts (hole peer-0013, mutation round 2026-12-08, ended-not-kept).
// Not a test file: adv-ended-not-kept.test.ts runs it with `--expose-gc` in a child process of its own, so
// the flags of the process running the other test files are not changed. It plays the original test's
// scenario and sends its observations to the parent over IPC; the parent asserts them.
import { runInNewContext } from 'node:vm';
import { createPeer } from '../index.ts';
import { peerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import { encodeOp, decodeOp, buildStartSession } from '../../messages/index.ts';

/** What the child reports: each session's state after its start and after its abort, and how many are still reachable. */
export interface GcReport {
  readonly states: readonly (readonly [afterStart: string, afterAbort: string])[];
  readonly alive: number;
  readonly vatDefined: boolean;
}

// The parent going away (killed, or its test ended) ends this process.
process.on('disconnect', () => { process.exit(1); });

const gcFn: unknown = runInNewContext('gc');
if (typeof gcFn !== 'function') throw new Error('gc is not exposed: run with --expose-gc');
const gc = (): void => { gcFn(); };

function drawn(n: number): Uint8Array { const b = new Uint8Array(32); b[0] = 0x61; b[1] = n; return b; }

async function main(): Promise<GcReport> {
  const turns: Array<() => void> = [];
  let n = 0;
  const peer = createPeer({
    location: peerLocator('tcp-testing-only', 'a'),
    random: () => drawn(++n),
    enqueue: (t: () => void) => { turns.push(t); },
    dial: () => {},
  });
  const run = (): void => { while (turns.length > 0) turns.shift()!(); };
  const refs: WeakRef<object>[] = [];
  const states: (readonly [string, string])[] = [];
  // Several sessions with the same remote peer m, one after another: each established, then ended.
  for (let i = 0; i < 4; i++) {
    (() => {
      const kp = keyPairFromSeed(new Uint8Array(32).fill(40 + i));
      const conn = peer.accept({ send: () => {}, close: () => {} });
      conn.receive(decodeOp(encodeOp(buildStartSession(kp.privateKey, peerLocator('tcp-testing-only', 'm')))));
      run();
      const s = conn.session!;
      const afterStart: string = s.state;
      refs.push(new WeakRef(s));
      conn.receive({ type: 'op:abort', reason: 'bye' });
      run();
      states.push([afterStart, s.state]);
    })();
  }
  for (let k = 0; k < 5; k++) { gc(); await new Promise((r) => setTimeout(r, 10)); }
  const alive = refs.filter((r) => r.deref() !== undefined).length;
  return { states, alive, vatDefined: peer.vat !== undefined }; // keep the peer alive to the end
}

const report = await main();
process.send?.(report, () => { process.disconnect(); });
