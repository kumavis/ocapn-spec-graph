// A network of peers in one process, for the examples: every peer is a real `createPeer` of the
// generated runtime; only the transport is replaced by two in-memory queues per connection.
// `run()` plays the part of the event loop: it runs queued turns, then delivers one queued event.
import { createPeer } from '../gen/peer/index.ts';
import type { Peer, Link, Connection } from '../gen/peer/index.ts';
import type { Turn } from '../gen/session/index.ts';
import { peerLocator } from '../gen/locators/index.ts';
import type { PeerLocator } from '../gen/locators/index.ts';
import { systemRandom } from '../gen/crypto/index.ts';
import { encodeOp, decodeOp } from '../gen/messages/index.ts';
import type { Op } from '../gen/messages/index.ts';

const peers = new Map<string, Peer>();
const turns: Turn[] = [];          // what the peers hand to `enqueue`, run in the order queued
const events: (() => void)[] = []; // operations in flight and connections being made
export const wire: string[] = [];  // every operation sent, for the examples to print

export const locationOf = (name: string): PeerLocator => peerLocator('tcp-testing-only', name);

/** One end of an in-memory connection: what `from` sends is later received by `to()`. */
function link(from: string, to: string, receiver: () => Connection): Link {
  return {
    send: (op: Op) => {
      wire.push(`${from} → ${to}  ${show(op)}`);
      const carried = decodeOp(encodeOp(op)); // as a transport would carry it
      events.push(() => receiver().receive(carried));
    },
    close: () => { events.push(() => receiver().closed()); },
  };
}

export function makePeer(name: string, options: { flush?: boolean } = {}): Peer {
  const peer = createPeer({
    location: locationOf(name),
    random: systemRandom,
    enqueue: (turn) => { turns.push(turn); },
    // The peer asks for a connection; the transport reports back later, never inside `dial`.
    dial: (to, dialled) => {
      events.push(() => {
        const other = peers.get(to.designator);
        if (other === undefined) { dialled.failed('no such peer'); return; }
        let accepted: Connection | undefined;
        dialled.opened(link(name, to.designator, () => accepted!));
        accepted = other.accept(link(to.designator, name, () => dialled));
      });
    },
    ...options,
  });
  peers.set(name, peer);
  return peer;
}

/** Runs until nothing is left to do. */
export function run(): void {
  for (;;) {
    const turn = turns.shift();
    if (turn !== undefined) { turn(); continue; }
    const event = events.shift();
    if (event === undefined) return;
    event();
  }
}

/** Prints and clears the operations sent since the last call (handshakes left out). */
export function printWire(): void {
  for (const line of wire.splice(0)) if (!line.includes('op:start-session')) console.log(`    ${line}`);
}

// ---------- a short form of an operation, for reading ----------
const val = (v: unknown): string => {
  if (typeof v === 'symbol') return `'${Symbol.keyFor(v) ?? v.description}`;
  if (typeof v === 'bigint') return `${v}`;
  if (typeof v === 'string') return JSON.stringify(v);
  if (v instanceof Uint8Array) return v.every((b) => b >= 32 && b < 127) ? `bytes(${new TextDecoder().decode(v)})` : `bytes(${v.length})`;
  if (Array.isArray(v)) return `[${v.map(val).join(' ')}]`;
  if (typeof v === 'object' && v !== null && 'kind' in v && v.kind === 'record' && 'label' in v && 'fields' in v && Array.isArray(v.fields)) {
    return `<${val(v.label).slice(1)} ${v.fields.map((f) => (f instanceof Uint8Array ? '…' : val(f))).join(' ').slice(0, 40)}>`;
  }
  return String(v);
};
const desc = (d: { type: string; position?: number } | false): string => (d === false ? '-' : `${d.type.slice(5)}:${d.position ?? ''}`);
function show(op: Op): string {
  switch (op.type) {
    case 'op:deliver': return `op:deliver to ${desc(op.to)} ${val(op.args)}${op.answerPos === false ? '' : ` answer:${op.answerPos}`}${op.resolveMe === false ? '' : ` resolve-me:${desc(op.resolveMe)}`}`;
    case 'op:listen': return `op:listen to ${desc(op.to)} resolver ${desc(op.resolver)}`;
    case 'op:flush': return `op:flush to ${desc(op.to)} confirm ${desc(op.confirm)}`;
    case 'op:gc-exports': return `op:gc-exports ${val(op.exportPositions)} ${val(op.wireDeltas)}`;
    case 'op:gc-answers': return `op:gc-answers ${val(op.answerPositions)}`;
    case 'op:abort': return `op:abort ${JSON.stringify(op.reason)}`;
    default: return op.type;
  }
}
