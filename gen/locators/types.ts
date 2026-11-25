// Value types of the locators contract.

/** One hint: [key, value]. */
export type HintEntry = readonly [key: string, value: string];

/** `false` is the Syrup `f` form; an array is the Syrup struct form. */
export type Hints = false | readonly HintEntry[];

export interface PeerLocator {
  readonly kind: 'peer';
  readonly transport: string;
  readonly designator: string;
  readonly hints: Hints;
}

export interface SturdyRef {
  readonly kind: 'sturdyref';
  readonly peer: PeerLocator;
  readonly swissNum: Uint8Array;
}

export type Locator = PeerLocator | SturdyRef;
