// The same in-memory network as examples/network.ts, but asynchronous: each operation in flight is
// delivered in its own macrotask, as a socket would deliver it.
import type { Connection, Link } from '../../gen/peer/index.ts';
import { peerLocator } from '../../gen/locators/index.ts';
import type { PeerLocator } from '../../gen/locators/index.ts';
import { encodeOp, decodeOp } from '../../gen/messages/index.ts';
import type { Op } from '../../gen/messages/index.ts';
import { makeEventualPeer } from './eventual.ts';
import type { EventualPeer } from './eventual.ts';

const peers = new Map<string, EventualPeer>();
export const wire: string[] = [];
export const locationOf = (name: string): PeerLocator => peerLocator('tcp-testing-only', name);
const short = (op: Op) => (op.type === 'op:deliver' ? `op:deliver ${JSON.stringify(op.args, (_k, v) => (typeof v === 'symbol' ? `'${Symbol.keyFor(v)}` : typeof v === 'bigint' ? Number(v) : v instanceof Uint8Array ? 'bytes' : v && v.kind === 'record' ? `<${Symbol.keyFor(v.label)} ${v.fields.map((f: unknown) => (typeof f === 'bigint' ? Number(f) : '…')).join(' ')}>` : v)).slice(0, 110)}` : op.type === 'op:gc-exports' ? `op:gc-exports ${op.exportPositions}` : op.type === 'op:gc-answers' ? `op:gc-answers ${op.answerPositions}` : op.type);

function link(from: string, to: string, receiver: () => Connection): Link {
  return {
    send: (op) => { wire.push(`${from} → ${to}  ${short(op)}`); const carried = decodeOp(encodeOp(op)); setImmediate(() => receiver().receive(carried)); },
    close: () => { setImmediate(() => receiver().closed()); },
  };
}
export function join(name: string, options: { flush?: boolean } = {}): EventualPeer {
  const me = makeEventualPeer(locationOf(name), (to, dialled) => {
    setImmediate(() => {
      const other = peers.get(to.designator);
      if (other === undefined) { dialled.failed('no such peer'); return; }
      let accepted: Connection | undefined;
      dialled.opened(link(name, to.designator, () => accepted!));
      accepted = other.peer.accept(link(to.designator, name, () => dialled));
    });
  }, options);
  peers.set(name, me);
  return me;
}
/** Waits until the network is quiet. */
export const quiet = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
export const printWire = (only?: RegExp) => { for (const l of wire.splice(0)) if (!l.includes('start-session') && (only === undefined || only.test(l))) console.log(`    ${l}`); };
