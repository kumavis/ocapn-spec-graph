// Fixed wire values the engine writes: the resolver and fetch symbols, err(s), VOID, typed descriptors.

import { record, symbol } from '../syrup/index.ts';
import type { DescExport, DescAnswer, DescImportObject } from '../messages/index.ts';
import type { Value } from './types.ts';

export const FULFILL = symbol('fulfill');
export const BREAK = symbol('break');
export const FETCH = symbol('fetch');

// req: SES-OUT-2
export function err(text: string): Value {
  return record(symbol('desc:error'), [text]);
}
export const VOID: Value = record(symbol('void'), []);

export function exportDesc(position: number): DescExport {
  return Object.freeze({ type: 'desc:export', position });
}
export function importObjectDesc(position: number): DescImportObject {
  return Object.freeze({ type: 'desc:import-object', position });
}
export function answerDesc(position: number): DescAnswer {
  return Object.freeze({ type: 'desc:answer', position });
}

