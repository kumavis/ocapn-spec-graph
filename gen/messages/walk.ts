// Descriptors inside arguments: collectDescriptors and mapDescriptors (MSG-WALK-*).
// Both walks use explicit stacks; recursion depth never depends on the input (NQ-2).
import { isList, isRecord, isStruct, isSymbol, record, struct } from '../syrup/index.ts';
import type { SyrupRecord, SyrupStructEntry, SyrupValue } from '../syrup/index.ts';
import { DESC_LABELS, descRowFromSyrup } from './codec.ts';
import { fail } from './errors.ts';
import { resolveTraversal } from './options.ts';
import type { TraversalOptions } from './options.ts';
import type { Descriptor } from './types.ts';

// req: MSG-WALK-2 — a record whose label is a Symbol named exactly one of the seven descriptor labels.
function occurrenceLabel(v: SyrupRecord): string | undefined {
  const l = v.label;
  return isSymbol(l) && DESC_LABELS.has(l.name) ? l.name : undefined;
}

function isContainer(v: SyrupValue): boolean {
  return isList(v) || isStruct(v) || isRecord(v);
}

/** The whole walk with its checks; returns the typed descriptors of all occurrences in walk order. */
function walk(value: SyrupValue, maxDepth: number): Descriptor[] {
  const out: Descriptor[] = [];
  // req: MSG-WALK-6 — explicit stack of (value, depth); children pushed in reverse for pre-order.
  const values: SyrupValue[] = [value];
  const depths: number[] = [1];
  while (values.length > 0) {
    const v = values.pop()!;
    const depth = depths.pop()!;
    // req: MSG-WALK-1 — leaves have no children and (MSG-WALK-3) are not depth-checked.
    if (!isContainer(v)) continue;
    // req: MSG-WALK-3 — depth check first, at every container.
    if (depth > maxDepth) fail('TOO_DEEP', `container depth ${depth} exceeds maxDepth ${maxDepth}`);
    const d = depth + 1;
    if (isList(v)) {
      // req: MSG-WALK-1 — list children: elements by index.
      for (let i = v.length - 1; i >= 0; i--) { values.push(v[i]!); depths.push(d); }
    } else if (isStruct(v)) {
      // req: MSG-WALK-1 — struct children: for each entry in array order, key then value.
      const es = v.entries;
      for (let i = es.length - 1; i >= 0; i--) {
        const e = es[i]!;
        values.push(e[1]); depths.push(d);
        values.push(e[0]); depths.push(d);
      }
    } else if (isRecord(v)) {
      const name = occurrenceLabel(v);
      if (name !== undefined) {
        // req: MSG-WALK-2 — parsed by descFromSyrup; children not walked.
        // req: MSG-WALK-3 — its errors are thrown unchanged.
        out.push(descRowFromSyrup(name, v));
        continue;
      }
      // req: MSG-WALK-1 — record children: label, then fields by index.
      const fs = v.fields;
      for (let i = fs.length - 1; i >= 0; i--) { values.push(fs[i]!); depths.push(d); }
      values.push(v.label); depths.push(d);
    }
  }
  return out;
}

// req: MSG-WALK-4
export function collectDescriptors(value: SyrupValue, options?: TraversalOptions): readonly Descriptor[] {
  const { maxDepth } = resolveTraversal(options);
  return Object.freeze(walk(value, maxDepth));
}

/** A container being rebuilt: its rebuilt children so far. */
interface Frame {
  readonly kind: 'list' | 'struct' | 'record';
  readonly children: readonly SyrupValue[];
  readonly out: SyrupValue[];
  next: number;
}

/** A non-occurrence container's kind and children in walk order; undefined for a leaf. */
function childrenOf(v: SyrupValue): { kind: 'list' | 'struct' | 'record'; children: readonly SyrupValue[] } | undefined {
  if (isList(v)) return { kind: 'list', children: v };
  if (isStruct(v)) {
    const flat: SyrupValue[] = [];
    for (const e of v.entries) flat.push(e[0], e[1]);
    return { kind: 'struct', children: flat };
  }
  if (isRecord(v)) {
    const ch: SyrupValue[] = [v.label];
    for (const f of v.fields) ch.push(f);
    return { kind: 'record', children: ch };
  }
  return undefined;
}

function finish(f: Frame): SyrupValue {
  const o = f.out;
  if (f.kind === 'list') return Object.freeze(o);
  if (f.kind === 'struct') {
    // req: MSG-WALK-5 — struct(entries) in the same entry order, not sorted, not checked.
    const entries: SyrupStructEntry[] = [];
    for (let i = 0; i < o.length; i += 2) entries.push([o[i]!, o[i + 1]!]);
    return struct(entries);
  }
  // req: MSG-WALK-5 — record(label, fields) of the rebuilt label and fields.
  return record(o[0]!, o.slice(1));
}

// req: MSG-WALK-5
export function mapDescriptors(
  value: SyrupValue,
  fn: (desc: Descriptor, index: number) => SyrupValue,
  options?: TraversalOptions,
): SyrupValue {
  const { maxDepth } = resolveTraversal(options);
  // req: MSG-WALK-5 — the whole walk and its checks complete before the first fn call.
  const found = walk(value, maxDepth);
  const replacements: SyrupValue[] = new Array<SyrupValue>(found.length);
  for (let i = 0; i < found.length; i++) replacements[i] = fn(found[i]!, i);

  // Rebuild with an explicit stack; occurrences are met in the same pre-order as the walk.
  let k = 0;
  const stack: Frame[] = [];
  let result: SyrupValue | undefined;
  const enter = (v: SyrupValue): SyrupValue | undefined => {
    if (isRecord(v) && occurrenceLabel(v) !== undefined) return replacements[k++]!;
    const c = childrenOf(v);
    // req: MSG-WALK-5 — every leaf is returned as the same value.
    if (c === undefined) return v;
    stack.push({ kind: c.kind, children: c.children, out: [], next: 0 });
    return undefined;
  };
  const deliver = (r: SyrupValue): void => {
    const top = stack[stack.length - 1];
    if (top === undefined) result = r;
    else top.out.push(r);
  };
  const first = enter(value);
  if (first !== undefined) return first;
  while (stack.length > 0) {
    const top = stack[stack.length - 1]!;
    if (top.next < top.children.length) {
      const child = top.children[top.next++]!;
      const r = enter(child);
      if (r !== undefined) top.out.push(r);
    } else {
      stack.pop();
      deliver(finish(top));
    }
  }
  return result!;
}
