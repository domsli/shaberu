import { strFromU8, unzipSync } from 'fflate';
import {
  createDictionaryIndexes,
  createDictionarySchema,
  DICTIONARY_SCHEMA_VERSION,
} from './dictionary-db';
import { toHiragana } from './kana';
import type { SqlDatabase } from './sql';
import type { Definition, ImportOptions } from './types';

export class InvalidDictionaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidDictionaryError';
  }
}

interface DictionaryIndex {
  title: string;
  revision: string;
  format: number;
}

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function listZipEntries(zip: Uint8Array): string[] {
  const names: string[] = [];
  try {
    unzipSync(zip, {
      filter: (file) => {
        names.push(file.name);
        return false;
      },
    });
  } catch (e) {
    throw new InvalidDictionaryError('The file is not a valid zip archive.');
  }
  return names;
}

function readZipEntry(zip: Uint8Array, name: string): Uint8Array {
  const out = unzipSync(zip, { filter: (file) => file.name === name });
  const data = out[name];
  if (!data) throw new InvalidDictionaryError(`Missing ${name} in the archive.`);
  return data;
}

function readJson(zip: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(strFromU8(readZipEntry(zip, name)));
  } catch (e) {
    if (e instanceof InvalidDictionaryError) throw e;
    throw new InvalidDictionaryError(`${name} is not valid JSON.`);
  }
}

function bankFiles(names: string[], prefix: string): string[] {
  const pattern = new RegExp(`^${prefix}_(\\d+)\\.json$`);
  return names
    .map((n) => ({ n, m: pattern.exec(n) }))
    .filter((x) => x.m)
    .sort((a, b) => Number(a.m![1]) - Number(b.m![1]))
    .map((x) => x.n);
}

function parseIndex(value: unknown): DictionaryIndex {
  if (!value || typeof value !== 'object') throw new InvalidDictionaryError('index.json is not an object.');
  const v = value as Record<string, unknown>;
  if (typeof v.title !== 'string' || v.title.length === 0) {
    throw new InvalidDictionaryError('index.json has no title.');
  }
  const format = Number(v.format ?? v.version);
  if (format !== 1 && format !== 2 && format !== 3) {
    throw new InvalidDictionaryError(`Unsupported Yomitan dictionary format: ${String(v.format ?? v.version)}.`);
  }
  return { title: v.title, revision: String(v.revision ?? ''), format };
}

function normaliseDefinition(item: unknown): Definition | null {
  if (typeof item === 'string') return { type: 'text', text: item };
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const d = item as Record<string, unknown>;
    if (d.type === 'text' && typeof d.text === 'string') return { type: 'text', text: d.text };
    if (d.type === 'structured-content') return { type: 'structured-content', content: d.content as never };
    if (d.type === 'image' && typeof d.path === 'string') return { ...(d as { path: string }), type: 'image' };
  }
  // Deinflection arrays ([uninflected, rules]) and unknown shapes are skipped.
  return null;
}

/**
 * Imports a Yomitan dictionary zip into an empty database. Throws
 * InvalidDictionaryError for archives that are not valid Yomitan dictionaries;
 * the caller discards the database in that case.
 */
export async function importDictionaryInto(
  db: SqlDatabase,
  zip: Uint8Array,
  options: ImportOptions = {},
): Promise<{ title: string; revision: string }> {
  const report = (fraction: number, stage: string) => options.onProgress?.({ fraction, stage });
  report(0, 'Reading archive');

  const names = listZipEntries(zip);
  if (!names.includes('index.json')) throw new InvalidDictionaryError('The archive has no index.json.');
  const index = parseIndex(readJson(zip, 'index.json'));

  const termBanks = bankFiles(names, 'term_bank');
  const tagBanks = bankFiles(names, 'tag_bank');
  const total = termBanks.length + tagBanks.length + 1;
  let done = 0;

  createDictionarySchema(db);
  db.exec('BEGIN');
  try {
    const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
    insertMeta.run(['title', index.title]);
    insertMeta.run(['revision', index.revision]);
    insertMeta.run(['format', String(index.format)]);
    insertMeta.run(['schemaVersion', String(DICTIONARY_SCHEMA_VERSION)]);
    insertMeta.finalize();

    const insertTag = db.prepare(
      'INSERT OR REPLACE INTO tags (name, category, sort_order, notes) VALUES (?, ?, ?, ?)',
    );
    for (const bank of tagBanks) {
      const rows = readJson(zip, bank);
      if (!Array.isArray(rows)) throw new InvalidDictionaryError(`${bank} is not a list.`);
      for (const row of rows) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        insertTag.run([row[0], String(row[1] ?? ''), Number(row[2] ?? 0), String(row[3] ?? '')]);
      }
      report(++done / total, 'Importing tags');
      await yieldToEventLoop();
    }
    insertTag.finalize();

    const insertTerm = db.prepare(
      `INSERT INTO terms (expression, reading, expression_h, reading_h, definition_tags, rules, score, glossary, sequence, term_tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const bank of termBanks) {
      const rows = readJson(zip, bank);
      if (!Array.isArray(rows)) throw new InvalidDictionaryError(`${bank} is not a list.`);
      for (const row of rows) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') {
          throw new InvalidDictionaryError(`${bank} contains a malformed term.`);
        }
        const expression = row[0];
        const reading = typeof row[1] === 'string' && row[1].length > 0 ? row[1] : expression;
        const glossaryItems = index.format === 1 ? row.slice(5) : Array.isArray(row[5]) ? row[5] : [];
        const definitions = glossaryItems.map(normaliseDefinition).filter((d): d is Definition => d !== null);
        insertTerm.run([
          expression,
          reading,
          toHiragana(expression),
          toHiragana(reading),
          typeof row[2] === 'string' ? row[2] : '',
          typeof row[3] === 'string' ? row[3] : '',
          Number(row[4]) || 0,
          JSON.stringify(definitions),
          index.format === 1 ? 0 : Number(row[6]) || 0,
          index.format === 1 ? '' : typeof row[7] === 'string' ? row[7] : '',
        ]);
      }
      report(++done / total, 'Importing terms');
      await yieldToEventLoop();
    }
    insertTerm.finalize();

    createDictionaryIndexes(db);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  report(1, 'Done');
  return { title: index.title, revision: index.revision };
}
