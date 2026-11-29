import { File, FileMode, Paths } from 'expo-file-system';
import { Gunzip } from 'fflate';
import { useSyncExternalStore } from 'react';
import {
  bundledAssetUrls,
  isNewerBundledVersion,
  parseBundledManifest,
  type BundledDictionaryManifest,
} from '../engine/bundled-manifest';
import { DICTIONARY_SCHEMA_VERSION } from '../engine';
import config from '../../scripts/bundled-dictionary.json';
import { getEngine, notifyEngineChanged } from './engine';
import { databaseUri } from './expo-sqlite-driver';

export type BundledStatus =
  | { phase: 'idle' }
  | { phase: 'checking' }
  | { phase: 'downloading'; fraction: number; totalBytes: number }
  | { phase: 'decompressing'; fraction: number }
  | { phase: 'verifying' }
  | { phase: 'installing' }
  | { phase: 'done'; version: string }
  | { phase: 'error'; message: string };

let status: BundledStatus = { phase: 'idle' };
const listeners = new Set<() => void>();

function setStatus(next: BundledStatus) {
  status = next;
  for (const l of listeners) l();
}

export function useBundledStatus(): BundledStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

export function isBusy(s: BundledStatus = status): boolean {
  return s.phase !== 'idle' && s.phase !== 'done' && s.phase !== 'error';
}

const MANIFEST_URL = bundledAssetUrls(config.releaseRepository, config.version).latestManifest;
const CHUNK = 1 << 20;
let cancelCurrent: (() => void) | null = null;
const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Deletes `file` if it is there. Native `exists` can be stale, and deleting a
 * file that is already gone throws, so a failed delete is ignored here.
 */
function removeFile(file: File): void {
  try {
    file.delete();
  } catch {
    // Already gone (or cannot be removed); nothing to clean up.
  }
}

/** Fetches the latest published Bundled Dictionary manifest. */
export async function fetchLatestManifest(): Promise<BundledDictionaryManifest> {
  const res = await fetch(MANIFEST_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not check for the dictionary (HTTP ${res.status}).`);
  const manifest = parseBundledManifest(await res.json());
  if (!manifest) throw new Error('The dictionary manifest is malformed.');
  if (manifest.schemaVersion !== DICTIONARY_SCHEMA_VERSION) {
    throw new Error('A newer version of Shaberu is needed for the latest Bundled Dictionary.');
  }
  return manifest;
}

/** Decompresses a gzip file into `out`, reporting progress. */
async function gunzipFile(source: File, out: File, onProgress: (fraction: number) => void): Promise<void> {
  removeFile(out);
  out.create();
  const input = source.open(FileMode.ReadOnly);
  const output = out.open(FileMode.Truncate);
  try {
    const total = source.size ?? 1;
    let read = 0;
    const gunzip = new Gunzip((chunk) => output.writeBytesSync(chunk));
    for (;;) {
      const chunk = input.readBytesSync(CHUNK);
      read += chunk.length;
      const final = chunk.length < CHUNK;
      gunzip.push(chunk, final);
      onProgress(Math.min(read / total, 1));
      if (final) break;
      await yieldToUi();
    }
  } finally {
    input.close();
    output.close();
  }
}

/**
 * Downloads, decompresses, verifies and installs a Bundled Dictionary build.
 * A previously installed Bundled Dictionary stays in use until the new one is
 * fully installed. Never throws: failures end in the `error` phase.
 */
export async function installBundledDictionary(manifest?: BundledDictionaryManifest): Promise<void> {
  if (isBusy()) return;
  const compressed = new File(Paths.cache, 'bundled-download.db.gz');
  let fileName: string | null = null;
  try {
    setStatus({ phase: 'checking' });
    const m = manifest ?? (await fetchLatestManifest());
    fileName = `bundled-${m.version}.db`;

    setStatus({ phase: 'downloading', fraction: 0, totalBytes: m.compressedSize });
    removeFile(compressed);
    const task = File.createDownloadTask(m.url, compressed, {
      // The native download module reports these as 64-bit integers, which
      // arrive in JS as BigInt; coerce them so the arithmetic below is valid.
      onProgress: ({ bytesWritten, totalBytes }) => {
        const written = Number(bytesWritten);
        const total = Number(totalBytes);
        setStatus({
          phase: 'downloading',
          fraction: Math.min(written / (total > 0 ? total : m.compressedSize), 1),
          totalBytes: total > 0 ? total : m.compressedSize,
        });
      },
    });
    let cancelled = false;
    cancelCurrent = () => {
      cancelled = true;
      task.cancel();
    };
    const downloaded = await task.downloadAsync().catch((e) => {
      if (cancelled) return null;
      throw e;
    });
    cancelCurrent = null;
    if (cancelled) {
      removeFile(compressed);
      setStatus({ phase: 'idle' });
      return;
    }
    if (!downloaded) throw new Error('The download was cancelled.');

    const database = new File(databaseUri(fileName));
    setStatus({ phase: 'decompressing', fraction: 0 });
    await gunzipFile(compressed, database, (fraction) => setStatus({ phase: 'decompressing', fraction }));
    removeFile(compressed);

    setStatus({ phase: 'verifying' });
    const digest = (await database.digest('SHA-256')).toLowerCase();
    if (digest !== m.sha256.toLowerCase()) {
      removeFile(database);
      throw new Error('The downloaded dictionary is corrupt (checksum mismatch). Please try again.');
    }

    setStatus({ phase: 'installing' });
    await yieldToUi();
    getEngine().installDictionaryFile(fileName, { bundledVersion: m.version });
    notifyEngineChanged();
    setStatus({ phase: 'done', version: m.version });
  } catch (e) {
    cancelCurrent = null;
    try {
      removeFile(compressed);
    } catch {
      // Best-effort cleanup.
    }
    setStatus({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
  }
}

/** Stops a Bundled Dictionary download in progress, if any. */
export function cancelBundledDownload(): void {
  cancelCurrent?.();
}

/** A newer Bundled Dictionary build the user has not dismissed this session, if any. */
let availableUpdate: BundledDictionaryManifest | null = null;
const updateListeners = new Set<() => void>();

function setAvailableUpdate(next: BundledDictionaryManifest | null) {
  availableUpdate = next;
  for (const l of updateListeners) l();
}

export function useAvailableUpdate(): BundledDictionaryManifest | null {
  return useSyncExternalStore(
    (l) => {
      updateListeners.add(l);
      return () => updateListeners.delete(l);
    },
    () => availableUpdate,
  );
}

/**
 * Compares the installed Bundled Dictionary with the latest manifest and
 * records a newer build as an available update. Returns whether one exists.
 * Network failures are quiet: the app works offline.
 */
export async function checkForBundledUpdate(): Promise<boolean> {
  const installed = getEngine().getBundledDictionary();
  if (!installed?.bundledVersion) return false;
  try {
    const latest = await fetchLatestManifest();
    const newer = isNewerBundledVersion(latest.version, installed.bundledVersion);
    setAvailableUpdate(newer ? latest : null);
    return newer;
  } catch {
    return false;
  }
}

export function dismissBundledUpdate(): void {
  setAvailableUpdate(null);
}

/** Downloads and installs the available update; the current build stays usable meanwhile. */
export async function installBundledUpdate(): Promise<void> {
  const update = availableUpdate;
  if (!update) return;
  await installBundledDictionary(update);
  if (status.phase === 'done') setAvailableUpdate(null);
}
