// Child process of vector P1 (a helper, not a check): run by close.test.ts with
// `node child-p1.ts`. It must exit by itself with code 0 once its netlayers are
// closed and its plain peer is destroyed; it never calls process.exit.
import net from 'node:net';
import { listenTcp, type ConnectionHandlers, type TcpConnection } from '../index.ts';
import { type Op } from '../../messages/index.ts';

const A: Op = { type: 'op:abort', reason: 'bye' };
let inbound = 0;
let gotInbound: () => void = () => undefined;
const inboundAll = new Promise<void>((r) => { gotInbound = r; });
const rec = (_conn: TcpConnection): ConnectionHandlers => {
  inbound++;
  if (inbound === 5) gotInbound();
  return { onOp: () => undefined, onClose: () => undefined };
};

const a = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'a' }, rec);
const b = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'b' }, rec);
const ab = await a.connect(b.location);
const ba = await b.connect(a.location);
ab.send(A);
ba.send(A);
const hints = a.location.hints;
const portHint = hints === false ? undefined : hints.find((h) => h[0] === 'port');
const peer = net.connect({ host: '127.0.0.1', port: Number(portHint?.[1]) });
peer.on('error', () => undefined);
await new Promise<void>((r) => peer.once('connect', () => r()));
// 2 outbound + 2 inbound from the dials + 1 from the plain peer.
await inboundAll;
await a.close();
await b.close();
peer.destroy();
process.stdout.write('p1-child-done\n');
