import type { SqlDatabase } from './sql';
import type { Definition, EntryDefinitions, Tag } from './types';

/**
 * The schema of one Dictionary's database file. The CI-built Bundled
 * Dictionary file uses exactly this schema (ADR-0003, ADR-0005).
 */
export const DICTIONARY_SCHEMA_VERSION = 1;

export function createDictionarySchema(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE terms (
      id INTEGER PRIMARY KEY,
      expression TEXT NOT NULL,
      reading TEXT NOT NULL,
      expression_h TEXT NOT NULL,
      reading_h TEXT NOT NULL,
      definition_tags TEXT NOT NULL,
      rules TEXT NOT NULL,
      score INTEGER NOT NULL,
      glossary TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      term_tags TEXT NOT NULL
    );
    CREATE TABLE tags (name TEXT PRIMARY KEY, category TEXT NOT NULL, sort_order INTEGER NOT NULL, notes TEXT NOT NULL);
  `);
}

/** Indexes are built after the bulk insert, which is much faster. */
export function createDictionaryIndexes(db: SqlDatabase): void {
  db.exec(`
    CREATE INDEX terms_expression_h ON terms(expression_h);
    CREATE INDEX terms_reading_h ON terms(reading_h);
    CREATE INDEX terms_key ON terms(expression, reading);
  `);
}

export interface DictionaryMeta {
  title: string;
  revision: string;
  schemaVersion: number;
}

export function readDictionaryMeta(db: SqlDatabase): DictionaryMeta {
  const rows = db.all<{ key: string; value: string }>('SELECT key, value FROM meta');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    title: map.get('title') ?? '',
    revision: map.get('revision') ?? '',
    schemaVersion: Number(map.get('schemaVersion') ?? 0),
  };
}

interface TermRecord {
  id: number;
  expression: string;
  reading: string;
  definition_tags: string;
  rules: string;
  score: number;
  glossary: string;
  term_tags: string;
}

/** Read access to one Dictionary's database file. */
export class DictionaryReader {
  private tagCache: Map<string, Tag> | null = null;

  constructor(readonly db: SqlDatabase) {}

  /** Expression/Reading keys of Entries whose Expression or Reading (hiragana form) equals one of `texts`. */
  findExact(texts: string[]): { expression: string; reading: string; score: number }[] {
    if (texts.length === 0) return [];
    const marks = texts.map(() => '?').join(',');
    return this.db.all(
      `SELECT expression, reading, score FROM terms WHERE expression_h IN (${marks}) OR reading_h IN (${marks})`,
      [...texts, ...texts],
    );
  }

  /** All Entries with this Expression + Reading, in import order. */
  getEntries(expression: string, reading: string): EntryDefinitions[] {
    const rows = this.db.all<TermRecord>(
      'SELECT * FROM terms WHERE expression = ? AND reading = ? ORDER BY score DESC, id',
      [expression, reading],
    );
    return rows.map((r) => ({
      definitions: JSON.parse(r.glossary) as Definition[],
      definitionTags: this.resolveTags(r.definition_tags),
      termTags: this.resolveTags(r.term_tags),
      rules: splitSpaces(r.rules),
    }));
  }

  private resolveTags(names: string): Tag[] {
    if (!this.tagCache) {
      const rows = this.db.all<{ name: string; category: string; sort_order: number; notes: string }>(
        'SELECT * FROM tags',
      );
      this.tagCache = new Map(
        rows.map((r) => [r.name, { name: r.name, category: r.category, order: r.sort_order, notes: r.notes }]),
      );
    }
    return splitSpaces(names).map(
      (name) => this.tagCache!.get(name) ?? { name, category: '', notes: '', order: 0 },
    );
  }
}

export function splitSpaces(text: string): string[] {
  return text.split(/\s+/).filter((s) => s.length > 0);
}
