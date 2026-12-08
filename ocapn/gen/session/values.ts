/** Values (SES-VAL-1) and an iterative walk over them (SES-NQ-2). */

import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import { Ref } from './ref.ts';

/** The handoff descriptors, carried through values unchanged (SES-VAL-2, SES-VAL-3). */
export type HandoffDesc = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

export type Value =
  | boolean
  | bigint
  | number
  | string
  | symbol
  | Uint8Array
  | ValueList
  | ValueStruct
  | ValueRecord
  | Ref
  | HandoffDesc;

export type ValueList = readonly Value[];

export interface ValueStruct {
  readonly kind: 'struct';
  readonly entries: readonly (readonly [key: Value, value: Value])[];
}

export interface ValueRecord {
  readonly kind: 'record';
  readonly label: Value;
  readonly fields: readonly Value[];
}

/** An object's behaviour: called in a turn with the message's arguments; returns the result. */
export type Handler = (args: ValueList) => Value;

// req: SES-VAL-1
/** Maximum container depth of a Value. */
export const MAX_VALUE_DEPTH: 1000 = 1000;

// req: SES-VAL-1
export function isList(x: Value): x is ValueList {
  return Array.isArray(x);
}

function plainObject(x: Value): x is ValueStruct | ValueRecord | HandoffDesc {
  return typeof x === 'object' && !Array.isArray(x) && !(x instanceof Uint8Array) && !(x instanceof Ref);
}

// req: SES-VAL-1
export function isStruct(x: Value): x is ValueStruct {
  return plainObject(x) && 'kind' in x && x.kind === 'struct';
}

// req: SES-VAL-1
export function isRecord(x: Value): x is ValueRecord {
  return plainObject(x) && 'kind' in x && x.kind === 'record';
}

// req: SES-VAL-1
export function isHandoff(x: Value): x is HandoffDesc {
  if (!plainObject(x) || 'kind' in x) return false;
  return x.type === 'desc:sig-envelope' || x.type === 'desc:handoff-give' || x.type === 'desc:handoff-receive';
}

/** How a walk rebuilds a value: leaves are mapped in depth-first pre-order. */
export interface Builder<O> {
  leaf(x: Value, depth: number): O;
  list(items: O[]): O;
  struct(entries: (readonly [O, O])[]): O;
  record(label: O, fields: O[]): O;
  /** A container-shaped value to treat as a leaf. */
  special?(x: Value): boolean;
}

interface Frame<O> {
  readonly kind: 'list' | 'struct' | 'record';
  readonly children: readonly Value[];
  i: number;
  readonly out: O[];
  readonly depth: number;
}

function frameOf<O>(x: Value, depth: number, b: Builder<O>): Frame<O> | undefined {
  if (b.special !== undefined && b.special(x)) return undefined;
  if (isList(x)) return { kind: 'list', children: x, i: 0, out: [], depth };
  if (isStruct(x)) {
    const children: Value[] = [];
    for (const [k, v] of x.entries) children.push(k, v);
    return { kind: 'struct', children, i: 0, out: [], depth };
  }
  if (isRecord(x)) return { kind: 'record', children: [x.label, ...x.fields], i: 0, out: [], depth };
  return undefined;
}

function close<O>(f: Frame<O>, b: Builder<O>): O {
  if (f.kind === 'list') return b.list(f.out);
  if (f.kind === 'struct') {
    const entries: (readonly [O, O])[] = [];
    for (let i = 0; i + 1 < f.out.length; i += 2) entries.push([f.out[i]!, f.out[i + 1]!]);
    return b.struct(entries);
  }
  return b.record(f.out[0]!, f.out.slice(1));
}

// req: SES-NQ-2
/**
 * Rebuilds `root` with `b`, visiting leaves in depth-first pre-order, with an
 * explicit stack. Returns the result and the value's container depth: the
 * largest depth of a container in it (the Value itself has depth 1, a child
 * its parent's depth plus 1); a leaf adds no level.
 */
export function walk<O>(root: Value, b: Builder<O>): { readonly value: O; readonly depth: number } {
  const first = frameOf(root, 1, b);
  if (first === undefined) return { value: b.leaf(root, 1), depth: 1 };
  const stack: Frame<O>[] = [first];
  let maxDepth = 1;
  for (;;) {
    const top = stack[stack.length - 1]!;
    if (top.i < top.children.length) {
      const child = top.children[top.i]!;
      top.i += 1;
      const d = top.depth + 1;
      const f = frameOf(child, d, b);
      if (f === undefined) {
        top.out.push(b.leaf(child, d));
      } else {
        // req: SES-VAL-1
        if (d > maxDepth) maxDepth = d;
        stack.push(f);
      }
      continue;
    }
    stack.pop();
    const built = close(top, b);
    const parent = stack[stack.length - 1];
    if (parent === undefined) return { value: built, depth: maxDepth };
    parent.out.push(built);
  }
}

/** A builder that makes deeply frozen copies, mapping leaves with `leaf`. */
export function freezer(leaf: (x: Value, depth: number) => Value): Builder<Value> {
  return {
    leaf,
    list: (items) => Object.freeze(items),
    struct: (entries) => Object.freeze({ kind: 'struct', entries: Object.freeze(entries.map((e) => Object.freeze([e[0], e[1]] as const))) }),
    record: (label, fields) => Object.freeze({ kind: 'record', label, fields: Object.freeze(fields) }),
  };
}
