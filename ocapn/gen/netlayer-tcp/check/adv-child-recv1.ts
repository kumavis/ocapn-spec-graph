// Child process of a test in adv-receiving.test.ts (a helper, not a check), ported from the inline
// child of the reviewer's recv1-discard-after-end test: run with `node --expose-gc adv-child-recv1.ts`.
// After a local close(), a peer that keeps writing sends the start of a 200 MB frame (64 MiB of it);
// it prints how much the process's memory grew, then closes everything and exits by itself.
import net from 'node:net';
import { listenTcp, type TcpConnection, type CloseInfo } from '../index.ts';

const got: { conn: TcpConnection | null } = { conn: null };
let gotConn: () => void = () => undefined;
const hasConn = new Promise<void>((r) => { gotConn = r; });
let closed: (i: CloseInfo) => void = () => undefined;
const closedP = new Promise<CloseInfo>((r) => { closed = r; });
const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => { got.conn = c; gotConn(); return { onOp() {}, onClose: (i) => closed(i) }; });
const hints = n.location.hints;
const port = Number(hints === false ? undefined : hints.find((h) => h[0] === 'port')?.[1]);
const peer = net.connect({ host: '127.0.0.1', port, allowHalfOpen: true });
peer.on('error', () => {});
peer.on('data', () => {});
const peerEnd = new Promise<void>((r) => peer.on('end', () => r()));
await new Promise<void>((r) => peer.once('connect', () => r()));
await hasConn;
const conn = got.conn;
if (conn === null) throw new Error('no connection handed to onConnection');
conn.close();
await closedP; await peerEnd;
const gc = globalThis.gc;
if (gc === undefined) throw new Error('run with --expose-gc');
const mem = (): number => { gc(); gc(); const m = process.memoryUsage(); return m.arrayBuffers + m.heapUsed; };
const before = mem();
const write = (b: string | Uint8Array): Promise<void> => new Promise<void>((r) => { peer.write(b, () => r()); });
await write('200000000:');
const chunk = new Uint8Array(1 << 20).fill(0x61);
for (let i = 0; i < 64; i++) await write(chunk);
await new Promise((r) => setImmediate(r));
await new Promise((r) => setImmediate(r));
const grown = mem() - before;
console.log('GROWN ' + grown);
peer.destroy();
await n.close();
