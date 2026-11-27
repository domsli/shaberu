import { File, FileMode, Paths } from 'expo-file-system';
import { Gunzip } from 'fflate';
import { useSyncExternalStore } from 'react';
import {
  bundledAssetUrls,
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
  if (out.exists) out.delete();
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
    if (compressed.exists) compressed.delete();
    const task = File.createDownloadTask(m.url, compressed, {
      onProgress: ({ bytesWritten, totalBytes }) =>
        setStatus({
          phase: 'downloading',
          fraction: bytesWritten / (totalBytes > 0 ? totalBytes : m.compressedSize),
          totalBytes: totalBytes > 0 ? totalBytes : m.compressedSize,
        }),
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
      if (compressed.exists) compressed.delete();
      setStatus({ phase: 'idle' });
      return;
    }
    if (!downloaded) throw new Error('The download was cancelled.');

    const database = new File(databaseUri(fileName));
    setStatus({ phase: 'decompressing', fraction: 0 });
    await gunzipFile(compressed, database, (fraction) => setStatus({ phase: 'decompressing', fraction }));
    compressed.delete();

    setStatus({ phase: 'verifying' });
    const digest = (await database.digest('SHA-256')).toLowerCase();
    if (digest !== m.sha256.toLowerCase()) {
      database.delete();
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
      if (compressed.exists) compressed.delete();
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
