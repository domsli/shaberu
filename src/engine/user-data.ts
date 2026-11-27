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
