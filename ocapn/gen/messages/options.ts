// Option validation (MSG-OPT-1).

/** Reads one integer option: undefined means the default; anything else must be an integer in lo..hi. */
// req: MSG-OPT-1
export function intOption(value: unknown, name: string, lo: number, hi: number, dflt: number): number {
  if (value === undefined) return dflt;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < lo || value > hi) {
    throw new RangeError(`${name} must be an integer in ${lo}..${hi}`);
  }
  return value === 0 ? 0 : value; // -0 means 0
}
