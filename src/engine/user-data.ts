import type { SqlDatabase } from './sql';
import type { HistoryItem } from './types';

/**
 * The user's own data in the main database. Everything is keyed by
 * Expression + Reading, never by Dictionary row IDs, so it survives deleting,
 * re-importing and updating Dictionaries.
 */
export function createUserDataSchema(db: SqlDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS history (
      expression TEXT NOT NULL,
      reading TEXT NOT NULL,
      opened_at INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      PRIMARY KEY (expression, reading)
    );
    CREATE INDEX IF NOT EXISTS history_seq ON history(seq);
    -- The app's record of each Note AnkiMobile confirmed adding (a Sent Note).
    CREATE TABLE IF NOT EXISTS sent_notes (
      id INTEGER PRIMARY KEY,
      expression TEXT NOT NULL,
      reading TEXT NOT NULL,
      sent_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sent_notes_key ON sent_notes(expression, reading);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
}

export class History {
  constructor(private readonly db: SqlDatabase) {}

  record(expression: string, reading: string, now = Date.now()): void {
    const seq = (this.db.get<{ s: number | null }>('SELECT MAX(seq) AS s FROM history')?.s ?? 0) + 1;
    this.db.run(
      `INSERT INTO history (expression, reading, opened_at, seq) VALUES (?, ?, ?, ?)
       ON CONFLICT (expression, reading) DO UPDATE SET opened_at = excluded.opened_at, seq = excluded.seq`,
      [expression, reading, now, seq],
    );
  }

  list(limit = 500): HistoryItem[] {
    return this.db
      .all<{ expression: string; reading: string; opened_at: number }>(
        'SELECT expression, reading, opened_at FROM history ORDER BY seq DESC LIMIT ?',
        [limit],
      )
      .map((r) => ({ expression: r.expression, reading: r.reading, openedAt: r.opened_at }));
  }

  clear(): void {
    this.db.run('DELETE FROM history');
  }
}

/** Sent Notes: an Expression + Reading with at least one is Mined. */
export class SentNotes {
  constructor(private readonly db: SqlDatabase) {}

  record(expression: string, reading: string, now = Date.now()): void {
    this.db.run('INSERT INTO sent_notes (expression, reading, sent_at) VALUES (?, ?, ?)', [expression, reading, now]);
  }

  isMined(expression: string, reading: string): boolean {
    const row = this.db.get('SELECT 1 AS x FROM sent_notes WHERE expression = ? AND reading = ? LIMIT 1', [
      expression,
      reading,
    ]);
    return row !== undefined;
  }
}

/** Small JSON settings stored in the main database. */
export class Settings {
  constructor(private readonly db: SqlDatabase) {}

  get<T>(key: string): T | null {
    const row = this.db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
    return row ? (JSON.parse(row.value) as T) : null;
  }

  set(key: string, value: unknown): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)],
    );
  }
}
