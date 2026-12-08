import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TCP_TRANSPORT, TcpError } from '../index.ts';
import type { TcpErrorCode } from '../index.ts';
import { Prng } from './model.ts';

const CODES: readonly TcpErrorCode[] = [
  'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT',
  'LISTEN_FAILED', 'CONNECT_FAILED', 'NETLAYER_CLOSED', 'CONNECTION_CLOSED',
];

test('TCP-CONST-1: TCP_TRANSPORT is the string tcp-testing-only', () => {
  assert.equal(TCP_TRANSPORT, 'tcp-testing-only');
});

test('TCP-ERR-1: new TcpError(code, message, cause) has name, code, message and cause', () => {
  for (const code of CODES) {
    const cause = new Error('inner');
    const e = new TcpError(code, 'm-' + code, cause);
    assert.ok(e instanceof TcpError);
    assert.ok(e instanceof Error);
    assert.equal(e.name, 'TcpError');
    assert.equal(e.code, code);
    assert.equal(e.message, 'm-' + code);
    assert.equal(e.cause, cause);
  }
});

test('TCP-ERR-1: cause is undefined when omitted', () => {
  for (const code of CODES) {
    const e = new TcpError(code, 'x');
    assert.equal(e.cause, undefined);
    assert.equal(e.code, code);
    assert.equal(e.name, 'TcpError');
  }
});

test('TCP-ERR-1: random codes, messages and causes of any type are kept as given (seeded)', () => {
  const r = new Prng(11);
  const causes: readonly unknown[] = [undefined, null, 0, 'text', new RangeError('r'), { a: 1 }, Symbol('s')];
  for (let i = 0; i < 300; i++) {
    const code = r.pick(CODES);
    const message = r.str('abc :\'"\n', 0, 20);
    const cause = r.pick(causes);
    const e = new TcpError(code, message, cause);
    assert.ok(e instanceof TcpError && e instanceof Error);
    assert.equal(e.name, 'TcpError');
    assert.equal(e.code, code);
    assert.equal(e.message, message);
    assert.equal(e.cause, cause);
  }
});
