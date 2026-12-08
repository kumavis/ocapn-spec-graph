// Comparison cases for `specgraph compare netlayer-tcp` (not checks).
// A case's outcome is what `run` returns synchronously; the unit's network
// behaviour is asynchronous (promises and socket events), which an outcome
// cannot carry, so the cases cover the synchronous surface: the constant, the
// TcpError class, and that listenTcp returns a promise (and never throws) for
// option faults found before anything is bound. The network behaviour is
// covered by the checks.

import type * as Unit from '../index.ts';
import type { TcpErrorCode, TcpListenOptions } from '../index.ts';
import type { FrameDecoderOptions } from '../../messages/index.ts';
import { Prng, listenModel } from './model.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }

const CODES: readonly TcpErrorCode[] = [
  'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT',
  'LISTEN_FAILED', 'CONNECT_FAILED', 'NETLAYER_CLOSED', 'CONNECTION_CLOSED',
];

const CAUSES: readonly (() => unknown)[] = [
  () => undefined, () => null, () => 0, () => 'text', () => new Error('inner'), () => ({ k: 1 }), () => false,
];

function errorCase(r: Prng, i: number): CompareCase {
  const code = r.pick(CODES);
  const message = r.str('abc :\'"-', 0, 12);
  const causeIx = r.int(CAUSES.length + 1);
  return {
    name: `TcpError #${i} ${code}`,
    ids: ['TCP-ERR-1'],
    run(unit) {
      const make = CAUSES[causeIx];
      const cause = make === undefined ? undefined : make();
      const e = make === undefined ? new unit.TcpError(code, message) : new unit.TcpError(code, message, cause);
      return {
        isTcpError: e instanceof unit.TcpError,
        isError: e instanceof Error,
        name: e.name,
        code: e.code,
        message: e.message,
        causeSame: e.cause === cause,
        causeUndefined: e.cause === undefined,
      };
    },
  };
}

const PORTS = [0, -1, 65536, 1.5, Number.NaN, Number.POSITIVE_INFINITY, -0.5, 1e9];
const HOSTS = ['127.0.0.1', '', '\uD800'];
const DESIGNATORS = ['d', 'x'.repeat(1025), 'x'.repeat(1024)];
const FRAMES: (FrameDecoderOptions | undefined)[] = [
  undefined, { maxFrameBytes: 0 }, { maxDepth: 1001 }, { maxIntegerDigits: 0 }, { maxFrameBytes: 2 ** 30 + 1 }, {},
];

function listenCase(r: Prng, i: number): CompareCase | null {
  const fo = r.pick(FRAMES);
  const base = { host: r.pick(HOSTS), port: r.pick(PORTS), designator: r.pick(DESIGNATORS) };
  const options: TcpListenOptions = fo === undefined ? base : { ...base, frameOptions: fo };
  // only faults found before anything is bound: a case must not open a socket
  if (listenModel(options).kind === 'bind') return null;
  return {
    name: `listenTcp fault #${i}`,
    ids: ['TCP-LISTEN-1'],
    run(unit) {
      const p = unit.listenTcp(options, () => ({ onOp: () => undefined, onClose: () => undefined }));
      p.catch(() => undefined);
      return { returnsPromise: p instanceof Promise };
    },
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  if (count <= 0) return;
  const r = new Prng(seed);
  yield { name: 'TCP_TRANSPORT', ids: ['TCP-CONST-1'], run: (unit) => unit.TCP_TRANSPORT };
  let made = 1;
  let i = 0;
  let attempts = 0;
  while (made < count && attempts < count * 20) {
    attempts++;
    const c = r.bool(0.7) ? errorCase(r, i) : listenCase(r, i);
    i++;
    if (c === null) continue;
    made++;
    yield c;
  }
}
