import { DICTIONARY_SCHEMA_VERSION, DictionaryReader, readDictionaryMeta } from './dictionary-db';
import { importDictionaryInto, InvalidDictionaryError } from './importer';
import { containsJapanese } from './kana';
import {
  attachFrequencies,
  collectEnglishCandidates,
  collectJapaneseCandidates,
  compareCandidates,
  type Candidate,
  type InstalledDictionary,
} from './search';
import type { SqlDatabase, SqlDriver } from './sql';
import { createUserDataSchema, History, SentNotes, Settings } from './user-data';
import type { AnkiConfig } from './anki';
import type { AnkiInfo } from './anki-info';
import type { DictionaryInfo, HistoryItem, ImportOptions, ResultGroup, SearchResult } from './types';

export * from './types';
export { InvalidDictionaryError } from './importer';
export { DICTIONARY_SCHEMA_VERSION } from './dictionary-db';
export { youglishUrl } from './youglish';
export { ANKI_PLACEHOLDERS, buildAddNoteUrl, fillTemplate, parseAnkiCallback, type AnkiConfig } from './anki';
export { definitionsToHtml, structuredContentToHtml } from './html';
export {
  ankiFetchLabel,
  ankiSettingsView,
  chooseAnkiNoteType,
  chooseAnkiProfile,
  insertAnkiPlaceholder,
  syncAnkiFields,
  type AnkiChoice,
  type AnkiSettingsView,
} from './anki-form';
export { parseAnkiInfo, type AnkiInfo, type AnkiNoteTypeInfo, type AnkiProfileInfo } from './anki-info';
export { structuredContentText, definitionText } from './definition-text';
export type { SqlDatabase, SqlDriver, SqlParams, SqlRow, SqlStatement, SqlValue } from './sql';

const MAIN_DATABASE = 'shaberu.db';
/** The most grouped results a search returns. */
export const RESULT_LIMIT = 100;

export interface EngineOptions {
  driver: SqlDriver;
}

export interface Engine {
  /** Imports a Yomitan dictionary zip as a new Dictionary with the lowest priority. */
  importDictionary(zip: Uint8Array, options?: ImportOptions): Promise<DictionaryInfo>;
  /**
   * Registers a prebuilt Dictionary database file that is already in the
   * driver's directory (the downloaded Bundled Dictionary). It replaces any
   * previous Bundled Dictionary, taking its place in the priority order. Throws
   * InvalidDictionaryError, and deletes the file, if it is not a Dictionary
   * database this engine can read.
   */
  installDictionaryFile(fileName: string, options: { bundledVersion: string }): DictionaryInfo;
  /** The installed Bundled Dictionary, or null. */
  getBundledDictionary(): DictionaryInfo | null;
  /** Installed Dictionaries in priority order. */
  listDictionaries(): DictionaryInfo[];
  /** Deletes a Dictionary and all its Entries. */
  deleteDictionary(id: string): void;
  /** Sets the priority order: `ids` from highest to lowest priority. Unlisted Dictionaries go last. */
  setDictionaryOrder(ids: string[]): void;
  search(query: string): SearchResult;
  /** Everything every Dictionary has for this Expression + Reading, or null. */
  getEntry(expression: string, reading: string): ResultGroup | null;
  /** The bytes of an image from a Dictionary, or null. */
  getMedia(dictionaryId: string, path: string): Uint8Array | null;
  /** Records that the user opened this Entry, moving it to the top of History. */
  recordHistory(expression: string, reading: string): void;
  /** History, newest first. */
  listHistory(): HistoryItem[];
  clearHistory(): void;
  /** Records a Sent Note after AnkiMobile confirmed the add, making the pair Mined. */
  recordSentNote(expression: string, reading: string): void;
  isMined(expression: string, reading: string): boolean;
  getAnkiConfig(): AnkiConfig | null;
  saveAnkiConfig(config: AnkiConfig): void;
  /** The last successfully parsed AnkiMobile info and when it was fetched (ms since epoch), or null. */
  getAnkiInfo(): { info: AnkiInfo; fetchedAt: number } | null;
  /** Remembers AnkiMobile info, replacing any earlier. Only successful parses should be saved. */
  saveAnkiInfo(info: AnkiInfo, fetchedAt?: number): void;
  close(): void;
}

