/**
 * The manifest CI publishes next to the Bundled Dictionary database
 * (ADR-0003). The app reads it to download, verify and update the Bundled
 * Dictionary.
 */
export interface BundledDictionaryManifest {
  /** The Bundled Dictionary build version, e.g. the pinned Jitendex release. */
  version: string;
  /** The Dictionary database schema the file uses. */
  schemaVersion: number;
  title: string;
  revision: string;
  /** Where to download the gzip-compressed database. */
  url: string;
  /** Size of the download in bytes. */
  compressedSize: number;
  /** Size of the decompressed database in bytes. */
  size: number;
  /** SHA-256 (hex) of the decompressed database. */
  sha256: string;
}

/** The release that always carries the latest manifest. */
export const BUNDLED_MANIFEST_TAG = 'bundled-dictionary';

export function bundledAssetUrls(repository: string, version: string) {
  const base = `https://github.com/${repository}/releases/download`;
  return {
    database: `${base}/bundled-dictionary-${version}/bundled-${version}.db.gz`,
    latestManifest: `${base}/${BUNDLED_MANIFEST_TAG}/manifest.json`,
  };
}

/** Parses a manifest, returning null if it is malformed. */
export function parseBundledManifest(value: unknown): BundledDictionaryManifest | null {
  if (!value || typeof value !== 'object') return null;
  const m = value as Record<string, unknown>;
  const strings = ['version', 'title', 'revision', 'url', 'sha256'] as const;
  const numbers = ['schemaVersion', 'compressedSize', 'size'] as const;
  if (strings.some((k) => typeof m[k] !== 'string')) return null;
  if (numbers.some((k) => typeof m[k] !== 'number')) return null;
  return m as unknown as BundledDictionaryManifest;
}
