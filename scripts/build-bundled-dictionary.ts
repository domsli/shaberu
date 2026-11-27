/**
 * Builds the Bundled Dictionary (ADR-0003): downloads the pinned Jitendex
 * release, imports it with the engine's own importer under Node, smoke-tests
 * the result, then writes a gzip-compressed database and a manifest to
 * build-output/ for CI to publish as GitHub release assets.
 *
 * Usage: npm run build:bundled [-- --zip path/to/jitendex-yomitan.zip]
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { buildDictionaryFile, createEngine, DICTIONARY_SCHEMA_VERSION } from '../src/engine';
import { createBetterSqlite3Driver } from '../src/engine/drivers/better-sqlite3';
import { bundledAssetUrls, type BundledDictionaryManifest } from '../src/engine/bundled-manifest';

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'build-output');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'bundled-dictionary.json'), 'utf8')) as {
  version: string;
  source: string;
  sourceSha256: string;
  releaseRepository: string;
};

function sha256(file: string): string {
  const hash = createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  let n: number;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return hash.digest('hex');
}

async function sourceZip(): Promise<Uint8Array> {
  const i = process.argv.indexOf('--zip');
  let bytes: Uint8Array;
  if (i > 0) {
    bytes = new Uint8Array(fs.readFileSync(process.argv[i + 1]));
  } else {
    console.log(`Downloading ${config.source}`);
    const res = await fetch(config.source);
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== config.sourceSha256) {
    throw new Error(`Source checksum mismatch: expected ${config.sourceSha256}, got ${actual}`);
  }
  return bytes;
}

function smokeTest(dbPath: string, fileName: string): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shaberu-smoke-'));
  fs.copyFileSync(dbPath, path.join(dir, fileName));
  const engine = createEngine({ driver: createBetterSqlite3Driver(dir) });
  try {
    engine.installDictionaryFile(fileName, { bundledVersion: config.version });
    const expectations: [string, string][] = [
      ['猫', '猫'],
      ['ねこ', '猫'],
      ['食べる', '食べる'],
      ['食べなかった', '食べる'],
      ['cat', '猫'],
    ];
    for (const [query, expression] of expectations) {
      const top = engine.search(query).groups.slice(0, 5).map((g) => g.expression);
      if (!top.includes(expression)) {
        throw new Error(`Smoke check failed: "${query}" should find ${expression} in its top results, got ${top.join(', ')}`);
      }
      console.log(`  ✓ ${query} → ${top.join(', ')}`);
    }
  } finally {
    engine.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const zip = await sourceZip();
  const fileName = `bundled-${config.version}.db`;
  const dbPath = path.join(OUT, fileName);
  const driver = createBetterSqlite3Driver(OUT);

  console.log('Importing with the engine importer…');
  let last = -1;
  const { title, revision } = await buildDictionaryFile(driver, fileName, zip, {
    onProgress: ({ fraction }) => {
      const pct = Math.floor(fraction * 10) * 10;
      if (pct !== last) console.log(`  ${pct}%`);
      last = pct;
    },
  });
  const db = driver.open(fileName);
  db.exec('PRAGMA journal_mode = DELETE');
  db.exec('VACUUM');
  db.close();

  console.log('Smoke check…');
  smokeTest(dbPath, fileName);

  console.log('Compressing…');
  const gzPath = `${dbPath}.gz`;
  await pipeline(fs.createReadStream(dbPath), createGzip({ level: 9 }), fs.createWriteStream(gzPath));

  const urls = bundledAssetUrls(config.releaseRepository, config.version);
  const manifest: BundledDictionaryManifest = {
    version: config.version,
    schemaVersion: DICTIONARY_SCHEMA_VERSION,
    title,
    revision,
    url: urls.database,
    compressedSize: fs.statSync(gzPath).size,
    size: fs.statSync(dbPath).size,
    sha256: sha256(dbPath),
  };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
  console.log(`Database: ${mb(manifest.size)} on device, ${mb(manifest.compressedSize)} to download`);
  console.log(`Wrote ${path.relative(ROOT, gzPath)} and build-output/manifest.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
