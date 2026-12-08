// Comparison cases for `specgraph compare netlayer-tcp` (not checks).
// The interface's `run(unit)` is synchronous, and everything this unit does
// besides its constant and its error class is asynchronous socket I/O, whose
// promises the canonical serialisation does not await. So the cases cover the
// synchronous surface only: TCP_TRANSPORT (TCP-CONST-1) and the TcpError
// constructor (TCP-ERR-1), with every code, messages and causes.
import type * as Unit from '../index.ts';
import type { TcpErrorCode } from '../index.ts';
import { Prng } from './model.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }

const CODES: readonly TcpErrorCode[] = [
  'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT',
  'LISTEN_FAILED', 'CONNECT_FAILED', 'NETLAYER_CLOSED', 'CONNECTION_CLOSED',
];

type CauseKind = 'omitted' | 'undefined' | 'error' | 'string' | 'number' | 'null' | 'object';
const CAUSES: readonly CauseKind[] = ['omitted', 'undefined', 'error', 'string', 'number', 'null', 'object'];

function makeCause(kind: CauseKind, k: number): unknown {
  switch (kind) {
    case 'error': return new Error(`cause ${k}`);
    case 'string': return `cause ${k}`;
    case 'number': return k;
    case 'null': return null;
    case 'object': return { k };
    default: return undefined;
  }
}

function randomMessage(r: Prng): string {
  const alphabet = 'abc XYZ:é\u{1F600}\n';
  const chars = [...alphabet];
  let s = '';
  const len = r.int(12);
  for (let i = 0; i < len; i++) s += chars[r.int(chars.length)];
  return s;
}

function errorCase(name: string, code: TcpErrorCode, message: string, kind: CauseKind, k: number): CompareCase {
  return {
    name,
    ids: ['TCP-ERR-1'],
    run(unit) {
      const cause = makeCause(kind, k);
      const e = kind === 'omitted' ? new unit.TcpError(code, message) : new unit.TcpError(code, message, cause);
      return {
        isTcpError: e instanceof unit.TcpError,
        isError: e instanceof Error,
        name: e.name,
        code: e.code,
        message: e.message,
        causeIsGiven: e.cause === cause,
      };
    },
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let made = 0;
  if (made < count) {
    made++;
    yield { name: 'TCP_TRANSPORT', ids: ['TCP-CONST-1'], run: (unit) => unit.TCP_TRANSPORT };
  }
  // Every code with every kind of cause (the TCP-ERR-1 families).
  for (const code of CODES) {
    for (const kind of CAUSES) {
      if (made >= count) return;
      made++;
      yield errorCase(`TcpError ${code} cause=${kind}`, code, `message for ${code}`, kind, 1);
    }
  }
  // Random messages, codes and causes for the rest of the count.
  const r = new Prng(seed);
  let i = 0;
  while (made < count) {
    const code = r.pick(CODES);
    const kind = r.pick(CAUSES);
    const message = randomMessage(r);
    yield errorCase(`TcpError random #${i} ${code} cause=${kind}`, code, message, kind, i);
    made++;
    i++;
  }
}
