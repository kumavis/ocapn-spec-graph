// Reading, walking and copying Values without recursion (SES-VAL-1, SES-NQ-2).
import { record, struct, symbol } from '../syrup/index.ts';
import type { SyrupValue, SyrupStructEntry } from '../syrup/index.ts';
import { Ref } from './ref.ts';
import type { Value, ValueList, ValueStruct, ValueRecord, HandoffDesc } from './types.ts';

// req: SES-VAL-1
export const MAX_VALUE_DEPTH = 1000 as const;

// req: SES-OUT-2
export const err = (text: string): Value => record(symbol('desc:error'), [text]);
// req: SES-OUT-2
export const VOID: Value = record(symbol('void'), []);
export const FULFILL = symbol('fulfill');
export const BREAK = symbol('break');
export const FETCH = symbol('fetch');

/** How a promise-kind Ref is resolved (SES-PRM-1). */
export type Outcome =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: Value };
export const fulfilled = (value: Value): Outcome => ({ ok: true, value });
export const broken = (reason: Value): Outcome => ({ ok: false, reason });

export type Prim = boolean | bigint | number | string | symbol | Uint8Array;

export type Classified =
  | { readonly k: 'prim'; readonly v: Prim }
  | { readonly k: 'ref'; readonly v: Ref }
  | { readonly k: 'desc'; readonly v: HandoffDesc }
  | { readonly k: 'list'; readonly v: ValueList }
  | { readonly k: 'struct'; readonly v: ValueStruct }
  | { readonly k: 'record'; readonly v: ValueRecord };

function isListValue(x: Value): x is ValueList {
  return Array.isArray(x);
}

// req: SES-VAL-1
export function classify(x: Value): Classified {
  if (typeof x !== 'object') return { k: 'prim', v: x };
  if (x instanceof Ref) return { k: 'ref', v: x };
  if (x instanceof Uint8Array) return { k: 'prim', v: x };
  if (isListValue(x)) return { k: 'list', v: x };
  if ('kind' in x) return x.kind === 'struct' ? { k: 'struct', v: x } : { k: 'record', v: x };
  return { k: 'desc', v: x };
}

/** The children of a container in order, or undefined for a leaf (SES-VAL-1). */
export function childrenOf(c: Classified): readonly Value[] | undefined {
  switch (c.k) {
    case 'list':
      return c.v;
    case 'struct': {
      const out: Value[] = [];
      for (const [k, v] of c.v.entries) out.push(k, v);
      return out;
    }
    case 'record':
      return [c.v.label, ...c.v.fields];
    default:
      return undefined;
  }
}

// req: SES-NQ-2
/**
 * Maps a Value tree bottom-up, visiting leaves in walk order (depth-first pre-order),
 * with an explicit stack. `pre`, when it returns a result, treats a node as a leaf.
 */
export function mapValue<O>(
  root: Value,
  leaf: (c: Classified) => O,
  build: (c: Classified, kids: O[]) => O,
  pre?: (x: Value) => O | undefined,
): O {
  interface Frame {
    readonly c: Classified;
    readonly kids: readonly Value[];
    i: number;
    readonly out: O[];
  }
  const top: O[] = [];
  const stack: Frame[] = [];
  const visit = (x: Value, sink: O[]): void => {
    if (pre !== undefined) {
      const r = pre(x);
      if (r !== undefined) {
        sink.push(r);
        return;
      }
    }
    const c = classify(x);
    const kids = childrenOf(c);
    if (kids === undefined) sink.push(leaf(c));
    else stack.push({ c, kids, i: 0, out: [] });
  };
  visit(root, top);
  while (stack.length > 0) {
    const f = stack[stack.length - 1]!;
    if (f.i < f.kids.length) {
      const child = f.kids[f.i]!;
      f.i++;
      visit(child, f.out);
    } else {
      stack.pop();
      const built = build(f.c, f.out);
      const parent = stack[stack.length - 1];
      (parent === undefined ? top : parent.out).push(built);
    }
  }
  return top[0]!;
}

/** Calls `fn` for each Ref in walk order until it returns false; returns false if stopped. */
export function forEachRef(root: Value, fn: (r: Ref) => boolean): boolean {
  const stack: Value[] = [root];
  while (stack.length > 0) {
    const x = stack.pop()!;
    const c = classify(x);
    if (c.k === 'ref') {
      if (!fn(c.v)) return false;
      continue;
    }
    const kids = childrenOf(c);
    if (kids !== undefined) for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
  return true;
}

/** The depth of a Value: the most containers on one path from it down (SES-VAL-1). */
export function depthOf(root: Value): number {
  let max = 0;
  const stack: [Value, number][] = [[root, 0]];
  while (stack.length > 0) {
    const [x, d] = stack.pop()!;
    const kids = childrenOf(classify(x));
    if (kids === undefined) continue;
    const level = d + 1;
    if (level > max) max = level;
    for (const k of kids) stack.push([k, level]);
  }
  return max;
}

/** Rebuilds a container of Values, frozen. */
export function buildValue(c: Classified, kids: Value[]): Value {
  switch (c.k) {
    case 'list':
      return Object.freeze(kids);
    case 'struct': {
      const entries: (readonly [Value, Value])[] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) entries.push(Object.freeze([kids[i]!, kids[i + 1]!] as const));
      return Object.freeze({ kind: 'struct' as const, entries: Object.freeze(entries) });
    }
    case 'record':
      return Object.freeze({ kind: 'record' as const, label: kids[0]!, fields: Object.freeze(kids.slice(1)) });
    default:
      return c.v;
  }
}

/** Rebuilds a container of Syrup values. */
export function buildSyrup(c: Classified, kids: SyrupValue[]): SyrupValue {
  switch (c.k) {
    case 'list':
      return Object.freeze(kids);
    case 'struct': {
      const entries: SyrupStructEntry[] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) entries.push([kids[i]!, kids[i + 1]!]);
      return struct(entries);
    }
    case 'record':
      return record(kids[0]!, kids.slice(1));
    default:
      return kids[0]!;
  }
}

/** Freezes a handoff descriptor and what it holds, its byte arrays excepted (Values prose). */
function freezeDeep(root: object): void {
  const stack: object[] = [root];
  while (stack.length > 0) {
    const o = stack.pop()!;
    if (o instanceof Uint8Array) continue;
    Object.freeze(o);
    for (const x of Object.values(o)) if (typeof x === 'object' && x !== null) stack.push(x);
  }
}

/** A frozen copy of a Value with the same leaves (SES-SND-1, Values prose). */
export function copyValue(v: Value): Value {
  return mapValue<Value>(v, (c) => {
    if (c.k === 'desc') freezeDeep(c.v);
    return c.v;
  }, buildValue);
}

export function copyList(v: ValueList): ValueList {
  const out = copyValue(v);
  return isListValue(out) ? out : Object.freeze([]);
}

export function asList(v: Value): ValueList {
  return isListValue(v) ? v : Object.freeze([]);
}
