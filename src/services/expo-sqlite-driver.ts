import { deleteDatabaseSync, defaultDatabaseDirectory, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { File } from 'expo-file-system';
import type { SqlDatabase, SqlDriver, SqlParams, SqlStatement } from '../engine';

function wrap(db: SQLiteDatabase): SqlDatabase {
  return {
    exec: (sql) => db.execSync(sql),
    run: (sql, params = []) => void db.runSync(sql, params),
    all: <T>(sql: string, params: SqlParams = []) => db.getAllSync<T>(sql, params),
    get: <T>(sql: string, params: SqlParams = []) => db.getFirstSync<T>(sql, params) ?? undefined,
    prepare(sql): SqlStatement {
      const stmt = db.prepareSync(sql);
      return {
        run: (params = []) => void stmt.executeSync(params),
        all: <T>(params: SqlParams = []) => stmt.executeSync<T>(params).getAllSync(),
        finalize: () => stmt.finalizeSync(),
      };
    },
    close: () => db.closeSync(),
  };
}

/** The app's SQL driver: database files live in expo-sqlite's default directory. */
export const expoSqliteDriver: SqlDriver = {
  open: (name) => wrap(openDatabaseSync(name)),
  delete: (name) => {
    if (new File(databaseUri(name)).exists) deleteDatabaseSync(name);
  },
  exists: (name) => new File(databaseUri(name)).exists,
};

/** The file URI of a database with this name. */
export function databaseUri(name: string): string {
  const dir = String(defaultDatabaseDirectory);
  const base = dir.startsWith('file://') ? dir : `file://${dir}`;
  return `${base.replace(/\/$/, '')}/${name}`;
}
