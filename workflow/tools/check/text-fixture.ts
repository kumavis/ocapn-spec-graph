// Fixture projects of the example text target (workflow/examples/text-target/): the core's
// tests drive the tool through it, so they need no other target.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { type Fixture, REPO, emptyProject } from './fixture.ts';

/** The text target's module and its constraint library. */
export const TEXT_TARGET = path.join(REPO, 'examples', 'text-target', 'target.ts');
export const TEXT_CONSTRAINTS = path.join(REPO, 'examples', 'text-target', 'constraints');
/** The protocol's constraint library (traceability). */
export const PROTOCOL_CONSTRAINTS = path.join(REPO, 'constraints');

const SECTIONS = `## Vectors
- see checks

## Decisions
None.

## Open questions
None.
`;

export const TEXT_ALPHA_MD = `---
id: alpha
kind: behaviour
depends: []   # leaf
upstream: [none]
---
# Alpha

Adds numbers.

## Contract
\`add(a, b)\` returns a number and never fails.

## Requirements
- **ALPHA-ADD-1** \`add(a, b)\` returns the sum of a and b.
- **ALPHA-ADD-2** \`add\` is commutative
  for all finite inputs.

${SECTIONS}`;

export const TEXT_BETA_MD = `---
id: beta
kind: behaviour
depends: [alpha]
upstream: []
---
# Beta

Doubles numbers using alpha.

## Contract
\`double(x)\` returns a number.

## Requirements
- **BETA-DBL-1** \`double(x)\` returns \`add(x, x)\`.

${SECTIONS}`;

/** Two units, alpha and beta (beta depends on alpha), that pass `check`. */
export const TEXT_GOOD_FILES: Record<string, string> = {
  'spec/nodes/alpha.md': TEXT_ALPHA_MD,
  'spec/nodes/beta.md': TEXT_BETA_MD,
  'gen/alpha/main.txt': `req: ALPHA-ADD-1
add returns the sum of a and b
req: ALPHA-ADD-2
add is commutative
`,
  'gen/alpha/check/add.checks': `ALPHA-ADD-1: contains the sum of a and b
ALPHA-ADD-2: contains commutative
`,
  'gen/beta/main.txt': `req: BETA-DBL-1
double returns add(x, x)
`,
  'gen/beta/check/double.checks': `BETA-DBL-1: contains add(x, x)
`,
};

/** A five-requirement alpha, for per-requirement changes (as the TS fixture's ALPHA5). */
export const TEXT_ALPHA5_MD = `---
id: alpha
kind: behaviour
depends: []
upstream: [none]
---
# Alpha

Arithmetic on numbers.

## Contract
\`add\`, \`neg\` and \`mul\` return numbers and never fail.

## Requirements
- **ALPHA-ADD-1** \`add(a, b)\` returns the sum of a and b.
- **ALPHA-ADD-2** \`add\` is commutative
  for all finite inputs.
- **ALPHA-NEG-1** \`neg(x)\` returns the negation of x.
- **ALPHA-MUL-1** \`mul(a, b)\` returns the product of a and b.
- **ALPHA-MUL-2** \`mul(a, 0)\` is 0 for every positive a.

## Vectors
- \`add(2, 3)\` = 5; \`neg(2)\` = -2; \`mul(2, 3)\` = 6

## Decisions
None.

## Open questions
None.
`;

export const TEXT_ALPHA5_FILES: Record<string, string> = {
  'spec/nodes/alpha.md': TEXT_ALPHA5_MD,
  'gen/alpha/neg.txt': `req: ALPHA-NEG-1
neg returns the negation of x
`,
  'gen/alpha/mul.txt': `req: ALPHA-MUL-1, ALPHA-MUL-2
mul returns the product of a and b
`,
  'gen/alpha/check/more.checks': `ALPHA-NEG-1: contains negation
ALPHA-MUL-1: contains product
ALPHA-MUL-2: contains product
`,
};

/** The spec/config.json of a project that uses the text target (by its absolute path) under each name given; the first is the default. */
export function textConfig(names: string[] = ['text'], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ targets: Object.fromEntries(names.map((n) => [n, TEXT_TARGET])), defaultTarget: names[0], ...extra }, null, 2) + '\n';
}

/**
 * A fixture project of the text target: spec/config.json naming it as `text` (the default), the
 * protocol's and the text target's constraint libraries in spec/constraints/, and `files` over
 * TEXT_GOOD_FILES (only `files` when `bare`).
 */
export function makeTextFixture(files: Record<string, string> = {}, opts: { bare?: boolean } = {}): Fixture {
  const f = emptyProject();
  for (const lib of [PROTOCOL_CONSTRAINTS, TEXT_CONSTRAINTS]) fs.cpSync(lib, path.join(f.root, 'spec', 'constraints'), { recursive: true });
  f.write('spec/config.json', textConfig());
  for (const [rel, content] of Object.entries(opts.bare === true ? files : { ...TEXT_GOOD_FILES, ...files })) f.write(rel, content);
  return f;
}
