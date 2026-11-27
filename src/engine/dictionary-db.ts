import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { SqlDatabase } from './sql';
import type { Definition, EntryDefinitions, PitchPosition, Tag } from './types';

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
      sequence INTEGER NOT NULL,
      term_tags TEXT NOT NULL
    );
    -- JSON of each term's Definitions, deflate-compressed. Kept apart from
    -- terms (it is most of the file) so scanning terms stays fast.
    CREATE TABLE definitions (term_id INTEGER PRIMARY KEY, glossary BLOB NOT NULL);
    CREATE TABLE tags (name TEXT PRIMARY KEY, category TEXT NOT NULL, sort_order INTEGER NOT NULL, notes TEXT NOT NULL);
    CREATE TABLE frequencies (expression TEXT NOT NULL, reading TEXT, value REAL NOT NULL, display TEXT NOT NULL);
    -- Reverse Search: the plain text of each term's definitions (rowid = terms.id),
    -- and each individual meaning, normalised, for whole-meaning ranking.
    CREATE VIRTUAL TABLE glossary_fts USING fts5(text, content='', tokenize='unicode61');
    -- position: the meaning's index within its term's definitions (0 = first).
    CREATE TABLE meanings (
      text TEXT NOT NULL, term_id INTEGER NOT NULL, position INTEGER NOT NULL,
      PRIMARY KEY (text, term_id)
    ) WITHOUT ROWID;
    CREATE TABLE pitches (expression TEXT NOT NULL, reading TEXT NOT NULL, positions TEXT NOT NULL);
    -- Images referenced by definitions, kept on the phone for the renderer.
    CREATE TABLE media (path TEXT PRIMARY KEY, data BLOB NOT NULL);
  `);
}

/** Indexes are built after the bulk insert, which is much faster. */
export function createDictionaryIndexes(db: SqlDatabase): void {
  db.exec(`
    CREATE INDEX terms_expression_h ON terms(expression_h);
    CREATE INDEX terms_reading_h ON terms(reading_h);
    CREATE INDEX terms_key ON terms(expression, reading);
    CREATE INDEX frequencies_expression ON frequencies(expression);
    CREATE INDEX pitches_expression ON pitches(expression);
  `);
}

export interface DictionaryMeta {
  title: string;
  revision: string;
  schemaVersion: number;
  /** Whether lower frequency values mean more frequent (Yomitan's default). */
  rankBasedFrequency: boolean;
}

export function readDictionaryMeta(db: SqlDatabase): DictionaryMeta {
  const rows = db.all<{ key: string; value: string }>('SELECT key, value FROM meta');
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    title: map.get('title') ?? '',
    revision: map.get('revision') ?? '',
    schemaVersion: Number(map.get('schemaVersion') ?? 0),
    rankBasedFrequency: map.get('frequencyMode') !== 'occurrence-based',
  };
}

interface TermRecord {
  id: number;
  expression: string;
  reading: string;
  definition_tags: string;
  rules: string;
  score: number;
  glossary: Uint8Array;
  term_tags: string;
}

export interface TermMatch {
  expression: string;
  reading: string;
  score: number;
  /** For whole-meaning matches: the meaning's position in the Entry (0 = first). */
  position?: number;
}

export interface FrequencyRecord {
  expression: string;
  reading: string | null;
  value: number;
  display: string;
}

/** Beyond every other code point, so `q <= x < q + END` selects strings starting with q. */
const PREFIX_END = '\u{10FFFF}';
/** Upper bound on starts-with and middle-of-word candidates taken from one Dictionary. */
export const CANDIDATE_LIMIT = 500;
const BATCH = 400;

/** Read access to one Dictionary's database file. */
export class DictionaryReader {
  private tagCache: Map<string, Tag> | null = null;
  private metaCache: DictionaryMeta | null = null;

  constructor(readonly db: SqlDatabase) {}

  get meta(): DictionaryMeta {
    return (this.metaCache ??= readDictionaryMeta(this.db));
  }

  /** Entries whose Expression or Reading (hiragana form) equals one of `texts`. */
  findExact(texts: string[]): (TermMatch & { rules: string })[] {
    const out: (TermMatch & { rules: string })[] = [];
    for (const batch of chunks(texts, BATCH)) {
      const marks = batch.map(() => '?').join(',');
      out.push(
        ...this.db.all<TermMatch & { rules: string }>(
          `SELECT expression, reading, score, rules FROM terms WHERE expression_h IN (${marks}) OR reading_h IN (${marks})`,
          [...batch, ...batch],
        ),
      );
    }
    return out;
  }

  /** Entries whose Expression or Reading (hiragana form) starts with `text`, most popular first. */
  findStartingWith(text: string): TermMatch[] {
    const end = text + PREFIX_END;
    return this.db.all<TermMatch>(
      `SELECT expression, reading, score FROM terms
       WHERE (expression_h >= ? AND expression_h < ?) OR (reading_h >= ? AND reading_h < ?)
       ORDER BY score DESC LIMIT ${CANDIDATE_LIMIT}`,
      [text, end, text, end],
    );
  }

  /** Entries whose Expression or Reading (hiragana form) contains `text` after its first character. */
  findContaining(text: string): TermMatch[] {
    return this.db.all<TermMatch>(
      `SELECT expression, reading, score FROM terms
       WHERE instr(expression_h, ?) > 1 OR instr(reading_h, ?) > 1
       ORDER BY score DESC LIMIT ${CANDIDATE_LIMIT}`,
      [text, text],
    );
  }

  /** Entries with a meaning equal to this normalised meaning. */
  findByMeaning(meaning: string): TermMatch[] {
    return this.db.all<TermMatch>(
      `SELECT t.expression, t.reading, t.score, m.position FROM meanings m JOIN terms t ON t.id = m.term_id
       WHERE m.text = ? LIMIT ${CANDIDATE_LIMIT}`,
      [meaning],
    );
  }

  /** Entries whose definition text matches an FTS5 expression, best matches first. */
  findByDefinitionText(match: string): TermMatch[] {
    return this.db.all<TermMatch>(
      `SELECT t.expression, t.reading, t.score FROM
         (SELECT rowid AS id FROM glossary_fts WHERE glossary_fts MATCH ? ORDER BY rank LIMIT ${CANDIDATE_LIMIT}) f
       JOIN terms t ON t.id = f.id`,
      [match],
    );
  }

  /** Frequency records for any of these Expressions. */
  findFrequencies(expressions: string[]): FrequencyRecord[] {
    const out: FrequencyRecord[] = [];
    for (const batch of chunks(expressions, BATCH)) {
      const marks = batch.map(() => '?').join(',');
      out.push(
        ...this.db.all<FrequencyRecord>(
          `SELECT expression, reading, value, display FROM frequencies WHERE expression IN (${marks})`,
          batch,
        ),
      );
    }
    return out;
  }

  /** Pitch accent records for this Expression + Reading. */
  getPitches(expression: string, reading: string): { reading: string; positions: PitchPosition[] }[] {
    return this.db
      .all<{ reading: string; positions: string }>(
        'SELECT reading, positions FROM pitches WHERE expression = ? AND reading = ?',
        [expression, reading],
      )
      .map((r) => ({ reading: r.reading, positions: JSON.parse(r.positions) as PitchPosition[] }));
  }

  /** The bytes of a Dictionary image, or null. */
  getMedia(path: string): Uint8Array | null {
    return this.db.get<{ data: Uint8Array }>('SELECT data FROM media WHERE path = ?', [path])?.data ?? null;
  }

  /** All Entries with this Expression + Reading. */
  getEntries(expression: string, reading: string): EntryDefinitions[] {
    const rows = this.db.all<TermRecord>(
      `SELECT t.*, d.glossary FROM terms t JOIN definitions d ON d.term_id = t.id
       WHERE t.expression = ? AND t.reading = ? ORDER BY t.score DESC, t.id`,
      [expression, reading],
    );
    return rows.map((r) => ({
      definitions: decodeDefinitions(r.glossary),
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

export function encodeDefinitions(definitions: Definition[]): Uint8Array {
  return deflateSync(strToU8(JSON.stringify(definitions)));
}

export function decodeDefinitions(blob: Uint8Array): Definition[] {
  return JSON.parse(strFromU8(inflateSync(blob))) as Definition[];
}

export function splitSpaces(text: string): string[] {
  return text.split(/\s+/).filter((s) => s.length > 0);
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
