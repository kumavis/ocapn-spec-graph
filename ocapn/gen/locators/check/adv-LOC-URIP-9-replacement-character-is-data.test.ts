// LOC-URIP-9: EF BF BD is well-formed UTF-8 (U+FFFD) and decodes like any other character.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatUri, parseUri, peerLocator } from '../index.ts';

test('LOC-URIP-9, LOC-URIP-10, LOC-URIP-13, LOC-RT-3: %EF%BF%BD decodes to U+FFFD', () => {
  assert.deepStrictEqual(parseUri('ocapn://%EF%BF%BD.tcp'), peerLocator('tcp', '�'));
  assert.deepStrictEqual(parseUri('ocapn://d.%EF%BF%BD?k=%EF%BF%BD'), peerLocator('�', 'd', [['k', '�']]));
  const p = peerLocator('t�', '�x', [['�', 'v�']]);
  assert.deepStrictEqual(parseUri(formatUri(p)), p);
});