function createMainSchema(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS dictionaries (
      id TEXT PRIMARY KEY,
      file TEXT NOT NULL,
      title TEXT NOT NULL,
      revision TEXT NOT NULL,
      priority INTEGER NOT NULL,
      bundled_version TEXT
    );
  `);
}

interface DictionaryRow {
  id: string;
  file: string;
  title: string;
  revision: string;
  priority: number;
  bundled_version: string | null;
}

/**
 * Builds a Dictionary database file from a Yomitan zip with the same importer
 * `importDictionary` uses. CI uses this to build the Bundled Dictionary.
 * On failure the file is deleted and the error rethrown.
 */
export async function buildDictionaryFile(
  driver: SqlDriver,
  fileName: string,
  zip: Uint8Array,
  options?: ImportOptions,
): Promise<{ title: string; revision: string }> {
  driver.delete(fileName);
  const db = driver.open(fileName);
  let result: { title: string; revision: string };
  try {
    result = await importDictionaryInto(db, zip, options);
  } catch (e) {
    db.close();
    driver.delete(fileName);
    throw e;
  }
  db.close();
  return result;
}

function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function createEngine({ driver }: EngineOptions): Engine {
  const main = driver.open(MAIN_DATABASE);
  createMainSchema(main);
  createUserDataSchema(main);
  const history = new History(main);
  const sentNotes = new SentNotes(main);
  const settings = new Settings(main);
  const readers = new Map<string, DictionaryReader>();

  function rows(): DictionaryRow[] {
    return main.all<DictionaryRow>('SELECT * FROM dictionaries ORDER BY priority, id');
  }

  function toInfo(r: DictionaryRow, index: number): DictionaryInfo {
    return { id: r.id, title: r.title, revision: r.revision, priority: index, bundledVersion: r.bundled_version };
  }

  function reader(r: DictionaryRow): DictionaryReader {
    let rd = readers.get(r.id);
    if (!rd) {
      rd = new DictionaryReader(driver.open(r.file));
      readers.set(r.id, rd);
    }
    return rd;
  }

  function nextPriority(): number {
    return (main.get<{ p: number | null }>('SELECT MAX(priority) AS p FROM dictionaries')?.p ?? -1) + 1;
  }

  function info(id: string): DictionaryInfo {
    return rows().map(toInfo).find((d) => d.id === id)!;
  }

  function installed(): InstalledDictionary[] {
    return rows().map((r) => ({ id: r.id, title: r.title, reader: reader(r) }));
  }

  function buildGroups(candidates: Candidate[]): ResultGroup[] {
    const dicts = rows();
    return candidates.map(({ expression, reading, frequencies }) => ({
      expression,
      reading,
      frequencies,
      mined: sentNotes.isMined(expression, reading),
      pitches: dicts.flatMap((d) =>
        reader(d)
          .getPitches(expression, reading)
          .map((p) => ({ dictionaryTitle: d.title, ...p })),
      ),
      dictionaries: dicts
        .map((d) => ({ dictionaryId: d.id, dictionaryTitle: d.title, entries: reader(d).getEntries(expression, reading) }))
        .filter((d) => d.entries.length > 0),
    }));
  }

  return {
    async importDictionary(zip, options) {
      const id = newId();
      const file = `dictionary-${id}.db`;
      const { title, revision } = await buildDictionaryFile(driver, file, zip, options);
      main.run('INSERT INTO dictionaries (id, file, title, revision, priority) VALUES (?, ?, ?, ?, ?)', [
        id,
        file,
        title,
        revision,
        nextPriority(),
      ]);
      return info(id);
    },

    installDictionaryFile(fileName, { bundledVersion }) {
      const db = driver.open(fileName);
      let meta;
      try {
        meta = readDictionaryMeta(db);
      } catch {
        meta = null;
      }
      if (!meta || meta.schemaVersion !== DICTIONARY_SCHEMA_VERSION || !meta.title) {
        db.close();
        driver.delete(fileName);
        throw new InvalidDictionaryError('The downloaded file is not a Dictionary this version of the app can read.');
      }
      // A new Bundled Dictionary build replaces the old one in its place in the
      // priority order. The old one stays in use until this point.
      const previous = rows().find((r) => r.bundled_version !== null && r.file !== fileName);
      const id = newId();
      main.exec('BEGIN');
      try {
        if (previous) main.run('DELETE FROM dictionaries WHERE id = ?', [previous.id]);
        main.run(
          'INSERT INTO dictionaries (id, file, title, revision, priority, bundled_version) VALUES (?, ?, ?, ?, ?, ?)',
          [id, fileName, meta.title, meta.revision, previous ? previous.priority : nextPriority(), bundledVersion],
        );
        main.exec('COMMIT');
      } catch (e) {
        main.exec('ROLLBACK');
        db.close();
        throw e;
      }
      readers.set(id, new DictionaryReader(db));
      if (previous) {
        readers.get(previous.id)?.db.close();
        readers.delete(previous.id);
        driver.delete(previous.file);
      }
      return info(id);
    },

    getBundledDictionary() {
      return rows().map(toInfo).find((d) => d.bundledVersion !== null) ?? null;
    },

    listDictionaries() {
      return rows().map(toInfo);
    },

    deleteDictionary(id) {
      const row = rows().find((r) => r.id === id);
      if (!row) return;
      main.run('DELETE FROM dictionaries WHERE id = ?', [id]);
      readers.get(id)?.db.close();
      readers.delete(id);
      driver.delete(row.file);
    },

    setDictionaryOrder(ids) {
      const current = rows().map((r) => r.id);
      const order = [...ids.filter((id) => current.includes(id)), ...current.filter((id) => !ids.includes(id))];
      main.exec('BEGIN');
      try {
        order.forEach((id, priority) => main.run('UPDATE dictionaries SET priority = ? WHERE id = ?', [priority, id]));
        main.exec('COMMIT');
      } catch (e) {
        main.exec('ROLLBACK');
        throw e;
      }
    },

    search(query) {
      const q = query.trim();
      // Any kana or kanji makes a Japanese search; Latin text is always English.
      const kind = containsJapanese(q) ? 'japanese' : 'english';
      if (q.length === 0) return { kind, groups: [] };
      const dictionaries = installed();
      const candidates = (
        kind === 'japanese'
          ? collectJapaneseCandidates(q, dictionaries, RESULT_LIMIT)
          : collectEnglishCandidates(q, dictionaries)
      ).values();
      attachFrequencies(candidates, dictionaries);
      candidates.sort(compareCandidates);
      return { kind, groups: buildGroups(candidates.slice(0, RESULT_LIMIT)) };
    },

    getEntry(expression, reading) {
      const dictionaries = installed();
      const candidate: Candidate = {
        expression,
        reading,
        tier: 0,
        score: 0,
        position: 0,
        frequencyRank: null,
        frequencies: [],
      };
      attachFrequencies([candidate], dictionaries);
      const [group] = buildGroups([candidate]);
      return group.dictionaries.length > 0 ? group : null;
    },

    getMedia(dictionaryId, path) {
      const row = rows().find((r) => r.id === dictionaryId);
      return row ? reader(row).getMedia(path) : null;
    },

    recordHistory: (expression, reading) => history.record(expression, reading),
    listHistory: () => history.list(),
    clearHistory: () => history.clear(),
    recordSentNote: (expression, reading) => sentNotes.record(expression, reading),
    isMined: (expression, reading) => sentNotes.isMined(expression, reading),
    getAnkiConfig: () => settings.get<AnkiConfig>('anki'),
    saveAnkiConfig: (config) => settings.set('anki', config),
    getAnkiInfo: () => settings.get<{ info: AnkiInfo; fetchedAt: number }>('anki-info'),
    saveAnkiInfo: (info, fetchedAt = Date.now()) => settings.set('anki-info', { info, fetchedAt }),

    close() {
      for (const r of readers.values()) r.db.close();
      readers.clear();
      main.close();
    },
  };
}
