import { strToU8, zipSync } from 'fflate';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createBetterSqlite3Driver } from '../drivers/better-sqlite3';
import { createEngine, type Engine } from '../index';
import type { SqlDriver } from '../sql';

/** A row of a Yomitan v3 term bank. */
export type TermRow = [
  expression: string,
  reading: string,
  definitionTags: string | null,
  rules: string,
  score: number,
  glossary: unknown[],
  sequence: number,
  termTags: string,
];

export function term(
  expression: string,
  reading: string,
  glossary: unknown[],
  options: { rules?: string; score?: number; definitionTags?: string; termTags?: string; sequence?: number } = {},
): TermRow {
  return [
    expression,
    reading,
    options.definitionTags ?? '',
    options.rules ?? '',
    options.score ?? 0,
    glossary,
    options.sequence ?? 0,
    options.termTags ?? '',
  ];
}

export interface FixtureDictionary {
  title?: string;
  revision?: string;
  index?: Record<string, unknown>;
  terms?: TermRow[];
  termMeta?: unknown[];
  tags?: unknown[];
  kanji?: unknown[];
  kanjiMeta?: unknown[];
  files?: Record<string, Uint8Array>;
}

/** Builds a Yomitan dictionary zip in memory. */
export function buildDictionaryZip(dict: FixtureDictionary): Uint8Array {
  const entries: Record<string, Uint8Array> = {
    'index.json': strToU8(
      JSON.stringify({
        title: dict.title ?? 'Test Dictionary',
        revision: dict.revision ?? 'rev1',
        format: 3,
        ...dict.index,
      }),
    ),
  };
  if (dict.terms) entries['term_bank_1.json'] = strToU8(JSON.stringify(dict.terms));
  if (dict.termMeta) entries['term_meta_bank_1.json'] = strToU8(JSON.stringify(dict.termMeta));
  if (dict.tags) entries['tag_bank_1.json'] = strToU8(JSON.stringify(dict.tags));
  if (dict.kanji) entries['kanji_bank_1.json'] = strToU8(JSON.stringify(dict.kanji));
  if (dict.kanjiMeta) entries['kanji_meta_bank_1.json'] = strToU8(JSON.stringify(dict.kanjiMeta));
  Object.assign(entries, dict.files ?? {});
  return zipSync(entries);
}

export interface TestContext {
  engine: Engine;
  driver: SqlDriver;
  directory: string;
  /** Opens a fresh engine over the same files, as if the app restarted. */
  reopen(): Engine;
}

export function createTestEngine(): TestContext {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shaberu-test-'));
  const driver = createBetterSqlite3Driver(directory);
  const ctx: TestContext = {
    engine: createEngine({ driver }),
    driver,
    directory,
    reopen() {
      ctx.engine.close();
      ctx.engine = createEngine({ driver });
      return ctx.engine;
    },
  };
  return ctx;
}

/** Expression/Reading pairs of the search results, in order. */
export function keys(groups: { expression: string; reading: string }[]): string[] {
  return groups.map((g) => `${g.expression}【${g.reading}】`);
}
