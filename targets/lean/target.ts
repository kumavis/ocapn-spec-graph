// The lean target: units that are Lean 4 developments — a model, statements of what must hold of
// it, and proofs the kernel checks (lean.ts, run.ts). Its module's default export is the
// TargetFactory of tools/target-api.ts; the core knows nothing else of it.

import type { Target, TargetFactory, TargetFindings } from '../../workflow/tools/target-api.ts';
import { setHost } from './host.ts';
import {
  LEAN_NODE_KEYS,
  MECHANISED_LEAN,
  analyzeLeanUnit,
  checkedOnlyOf,
  leanDependencyError,
  leanFindings,
  leanLoadConfig,
  leanReadNodeKeys,
  leanStatusNotes,
  leanTraceNotes,
  leanValidateNode,
  modelledBy,
  modelsOf,
  restrictionWarnings,
  restrictionsOf,
} from './lean.ts';
import { leanChecksRun, proveCommand } from './run.ts';
import { leanDoctor, leanInit } from './setup.ts';
import { fetchToolsCommand } from './tools.ts';

const factory: TargetFactory = (host, name): Target => {
  setHost(host, name);
  return {
    api: 1,
    name,
    description: 'Lean 4 models, statements and kernel-checked proofs',
    runner: 'lean',
    runnerInRecords: true,
    evidenceDirs: [],
    constraintLibrary: 'constraints',
    mechanised: MECHANISED_LEAN,
    nodeKeys: LEAN_NODE_KEYS,
    readNodeKeys: (fm, report) => leanReadNodeKeys(fm, report),
    validateNode: (node, spec, report) => leanValidateNode(node, spec, report),
    dependencyError: (dependant, dependency) => leanDependencyError(dependant, dependency),
    statusNotes: (node, spec) => leanStatusNotes(node, spec),
    // status --json: the same fields, with the same meaning, as the tla target's.
    statusFields: (node, spec) => ({ models: modelsOf(node), modelledBy: modelledBy(spec, node.id), checkedOnly: checkedOnlyOf(node), restrictions: restrictionsOf(node) }),
    traceNotes: (node, id, spec) => leanTraceNotes(node, id, spec),
    lockWarnings: (unit) => (unit.node !== null ? restrictionWarnings(unit.spec, unit.node) : []),
    analyze: (unit) => analyzeLeanUnit(unit.spec, unit.id),
    // LEAN-8 is the lean target's traceability; it does not mechanise TRACE-1..3.
    citationForms: {
      cites: { req: '-- req:', 'req-none': '-- req-none:', test: 'statement', 'skipped-test': 'statement', suite: 'statement' },
      missingCheck: 'no statement of gen/{unit}/check/ cites {id}',
      missingImpl: 'no -- req: {id} in the model (gen/{unit}/*.lean) and no -- req-none:',
    },
    findings: (units) => {
      const out = new Map<string, TargetFindings>();
      for (const u of units) {
        const { findings, warnings } = leanFindings(u.spec, u.id);
        out.set(u.id, { byRequirement: findings, warnings });
      }
      return out;
    },
    runChecks: (unit) => leanChecksRun(unit.spec, unit.id),
    loadConfig: (raw, root) => leanLoadConfig(raw, root),
    init: (ctx) => leanInit(ctx),
    doctor: (ctx) => leanDoctor(ctx),
    commands: {
      'fetch-lean': {
        usage: `  fetch-lean                  download the pinned Lean toolchain (checked by sha256) and unpack it into .tools/,
                              for units with target: lean`,
        async: true,
        run: (ctx, extra) => fetchToolsCommand(ctx, extra),
      },
      'prove-lean': {
        usage: `  prove-lean <id> [<file>...] elaborate a lean unit (or the named files of it and what they import) and print
                              Lean's messages in full, then each statement's outcome; writes nothing`,
        async: false,
        run: (ctx, _extra, spec) => proveCommand(ctx, spec()),
      },
    },
  };
};

export default factory;
