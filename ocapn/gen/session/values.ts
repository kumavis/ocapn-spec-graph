// Reading Values (SES-VAL-1): classification, and iterative walks in walk order.
// No walk recurses: every traversal keeps an explicit stack (SES-NQ-2).

import type { Value, ValueList, ValueStruct, ValueRecord, HandoffDesc } from './types.ts';
import { Ref } from './ref.ts';

const HANDOFF_TYPES: ReadonlySet<string> = new Set(['desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive']);

export function isList(x: Value): x is ValueList {
  return Array.isArray(x);
}

// req: SES-VAL-1
/** A list, struct or record (after excluding Refs and byte arrays, by the order of SES-VAL-1). */
export function isContainer(x: Value): x is ValueList | ValueStruct | ValueRecord {
  if (typeof x !== 'object' || x === null) return false;
  if (x instanceof Ref || x instanceof Uint8Array) return false;
  if (Array.isArray(x)) return true;
  return 'kind' in x && (x.kind === 'struct' || x.kind === 'record');
}

export function isRecordValue(x: Value): x is ValueRecord {
  return isContainer(x) && !isList(x) && x.kind === 'record';
}

export function isHandoffDesc(x: Value): x is HandoffDesc {
  if (typeof x !== 'object' || x === null) return false;
  if (x instanceof Ref || x instanceof Uint8Array || Array.isArray(x)) return false;
  if ('kind' in x && (x.kind === 'struct' || x.kind === 'record')) return false;
  return 'type' in x && typeof x.type === 'string' && HANDOFF_TYPES.has(x.type);
}

/** The children of a container, in order (SES-VAL-1). */
function childrenOf(x: ValueList | ValueStruct | ValueRecord): readonly Value[] {
  if (isList(x)) return x;
  if (x.kind === 'struct') {
    const out: Value[] = [];
    for (const [k, v] of x.entries) out.push(k, v);
    return out;
  }
  const out: Value[] = [x.label];
  for (const f of x.fields) out.push(f);
  return out;
}

/** Visits every leaf in walk order; returns the depth of the Value. `leaf` may stop the walk by returning true. */
export function scan(root: Value, leaf: (x: Value) => boolean | void): number {
  let depth = 0;
  if (!isContainer(root)) {
    leaf(root);
    return 0;
  }
  const stack: { kids: readonly Value[]; i: number }[] = [{ kids: childrenOf(root), i: 0 }];
  depth = 1;
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    if (top.i >= top.kids.length) {
      stack.pop();
      continue;
    }
    const x = top.kids[top.i++]!;
    if (isContainer(x)) {
      stack.push({ kids: childrenOf(x), i: 0 });
      if (stack.length > depth) depth = stack.length;
    } else if (leaf(x) === true) {
      return depth;
    }
  }
  return depth;
}

export interface Builder<T> {
  /** A non-container Value. */
  leaf(x: Value): T;
  /** Called on a record before descending; a non-undefined result replaces it as a leaf. */
  intercept?: (x: ValueRecord) => T | undefined;
  list(items: T[]): T;
  struct(entries: [T, T][]): T;
  record(label: T, fields: T[]): T;
}

interface Frame<T> {
  readonly node: ValueList | ValueStruct | ValueRecord;
  readonly kids: readonly Value[];
  i: number;
  readonly out: T[];
}

function finish<T>(f: Frame<T>, b: Builder<T>): T {
  const node = f.node;
  if (isList(node)) return b.list(f.out);
  if (node.kind === 'struct') {
    const pairs: [T, T][] = [];
    for (let j = 0; j + 1 < f.out.length; j += 2) pairs.push([f.out[j]!, f.out[j + 1]!]);
    return b.struct(pairs);
  }
  return b.record(f.out[0]!, f.out.slice(1));
}

// req: SES-NQ-2
/** Rebuilds a Value bottom-up, visiting nodes in walk order. */
export function walk<T>(root: Value, b: Builder<T>): T {
  const stack: Frame<T>[] = [];
  let cur: Value = root;
  for (;;) {
    let produced: T | undefined;
    let have = false;
    if (isContainer(cur)) {
      if (b.intercept !== undefined && !isList(cur) && cur.kind === 'record') {
        const r = b.intercept(cur);
        if (r !== undefined) {
          produced = r;
          have = true;
        }
      }
      if (!have) {
        const f: Frame<T> = { node: cur, kids: childrenOf(cur), i: 0, out: [] };
        if (f.kids.length > 0) {
          stack.push(f);
          cur = f.kids[0]!;
          f.i = 1;
          continue;
        }
        produced = finish(f, b);
      }
    } else {
      produced = b.leaf(cur);
    }
    let value: T = produced!;
    for (;;) {
      const top = stack[stack.length - 1];
      if (top === undefined) return value;
      top.out.push(value);
      if (top.i < top.kids.length) {
        cur = top.kids[top.i++]!;
        break;
      }
      stack.pop();
      value = finish(top, b);
    }
  }
}

/** A frozen copy of a Value, leaves kept (Values handed out are deeply frozen). */
export const FREEZE_COPY: Builder<Value> = {
  leaf: (x) => x,
  list: (items) => Object.freeze(items),
  struct: (entries) => Object.freeze({ kind: 'struct', entries: Object.freeze(entries.map((e) => Object.freeze(e))) }),
  record: (label, fields) => Object.freeze({ kind: 'record', label, fields: Object.freeze(fields) }),
};

export function freezeCopy(x: Value): Value {
  return walk(x, FREEZE_COPY);
}

export function freezeCopyList(xs: ValueList): ValueList {
  const out: Value[] = [];
  for (const x of xs) out.push(walk(x, FREEZE_COPY));
  return Object.freeze(out);
}
