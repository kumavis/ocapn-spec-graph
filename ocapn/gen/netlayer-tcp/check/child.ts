// Child process for the P1 vector and the timer check (a helper module, not a
// check). It starts no timer of its own and never calls process.exit: the
// parent test waits for it to exit by itself and kills it on timeout.
//   node child.ts p1      the P1 vector
//   node child.ts timers  prints the number of active Timeout resources while
//                         connections are open and idle, then closes everything

import * as net from 'node:net';
import { listenTcp } from '../index.ts';
import type { ConnectionHandlers, TcpConnection } from '../index.ts';
import type { Op } from '../../messages/index.ts';

const A: Op = { type: 'op:abort', reason: 'bye' };

function recorder(onOp: () => void): (c: TcpConnection) => ConnectionHandlers {
  return () => ({ onOp: () => { onOp(); }, onClose: () => undefined });
}

async function main(mode: string): Promise<void> {
  let received = 0;
  let notify: () => void = () => undefined;
  const got = (n: number): Promise<void> => new Promise<void>((r) => {
    notify = () => { if (received >= n) r(); };
    notify();
  });
  const onOp = (): void => { received++; notify(); };
  const a = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'a' }, recorder(onOp));
  const b = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'b' }, recorder(onOp));
  const ab = await a.connect(b.location);
  const ba = await b.connect(a.location);
  ab.send(A);
  ba.send(A);
  const portHint = a.location.hints === false ? undefined : a.location.hints.find(([k]) => k === 'port');
  const plain = net.connect({ host: '127.0.0.1', port: Number(portHint?.[1]) });
  plain.on('error', () => undefined);
  await new Promise<void>((r) => { plain.once('connect', () => { r(); }); });
  await got(2);
  if (mode === 'timers') {
    // let the event loop settle, then count timers while every connection is open and idle
    for (let i = 0; i < 5; i++) await new Promise<void>((r) => { setImmediate(r); });
    const timeouts = process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
    process.stdout.write(`timers ${timeouts}\n`);
  }
  await a.close();
  await b.close();
  plain.destroy();
  process.stdout.write(`${mode} done\n`);
}

await main(process.argv[2] ?? 'p1');
