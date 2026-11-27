// Descriptors inside arguments (MSG-WALK-1 to MSG-WALK-6): an explicit-stack
// pre-order walk, never recursing on the input's structure.
import { isList, isRecord, isStruct, record, struct } from '../syrup/index.ts';
import type { SyrupValue, SyrupStructEntry } from '../syrup/index.ts';
import { fail } from './errors.ts';
import { labelName } from './fields.ts';
import { DESC_LABELS, descFromSyrup } from './desc.ts';
import type { Descriptor } from './desc.ts';
import { intOption } from './options.ts';

export interface TraversalOptions {
  readonly maxDepth?: number;
}

function maxDepthOf(options: TraversalOptions | undefined): number {
  // req: MSG-OPT-1 — maxDepth integer 0..1000, default 128
  return intOption(options === undefined ? undefined : options.maxDepth, 'maxDepth', 0, 1000, 128);
}

function isContainer(v: SyrupValue): boolean {
  // req: MSG-WALK-1 — containers are lists, structs and records
  return isList(v) || isStruct(v) || isRecord(v);
}

function isOccurrence(v: SyrupValue): boolean {
  // req: MSG-WALK-2 — a record whose label is a symbol named exactly like a descriptor label
  if (!isRecord(v)) return false;
  const name = labelName(v);
  return name !== undefined && DESC_LABELS.has(name);
}

function childCount(v: SyrupValue): number {
  if (isList(v)) return v.length;
  if (isStruct(v)) return 2 * v.entries.length;
  if (isRecord(v)) return 1 + v.fields.length;
  return 0;
}

// req: MSG-WALK-1 — children in order: list elements; struct key then value per entry; record label then fields
function childAt(v: SyrupValue, i: number): SyrupValue {
  if (isList(v)) return v[i]!;
  if (isStruct(v)) {
    const e = v.entries[i >> 1]!;
    return (i & 1) === 0 ? e[0] : e[1];
  }
  if (isRecord(v)) return i === 0 ? v.label : v.fields[i - 1]!;
  return fail('BAD_FIELD_TYPE', 'not a container');
}

/** The validating walk: every occurrence parsed, in walk order. */
function walk(value: SyrupValue, maxDepth: number): Descriptor[] {
  const out: Descriptor[] = [];
  // Explicit stack of [value, depth]; children pushed in reverse for pre-order.
  // req: MSG-WALK-6 — no recursion on the input's structure
  const values: SyrupValue[] = [value];
  const depths: number[] = [1];
  while (values.length > 0) {
    const v = values.pop()!;
    const d = depths.pop()!;
    if (!isContainer(v)) continue; // leaves are not depth-checked
    // req: MSG-WALK-3 — depth first, then the descriptor's own errors
    if (d > maxDepth) fail('TOO_DEEP', `container depth ${d} exceeds maxDepth ${maxDepth}`);
    if (isOccurrence(v)) {
      // req: MSG-WALK-2, MSG-WALK-3 — parsed by descFromSyrup, errors thrown unchanged, children not walked
      out.push(descFromSyrup(v));
      continue;
    }
    for (let i = childCount(v) - 1; i >= 0; i--) {
      values.push(childAt(v, i));
      depths.push(d + 1);
    }
  }
  return out;
}

// req: MSG-WALK-4
export function collectDescriptors(value: SyrupValue, options?: TraversalOptions): readonly Descriptor[] {
  const maxDepth = maxDepthOf(options);
  return Object.freeze(walk(value, maxDepth));
}

interface Frame {
  readonly src: SyrupValue;
  readonly n: number;
  i: number;
  readonly out: SyrupValue[];
}

function build(f: Frame): SyrupValue {
  const src = f.src;
  const out = f.out;
  if (isList(src)) return Object.freeze(out);
  if (isStruct(src)) {
    const entries: SyrupStructEntry[] = new Array<SyrupStructEntry>(out.length >> 1);
    for (let j = 0; j < entries.length; j++) entries[j] = [out[2 * j]!, out[2 * j + 1]!];
    // req: MSG-WALK-5 — struct(entries) in the same entry order
    return struct(entries);
  }
  // req: MSG-WALK-5 — record(label, fields) of the rebuilt label and fields
  return record(out[0]!, out.slice(1));
}

// req: MSG-WALK-5
export function mapDescriptors(
  value: SyrupValue,
  fn: (desc: Descriptor, index: number) => SyrupValue,
  options?: TraversalOptions,
): SyrupValue {
  const maxDepth = maxDepthOf(options);
  // req: MSG-WALK-5 — the whole walk and its checks first; fn is never called if it throws
  const descs = walk(value, maxDepth);
  const results: SyrupValue[] = new Array<SyrupValue>(descs.length);
  for (let i = 0; i < descs.length; i++) results[i] = fn(descs[i]!, i);

  let k = 0;
  if (!isContainer(value)) return value;
  if (isOccurrence(value)) return results[k++]!;
  const stack: Frame[] = [{ src: value, n: childCount(value), i: 0, out: [] }];
  for (;;) {
    const top = stack[stack.length - 1]!;
    if (top.i < top.n) {
      const c = childAt(top.src, top.i++);
      if (!isContainer(c)) top.out.push(c); // leaves are kept by identity
      else if (isOccurrence(c)) top.out.push(results[k++]!);
      else stack.push({ src: c, n: childCount(c), i: 0, out: [] });
      continue;
    }
    stack.pop();
    const built = build(top);
    if (stack.length === 0) return built;
    stack[stack.length - 1]!.out.push(built);
  }
}
