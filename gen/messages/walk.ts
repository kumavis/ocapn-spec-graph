// Descriptors inside arguments: collectDescriptors / mapDescriptors (MSG-WALK-1 .. MSG-WALK-6).
// Both walks use explicit stacks: recursion depth never depends on the input (NQ-2).
import { isList, isStruct, isRecord, struct, record } from '../syrup/index.ts';
import type { SyrupValue, SyrupList, SyrupStruct, SyrupRecord, SyrupStructEntry } from '../syrup/index.ts';
import { MessageError, intOption } from './errors.ts';
import { descFromSyrup, labelName, DESC_LABELS } from './codec.ts';
import type { Descriptor, TraversalOptions } from './types.ts';

type Container = SyrupList | SyrupStruct | SyrupRecord;

// req: MSG-WALK-1
function isContainer(v: SyrupValue): v is Container {
  return isList(v) || isStruct(v) || isRecord(v);
}

// req: MSG-WALK-2
function isOccurrence(v: Container): boolean {
  if (!isRecord(v)) return false;
  const name = labelName(v.label);
  return name !== undefined && DESC_LABELS.has(name);
}

// req: MSG-WALK-1 — list: elements; struct: key then value per entry; record: label then fields.
function childCount(c: Container): number {
  if (isList(c)) return c.length;
  if (isStruct(c)) return 2 * c.entries.length;
  return 1 + c.fields.length;
}

function childAt(c: Container, i: number): SyrupValue {
  if (isList(c)) return c[i]!;
  if (isStruct(c)) {
    const e = c.entries[Math.floor(i / 2)]!;
    return i % 2 === 0 ? e[0] : e[1];
  }
  return i === 0 ? c.label : c.fields[i - 1]!;
}

function readMaxDepth(options: TraversalOptions | undefined): number {
  // req: MSG-OPT-1
  return intOption(options, options === undefined ? undefined : options.maxDepth, 'maxDepth', 0, 1000, 128);
}

/** The validating pre-order walk shared by both functions (MSG-WALK-3). */
function walk(value: SyrupValue, maxDepth: number): Descriptor[] {
  const found: Descriptor[] = [];
  const values: SyrupValue[] = [value];
  const depths: number[] = [1];
  while (values.length > 0) {
    const v = values.pop()!;
    const d = depths.pop()!;
    // req: MSG-WALK-3 — leaves are not depth-checked
    if (!isContainer(v)) continue;
    // req: MSG-WALK-3
    if (d > maxDepth) throw new MessageError('TOO_DEEP', `container deeper than maxDepth ${maxDepth}`);
    if (isOccurrence(v)) {
      // req: MSG-WALK-2, MSG-WALK-3 — parsed, errors unchanged, children not walked
      found.push(descFromSyrup(v));
      continue;
    }
    // req: MSG-WALK-6 — explicit stack; children pushed in reverse for pre-order
    for (let i = childCount(v) - 1; i >= 0; i--) {
      values.push(childAt(v, i));
      depths.push(d + 1);
    }
  }
  return found;
}

// req: MSG-WALK-4
export function collectDescriptors(value: SyrupValue, options?: TraversalOptions): readonly Descriptor[] {
  const maxDepth = readMaxDepth(options);
  return Object.freeze(walk(value, maxDepth));
}

interface Frame {
  readonly src: Container;
  readonly n: number;
  i: number;
  readonly out: SyrupValue[];
}

function frameOf(c: Container): Frame {
  return { src: c, n: childCount(c), i: 0, out: [] };
}

// req: MSG-WALK-5
function build(f: Frame): SyrupValue {
  const { src, out } = f;
  if (isList(src)) return Object.freeze(out);
  if (isStruct(src)) {
    const entries: SyrupStructEntry[] = [];
    for (let j = 0; j + 1 < out.length; j += 2) entries.push([out[j]!, out[j + 1]!]);
    return struct(entries);
  }
  return record(out[0]!, out.slice(1));
}

/** Post-order rebuild; occurrences are replaced, in walk order, by `results`. */
function rebuild(value: SyrupValue, results: readonly SyrupValue[]): SyrupValue {
  if (!isContainer(value)) return value;
  if (isOccurrence(value)) return results[0]!;
  let k = 0;
  const stack: Frame[] = [frameOf(value)];
  for (;;) {
    const top = stack[stack.length - 1]!;
    if (top.i < top.n) {
      const c = childAt(top.src, top.i++);
      // req: MSG-WALK-5 — leaves kept by identity
      if (!isContainer(c)) top.out.push(c);
      else if (isOccurrence(c)) top.out.push(results[k++]!);
      else stack.push(frameOf(c));
    } else {
      stack.pop();
      const built = build(top);
      if (stack.length === 0) return built;
      stack[stack.length - 1]!.out.push(built);
    }
  }
}

// req: MSG-WALK-5
export function mapDescriptors(
  value: SyrupValue,
  fn: (desc: Descriptor, index: number) => SyrupValue,
  options?: TraversalOptions,
): SyrupValue {
  const maxDepth = readMaxDepth(options);
  const found = walk(value, maxDepth); // whole walk and checks before any fn call
  const results: SyrupValue[] = [];
  for (let i = 0; i < found.length; i++) results.push(fn(found[i]!, i));
  return rebuild(value, results);
}
