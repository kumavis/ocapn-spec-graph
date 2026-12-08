// Loads the runtime the harness drives: a session module (the session Contract: createVat, Ref, ...)
// and a peer module (the peer Contract: createPeer), from paths that default to the generated units
// and can be overridden:
//   OCAPN_REPLAY_SESSION   default ../gen/session/index.ts
//   OCAPN_REPLAY_PEER      default ../gen/peer/index.ts
// The peer imports its session module itself. A module resolution hook makes that import (and only
// that one) resolve to session-shim.ts, which re-exports the session module unchanged except that
// the Vat it creates passes `flush` to `openSession` as the harness decides. That is the only way
// to reach the session Contract's `flush` option through a peer: the peer Contract has no option for
// it (a finding, see README.md). Nothing else about either module is touched.
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { resolve as resolvePath } from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const ocapn = resolvePath(here, '..');
const fromEnv = (name: string, dflt: string) => {
  const v = process.env[name];
  return v ? resolvePath(process.cwd(), v) : resolvePath(ocapn, dflt);
};

export const sessionPath = fromEnv('OCAPN_REPLAY_SESSION', 'gen/session/index.ts');
export const peerPath = fromEnv('OCAPN_REPLAY_PEER', 'gen/peer/index.ts');
const transcriptionDir = resolvePath(ocapn, 'research/ts-flush-replay');
/** 'generated' when both modules are the generated units' index.ts, otherwise a description. */
export const runtimeLabel = (() => {
  const gs = sessionPath === resolvePath(ocapn, 'gen/session/index.ts');
  const gp = peerPath === resolvePath(ocapn, 'gen/peer/index.ts');
  if (gs && gp) return 'generated units (gen/session, gen/peer)';
  const t = (p: string) => (p.startsWith(transcriptionDir) ? `transcription ${p.slice(ocapn.length + 1)}` : p);
  return `session: ${gs ? 'gen/session' : t(sessionPath)}; peer: ${gp ? 'gen/peer' : t(peerPath)}`;
})();
export const isGenerated = runtimeLabel.startsWith('generated');

for (const [what, p] of [['session', sessionPath], ['peer', peerPath]] as const) {
  if (!existsSync(p)) {
    throw new Error(`replay: the ${what} module ${p} does not exist` +
      (p.includes('/gen/session/') ? ' (the session unit has not been generated yet; set OCAPN_REPLAY_SESSION and OCAPN_REPLAY_PEER to run against the transcriptions, see replay/README.md)' : ''));
  }
}

const sessionUrl = pathToFileURL(sessionPath).href;
const shimUrl = new URL('./session-shim.ts', import.meta.url).href;
(globalThis as any).__ocapnReplaySessionUrl = sessionUrl;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const r = nextResolve(specifier, context);
    if (r.url === sessionUrl && context.parentURL !== shimUrl) return { ...r, url: shimUrl, shortCircuit: true };
    return r;
  },
});

export const session: any = await import(shimUrl);
export const peerModule: any = await import(pathToFileURL(peerPath).href);
if (typeof peerModule.createPeer !== 'function') throw new Error(`replay: ${peerPath} does not export createPeer`);
if (typeof session.createVat !== 'function' || typeof session.Ref !== 'function') throw new Error(`replay: ${sessionPath} does not export createVat and Ref`);
