// Option validation for TraversalOptions and FrameDecoderOptions.

export interface TraversalOptions {
  /** Max container depth. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
}

export interface FrameDecoderOptions {
  /** Max payload bytes of one frame. Integer 1..1073741824. Default 16777216. */
  readonly maxFrameBytes?: number;
  /** Passed to syrup decode for each payload. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Passed to syrup decode for each payload. Integer 1..100000. Default 1024. */
  readonly maxIntegerDigits?: number;
}

export interface ResolvedTraversal { readonly maxDepth: number; }
export interface ResolvedFrame {
  readonly maxFrameBytes: number;
  readonly maxDepth: number;
  readonly maxIntegerDigits: number;
}

// req: MSG-OPT-1 — undefined or a non-null object; anything else is a RangeError.
function checkContainer(options: unknown, what: string): void {
  if (options === undefined) return;
  if (typeof options !== 'object' || options === null) {
    throw new RangeError(`${what} must be undefined or an object`);
  }
}

// req: MSG-OPT-1 — undefined means the default; otherwise an integer in range (-0 is 0).
function readInt(value: unknown, name: string, lo: number, hi: number, dflt: number): number {
  if (value === undefined) return dflt;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < lo || value > hi) {
    throw new RangeError(`${name} must be an integer in ${lo}..${hi}`);
  }
  return value === 0 ? 0 : value;
}

export function resolveTraversal(options: TraversalOptions | undefined): ResolvedTraversal {
  checkContainer(options, 'TraversalOptions');
  // Ordinary property access: inherited properties count.
  const maxDepth = readInt(options === undefined ? undefined : options.maxDepth, 'maxDepth', 0, 1000, 128);
  return { maxDepth };
}

export function resolveFrame(options: FrameDecoderOptions | undefined): ResolvedFrame {
  checkContainer(options, 'FrameDecoderOptions');
  const o = options;
  const maxFrameBytes = readInt(o === undefined ? undefined : o.maxFrameBytes, 'maxFrameBytes', 1, 1073741824, 16777216);
  const maxDepth = readInt(o === undefined ? undefined : o.maxDepth, 'maxDepth', 0, 1000, 128);
  const maxIntegerDigits = readInt(o === undefined ? undefined : o.maxIntegerDigits, 'maxIntegerDigits', 1, 100000, 1024);
  return { maxFrameBytes, maxDepth, maxIntegerDigits };
}
