import Database from 'better-sqlite3';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { SqlDatabase, SqlDriver, SqlParams, SqlStatement } from '../sql';

function toNodeParams(params: SqlParams = []): unknown[] {
  return params.map((p) => (p instanceof Uint8Array && !Buffer.isBuffer(p) ? Buffer.from(p) : p));
}

function fromNodeRow<T>(row: unknown): T {
  if (row && typeof row === 'object') {
    for (const [k, v] of Object.entries(row)) {
      if (Buffer.isBuffer(v)) (row as Record<string, unknown>)[k] = new Uint8Array(v);
    }
  }
  return row as T;
}

function wrap(db: Database.Database): SqlDatabase {
  return {
    exec: (sql) => void db.exec(sql),
    run: (sql, params) => void db.prepare(sql).run(...toNodeParams(params)),
    all: <T>(sql: string, params?: SqlParams) =>
      db.prepare(sql).all(...toNodeParams(params)).map((r) => fromNodeRow<T>(r)),
    get: <T>(sql: string, params?: SqlParams) => {
      const row = db.prepare(sql).get(...toNodeParams(params));
      return row === undefined ? undefined : fromNodeRow<T>(row);
    },
    prepare(sql): SqlStatement {
      const stmt = db.prepare(sql);
      return {
        run: (params) => void stmt.run(...toNodeParams(params)),
        all: <T>(params?: SqlParams) => stmt.all(...toNodeParams(params)).map((r) => fromNodeRow<T>(r)),
        finalize: () => {},
      };
    },
    close: () => void db.close(),
  };
}

/** A driver that stores database files in `directory`. */
export function createBetterSqlite3Driver(directory: string): SqlDriver {
  fs.mkdirSync(directory, { recursive: true });
  return {
    open: (name) => wrap(new Database(path.join(directory, name))),
    delete: (name) => {
      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        fs.rmSync(path.join(directory, name + suffix), { force: true });
      }
    },
    exists: (name) => fs.existsSync(path.join(directory, name)),
  };
}
