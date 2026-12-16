// The Lean toolchain a lean unit's checks run with: the pinned release fetch-lean downloads into
// <root>/.tools/, or a toolchain directory the project names (spec/config.json "lean".toolchain).

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import * as zlib from 'node:zlib';
import type { CommandContext, RunResult, Spec } from '../../workflow/tools/target-api.ts';
import { firstLine, ownName, relTo } from './host.ts';
import { LEAN_TOOLCHAIN, leanConfigOf } from './lean.ts';

/** The file fetch-lean writes into the unpacked toolchain once it is complete: the archive's sha256. */
export const FETCHED_MARKER = '.specgraph-fetched';

/** The toolchain directory fetch-lean writes for this project. */
export const defaultToolchainPath = (root: string): string => path.join(root, '.tools', LEAN_TOOLCHAIN.dir);

export interface Toolchain {
  dir: string;
  lean: string;
  leanchecker: string;
  /** `lean --version`, its first line. */
  version: string;
}

const versions = new Map<string, string | null>();

/** The first line of `<lean> --version`, or null when it cannot be run. */
export function leanVersion(lean: string): string | null {
  const hit = versions.get(lean);
  if (hit !== undefined) return hit;
  const r = spawnSync(lean, ['--version'], { encoding: 'utf8', timeout: 60 * 1000, env: { PATH: process.env['PATH'] ?? '' } });
  const v = r.error || r.status !== 0 ? null : ((r.stdout ?? '').split('\n')[0] ?? '').trim() || null;
  versions.set(lean, v);
  return v;
}

/** The toolchain a project's lean units are checked with, or why there is none (naming fetch-lean or the config key). */
export function resolveToolchainAt(root: string, configured: string | null): Toolchain | { error: string } {
  const dir = configured ?? defaultToolchainPath(root);
  const shown = relTo(root, dir).startsWith('..') ? dir : relTo(root, dir);
  const lean = path.join(dir, 'bin', 'lean');
  const leanchecker = path.join(dir, 'bin', 'leanchecker');
  if (configured === null) {
    const marker = path.join(dir, FETCHED_MARKER);
    if (!fs.existsSync(marker)) return { error: `Lean is not installed: no ${shown}/; run: specgraph --root <project> fetch-lean (or set ${ownName()}.toolchain in spec/config.json to a toolchain you installed)` };
    if (fs.readFileSync(marker, 'utf8').trim() !== LEAN_TOOLCHAIN.sha256) return { error: `${shown}/ is not the pinned Lean ${LEAN_TOOLCHAIN.version} (it was fetched from another archive); run fetch-lean again` };
  }
  if (!fs.existsSync(lean)) return { error: `no Lean at ${shown}/bin/lean${configured !== null ? ' (lean.toolchain in spec/config.json names a Lean 4 toolchain directory, the one holding bin/lean)' : ''}` };
  if (!fs.existsSync(leanchecker)) return { error: `the toolchain at ${shown}/ has no bin/leanchecker: the target replays every proof through the kernel with it; use a Lean 4 toolchain that ships it (the pinned ${LEAN_TOOLCHAIN.version} does)` };
  const version = leanVersion(lean);
  if (version === null) return { error: `${shown}/bin/lean does not run (lean --version failed)${process.platform !== 'linux' || process.arch !== 'x64' ? `: the pinned toolchain is for Linux x86_64; on ${process.platform} ${process.arch}, install Lean ${LEAN_TOOLCHAIN.version} yourself and set lean.toolchain` : ''}` };
  return { dir, lean, leanchecker, version };
}

export const resolveToolchain = (spec: Spec): Toolchain | { error: string } => resolveToolchainAt(spec.root, leanConfigOf(spec).toolchain);

