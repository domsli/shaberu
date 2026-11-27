import { strFromU8, unzipSync } from 'fflate';
import {
  createDictionaryIndexes,
  encodeDefinitions,
  createDictionarySchema,
  DICTIONARY_SCHEMA_VERSION,
} from './dictionary-db';
import { definitionText, meaningsOf } from './definition-text';
import { toHiragana } from './kana';
import type { SqlDatabase } from './sql';
import type { Definition, ImportOptions, PitchPosition } from './types';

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
  frequencyMode: string | null;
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
  } catch {
    throw new InvalidDictionaryError('The file is not a valid zip archive.');
  }
  return names;
}

function readZipEntry(zip: Uint8Array, name: string): Uint8Array {
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(zip, { filter: (file) => file.name === name });
  } catch {
    throw new InvalidDictionaryError(`${name} could not be decompressed.`);
  }
  const data = out[name];
  if (!data) throw new InvalidDictionaryError(`Missing ${name} in the archive.`);
  return data;
}

function readJson(zip: Uint8Array, name: string): unknown {
  const bytes = readZipEntry(zip, name);
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new InvalidDictionaryError(`${name} is not valid JSON.`);
  }
}

function readBank(zip: Uint8Array, name: string): unknown[] {
  const rows = readJson(zip, name);
  if (!Array.isArray(rows)) throw new InvalidDictionaryError(`${name} is not a list.`);
  return rows;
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
  const frequencyMode = typeof v.frequencyMode === 'string' ? v.frequencyMode : null;
  return { title: v.title, revision: String(v.revision ?? ''), format, frequencyMode };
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

function parseFrequencyValue(v: unknown): { value: number; display: string } | null {
  if (typeof v === 'number' && Number.isFinite(v)) return { value: v, display: String(v) };
  if (typeof v === 'string') {
    const value = parseFloat(v);
    return Number.isFinite(value) ? { value, display: v } : null;
  }
  if (v && typeof v === 'object') {
    const o = v as { value?: unknown; displayValue?: unknown };
    if (typeof o.value === 'number' && Number.isFinite(o.value)) {
      return { value: o.value, display: typeof o.displayValue === 'string' ? o.displayValue : String(o.value) };
    }
  }
  return null;
}

/** Parses the data of a Yomitan `freq` term meta row. */
function parseFrequency(data: unknown): { reading: string | null; value: number; display: string } | null {
  if (data && typeof data === 'object' && 'frequency' in data) {
    const o = data as { reading?: unknown; frequency: unknown };
    const f = parseFrequencyValue(o.frequency);
    return f && { reading: typeof o.reading === 'string' ? o.reading : null, ...f };
  }
  const f = parseFrequencyValue(data);
  return f && { reading: null, ...f };
}

/** Parses the data of a Yomitan `pitch` term meta row. */
function parsePitch(data: unknown): { reading: string; positions: PitchPosition[] } | null {
  if (!data || typeof data !== 'object') return null;
  const o = data as { reading?: unknown; pitches?: unknown };
  if (typeof o.reading !== 'string' || !Array.isArray(o.pitches)) return null;
  const positions: PitchPosition[] = [];
  for (const p of o.pitches) {
    if (!p || typeof p !== 'object') continue;
    const { position, tags } = p as { position?: unknown; tags?: unknown };
    if (typeof position !== 'number' && typeof position !== 'string') continue;
    positions.push({ position, tags: Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [] });
  }
  return positions.length > 0 ? { reading: o.reading, positions } : null;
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

  // Kanji banks and kanji meta banks are deliberately ignored.
  const termBanks = bankFiles(names, 'term_bank');
  const tagBanks = bankFiles(names, 'tag_bank');
  const metaBanks = bankFiles(names, 'term_meta_bank');
  const mediaFiles = names.filter((n) => !n.endsWith('/') && !n.toLowerCase().endsWith('.json'));
  const total = termBanks.length + tagBanks.length + metaBanks.length + (mediaFiles.length > 0 ? 1 : 0) + 1;
  let done = 0;
  const step = async (stage: string) => {
    report(++done / total, stage);
    await yieldToEventLoop();
  };

  createDictionarySchema(db);
  db.exec('BEGIN');
  try {
    const insertMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
    insertMeta.run(['title', index.title]);
    insertMeta.run(['revision', index.revision]);
    insertMeta.run(['format', String(index.format)]);
    insertMeta.run(['schemaVersion', String(DICTIONARY_SCHEMA_VERSION)]);
    if (index.frequencyMode) insertMeta.run(['frequencyMode', index.frequencyMode]);
    insertMeta.finalize();

    const insertTag = db.prepare(
      'INSERT OR REPLACE INTO tags (name, category, sort_order, notes) VALUES (?, ?, ?, ?)',
    );
    for (const bank of tagBanks) {
      for (const row of readBank(zip, bank)) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        insertTag.run([row[0], String(row[1] ?? ''), Number(row[2] ?? 0), String(row[3] ?? '')]);
      }
      await step('Importing tags');
    }
    insertTag.finalize();

    const insertTerm = db.prepare(
      `INSERT INTO terms (id, expression, reading, expression_h, reading_h, definition_tags, rules, score, sequence, term_tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertDefinitions = db.prepare('INSERT INTO definitions (term_id, glossary) VALUES (?, ?)');
    const insertText = db.prepare('INSERT INTO glossary_fts (rowid, text) VALUES (?, ?)');
    const insertMeaning = db.prepare('INSERT OR IGNORE INTO meanings (term_id, text, position) VALUES (?, ?, ?)');
    let termId = 0;
    for (const bank of termBanks) {
      for (const row of readBank(zip, bank)) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') {
          throw new InvalidDictionaryError(`${bank} contains a malformed term.`);
        }
        const expression = row[0];
        const reading = typeof row[1] === 'string' && row[1].length > 0 ? row[1] : expression;
        const glossaryItems = index.format === 1 ? row.slice(5) : Array.isArray(row[5]) ? row[5] : [];
        const definitions = glossaryItems.map(normaliseDefinition).filter((d): d is Definition => d !== null);
        termId++;
        insertTerm.run([
          termId,
          expression,
          reading,
          toHiragana(expression),
          toHiragana(reading),
          typeof row[2] === 'string' ? row[2] : '',
          typeof row[3] === 'string' ? row[3] : '',
          Number(row[4]) || 0,
          index.format === 1 ? 0 : Number(row[6]) || 0,
          index.format === 1 ? '' : typeof row[7] === 'string' ? row[7] : '',
        ]);
        insertDefinitions.run([termId, encodeDefinitions(definitions)]);
        const text = definitions.map(definitionText).join('\n');
        if (text.length > 0) insertText.run([termId, text]);
        meaningsOf(text).forEach((m, position) => insertMeaning.run([termId, m, position]));
      }
      await step('Importing terms');
    }
    insertTerm.finalize();
    insertDefinitions.finalize();
    insertText.finalize();
    insertMeaning.finalize();

    const insertFrequency = db.prepare(
      'INSERT INTO frequencies (expression, reading, value, display) VALUES (?, ?, ?, ?)',
    );
    const insertPitch = db.prepare('INSERT INTO pitches (expression, reading, positions) VALUES (?, ?, ?)');
    for (const bank of metaBanks) {
      for (const row of readBank(zip, bank)) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        if (row[1] === 'freq') {
          const f = parseFrequency(row[2]);
          if (f) insertFrequency.run([row[0], f.reading, f.value, f.display]);
        } else if (row[1] === 'pitch') {
          const p = parsePitch(row[2]);
          if (p) insertPitch.run([row[0], p.reading, JSON.stringify(p.positions)]);
        }
      }
      await step('Importing frequency data');
    }
    insertFrequency.finalize();
    insertPitch.finalize();

    const insertMedia = db.prepare('INSERT OR REPLACE INTO media (path, data) VALUES (?, ?)');
    for (const name of mediaFiles) {
      insertMedia.run([name, readZipEntry(zip, name)]);
    }
    insertMedia.finalize();
    if (mediaFiles.length > 0) await step('Importing images');

    createDictionaryIndexes(db);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  report(1, 'Done');
  return { title: index.title, revision: index.revision };
}
