/**
 * The minimal SQL driver the engine depends on. The app implements it with
 * expo-sqlite; Node (tests and CI) implements it with better-sqlite3.
 *
 * Every Dictionary lives in its own database file, so a driver opens databases
 * by name and can delete them. See docs/adr/0005.
 */
export type SqlValue = string | number | null | Uint8Array;
export type SqlParams = SqlValue[];
export type SqlRow = Record<string, SqlValue>;

export interface SqlStatement {
  run(params?: SqlParams): void;
  all<T = SqlRow>(params?: SqlParams): T[];
  finalize(): void;
}

export interface SqlDatabase {
  exec(sql: string): void;
  run(sql: string, params?: SqlParams): void;
  all<T = SqlRow>(sql: string, params?: SqlParams): T[];
  get<T = SqlRow>(sql: string, params?: SqlParams): T | undefined;
  prepare(sql: string): SqlStatement;
  close(): void;
}

export interface SqlDriver {
  /** Opens (creating if needed) the database with this file name. */
  open(name: string): SqlDatabase;
  /** Deletes the database with this file name, if it exists. The database must be closed. */
  delete(name: string): void;
  /** Whether a database file with this name exists. */
  exists(name: string): boolean;
}
