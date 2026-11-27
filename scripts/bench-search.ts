/**
 * Times searches against a built Bundled Dictionary database.
 * Usage: npx tsx scripts/bench-search.ts build-output/bundled-<version>.db [query...]
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createEngine } from '../src/engine';
import { createBetterSqlite3Driver } from '../src/engine/drivers/better-sqlite3';

const [file, ...args] = process.argv.slice(2);
const queries = args.length > 0 ? args : ['た', 'たべ', '猫', '食べさせられなかった', 'cat', 'to eat', 'house'];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shaberu-bench-'));
fs.copyFileSync(file, path.join(dir, 'bundled.db'));
const engine = createEngine({ driver: createBetterSqlite3Driver(dir) });
engine.installDictionaryFile('bundled.db', { bundledVersion: 'bench' });
for (const q of queries) {
  const start = performance.now();
  const result = engine.search(q);
  const ms = performance.now() - start;
  const top = result.groups.slice(0, 6).map((g) => g.expression).join(' ');
  console.log(`${q.padEnd(12)} ${ms.toFixed(0).padStart(5)} ms  ${String(result.groups.length).padStart(3)}  ${top}`);
}
engine.close();
fs.rmSync(dir, { recursive: true, force: true });
