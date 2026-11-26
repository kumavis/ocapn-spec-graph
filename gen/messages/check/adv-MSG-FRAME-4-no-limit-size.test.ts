// MSG-FRAME-4: the payload is decoded with maxValueBytes = 2^52, so it never fails with LIMIT_SIZE,
// whatever maxFrameBytes is -- also with the DEFAULT maxFrameBytes and an inner length prefix larger
// than syrup's default maxValueBytes (256 MiB). Kills F17 (payload decoded with syrup's default
// maxValueBytes). The suite only probes inner lengths below 256 MiB with the default options.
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
  assert.deepEqual(code({ maxFrameBytes: 1073741824 }, '10:999999999:'), ['SYRUP', 'TRUNCATED']);
  assert.deepEqual(code(undefined, '10:999999999"'), ['SYRUP', 'TRUNCATED']);
});