/** Download `url` (https, or file:// for a local copy) into `dest`, hashing it on the way; curl is the fallback when fetch cannot reach it. */
async function downloadTo(url: string, dest: string): Promise<{ sha256: string } | { error: string }> {
  const hash = (): string => createHash('sha256').update(fs.readFileSync(dest)).digest('hex');
  if (url.startsWith('file://')) {
    try {
      fs.copyFileSync(new URL(url), dest);
      return { sha256: hash() };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
  let why = '';
  try {
    const r = await fetch(url, { redirect: 'follow' });
    if (r.ok && r.body !== null) {
      await pipeline(Readable.fromWeb(r.body as import('node:stream/web').ReadableStream), fs.createWriteStream(dest)); // narrow: the DOM and node stream types name the same stream
      return { sha256: hash() };
    }
    why = `HTTP ${r.status}`;
  } catch (e) {
    why = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
  }
  const c = spawnSync('curl', ['-fsSL', '--max-time', '1800', '-o', dest, url], { encoding: 'utf8' });
  if (!c.error && c.status === 0 && fs.existsSync(dest)) return { sha256: hash() };
  return { error: `${why}${c.error ? '; curl is not available' : `; curl: ${firstLine((c.stderr ?? '').trim(), 200)}`}` };
}

/** Unpack a .tar.zst archive into `into` (zstd in Node, the tar in the system's `tar`). */
async function untarZst(archive: string, into: string): Promise<string> {
  fs.mkdirSync(into, { recursive: true });
  const tar = spawn('tar', ['-xf', '-', '-C', into], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  tar.stderr.on('data', (d: Buffer) => {
    err += d.toString();
  });
  const exited = new Promise<number | null>((resolve) => {
    tar.on('error', (e) => {
      err += e.message;
      resolve(null);
    });
    tar.on('close', (code) => resolve(code));
  });
  let piped = '';
  try {
    await pipeline(fs.createReadStream(archive), zlib.createZstdDecompress(), tar.stdin);
  } catch (e) {
    const c = (e as { code?: unknown }).code; // narrow: a stream error may carry a code
    // tar stops reading at the archive's end marker and may close its input before the padding
    // after it is written: that is not an error when tar itself succeeds.
    piped = c === 'ERR_STREAM_PREMATURE_CLOSE' || c === 'EPIPE' ? '' : e instanceof Error ? e.message : String(e);
  }
  const code = await exited;
  return code === 0 && err === '' && piped === '' ? '' : `could not unpack: ${firstLine((err + piped).trim() || `tar exited with ${String(code)}`, 200)}`;
}

/**
 * `fetch-lean`: download the pinned Lean release archive, check its sha256, and unpack it into
 * <root>/.tools/<dir>/; nothing is unpacked unless the hash matches. Already present: nothing to
 * do. `extra.leanToolchainUrl` / `extra.leanToolchainSha256` replace the pin (tests use a local file).
 */
export async function fetchToolsCommand(ctx: CommandContext, extra: Record<string, unknown> = {}): Promise<RunResult> {
  if (ctx.args.length > 0) return { code: 2, stdout: '', stderr: 'usage: specgraph fetch-lean\n' };
  const url = typeof extra['leanToolchainUrl'] === 'string' ? extra['leanToolchainUrl'] : LEAN_TOOLCHAIN.url;
  const want = typeof extra['leanToolchainSha256'] === 'string' ? extra['leanToolchainSha256'] : LEAN_TOOLCHAIN.sha256;
  const dest = defaultToolchainPath(ctx.root);
  const rel = relTo(ctx.root, dest);
  const json: Record<string, unknown> = { version: LEAN_TOOLCHAIN.version, url, sha256: want, toolchain: rel };
  const finish = (code: number, stdout: string, stderr = ''): RunResult => ({ code, stdout: ctx.json ? JSON.stringify(json, null, 2) + '\n' : stdout, stderr });
  const marker = path.join(dest, FETCHED_MARKER);
  if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() === want) {
    json['action'] = 'current';
    return finish(0, `Lean ${LEAN_TOOLCHAIN.version} already present: ${rel}/\n`);
  }
  const notes: string[] = [];
  if (url === LEAN_TOOLCHAIN.url && (process.platform !== 'linux' || process.arch !== 'x64')) {
    notes.push(`warning: the pinned toolchain is for Linux x86_64 (this is ${process.platform} ${process.arch}); install Lean ${LEAN_TOOLCHAIN.version} yourself and set lean.toolchain in spec/config.json`);
  }
  const tools = path.dirname(dest);
  fs.mkdirSync(tools, { recursive: true });
  const part = path.join(tools, `${LEAN_TOOLCHAIN.dir}.tar.zst.part-${process.pid}`);
  const staging = path.join(tools, `.unpack-${process.pid}`);
  try {
    ctx.progress(`downloading ${url}`);
    const got = await downloadTo(url, part);
    if ('error' in got) {
      json['action'] = 'failed';
      return finish(1, '', `fetch-lean: download of ${url} failed: ${got.error}; ${rel}/ is unchanged\n`);
    }
    if (got.sha256 !== want) {
      json['action'] = 'failed';
      return finish(1, '', `fetch-lean: ${url} has sha256 ${got.sha256}, not the pinned ${want}; nothing written\n`);
    }
    ctx.progress(`unpacking into ${rel}/`);
    const e = await untarZst(part, staging);
    const unpacked = path.join(staging, LEAN_TOOLCHAIN.dir);
    if (e !== '' || !fs.existsSync(unpacked)) {
      json['action'] = 'failed';
      return finish(1, '', `fetch-lean: ${e !== '' ? e : `the archive holds no ${LEAN_TOOLCHAIN.dir}/`}; ${rel}/ is unchanged\n`);
    }
    const had = fs.existsSync(dest);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(unpacked, dest);
    fs.writeFileSync(marker, want + '\n');
    json['action'] = had ? 'replaced' : 'fetched';
    return finish(0, [...notes, `${had ? 'replaced' : 'fetched'} Lean ${LEAN_TOOLCHAIN.version} (archive sha256 ${want.slice(0, 12)}…) into ${rel}/`].join('\n') + '\n');
  } finally {
    fs.rmSync(part, { force: true });
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
