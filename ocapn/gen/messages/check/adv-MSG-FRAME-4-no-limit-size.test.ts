// MSG-FRAME-4: the payload is decoded with maxValueBytes = 2^52 whatever maxFrameBytes is, so an
// inner length prefix that runs past the payload's end is TRUNCATED -- also with the DEFAULT
// maxFrameBytes and an inner length larger than syrup's default maxValueBytes (256 MiB). Kills F17
// (payload decoded with syrup's default maxValueBytes). The only LIMIT_SIZE exceptions are syrup's
// own checks made before availability: a declared length ending beyond 2^52 (SYRUP-DEC-2) and a
// string or symbol longer than 536870888 bytes (SYRUP-DEC-7). (The file name predates the second
// exception; the tests below follow the current text.) No test allocates a large payload.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../index.ts';
import type { FrameDecoderOptions } from '../index.ts';
import * as S from '../../syrup/index.ts';

const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);

function code(opts: FrameDecoderOptions | undefined, s: string): [string, string] {
  try { M.createFrameDecoder(() => undefined, opts).push(ascii(s)); } catch (e: unknown) {
    const cause: unknown = e instanceof Error ? e.cause : undefined;
    return [e instanceof M.MessageError ? e.code : String(e), cause instanceof S.SyrupError ? cause.code : String(cause)];
  }
  return ['none', 'none'];
}

test('MSG-FRAME-4: inner ByteArray length 999999999 in a 10-byte payload is TRUNCATED, not LIMIT_SIZE', () => {
  assert.deepEqual(code(undefined, '10:999999999:'), ['SYRUP', 'TRUNCATED']);
  assert.deepEqual(code({ maxFrameBytes: 10 }, '10:999999999:'), ['SYRUP', 'TRUNCATED']);
  assert.deepEqual(code({ maxFrameBytes: 1073741824 }, '10:999999999:'), ['SYRUP', 'TRUNCATED']);
});

test('MSG-FRAME-4: inner string or symbol length 999999999 in a 10-byte payload is LIMIT_SIZE (SYRUP-DEC-7)', () => {
  for (const opts of [undefined, { maxFrameBytes: 10 }, { maxFrameBytes: 1073741824 }]) {
    assert.deepEqual(code(opts, '10:999999999"'), ['SYRUP', 'LIMIT_SIZE']);
    assert.deepEqual(code(opts, "10:999999999'"), ['SYRUP', 'LIMIT_SIZE']);
  }
});
