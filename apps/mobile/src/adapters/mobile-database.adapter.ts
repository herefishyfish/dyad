import {
  IDatabase,
  IDatabaseRunResult,
  IDatabaseStatement,
  InMemoryDatabase,
} from '@dyad/core';
import {
  AndroidDyadCoreJni,
  getAndroidRustJni,
  readLastJniError,
} from './mobile-rust-jni';

function serializeParams(params: unknown[]): string | null {
  if (!params || params.length === 0) {
    return null;
  }
  // Support better-sqlite3 style named-object binding when a single plain object is passed
  if (
    params.length === 1 &&
    params[0] !== null &&
    typeof params[0] === 'object' &&
    !Array.isArray(params[0]) &&
    !(params[0] instanceof Uint8Array)
  ) {
    return JSON.stringify(params[0]);
  }
  return JSON.stringify(params);
}

/**
 * Mobile SQLite database adapter:
 * - Android (primary): Shared Rust `rusqlite` (bundled SQLite amalgamation) via JNI
 *   with WAL mode, foreign keys, 14 Dyad migrations, and SAVEPOINT nested transactions.
 * - Fallback: Android `SQLiteDatabase` or `InMemoryDatabase` for non-native unit tests.
 */
export class MobileDatabaseAdapter implements IDatabase {
  private readonly jniOverride?: AndroidDyadCoreJni;
  private rustHandle = 0;
  private androidDb: any = null;
  private fallback: InMemoryDatabase | null = null;
  private txDepth = 0;

  constructor(jni?: AndroidDyadCoreJni) {
    this.jniOverride = jni;
  }

  private get rustJni(): AndroidDyadCoreJni | null {
    return getAndroidRustJni(this.jniOverride);
  }

  private useAndroidSqlite(): boolean {
    return (
      typeof __ANDROID__ !== 'undefined' &&
      __ANDROID__ &&
      typeof android !== 'undefined' &&
      Boolean(android?.database?.sqlite?.SQLiteDatabase)
    );
  }

  open(dbPath: string): void {
    const jni = this.rustJni;
    if (jni) {
      this.close();
      const handle = Number(jni.nativeDbCreate());
      if (!handle) {
        throw new Error('Failed to create Rust SQLite handle');
      }
      const rc = jni.nativeDbOpen(handle, dbPath);
      if (rc !== 0) {
        jni.nativeDbDestroy(handle);
        throw new Error(readLastJniError(jni, `Failed to open SQLite database at ${dbPath}`));
      }
      this.rustHandle = handle;
      return;
    }

    if (this.useAndroidSqlite()) {
      this.close();
      this.androidDb = android.database.sqlite.SQLiteDatabase.openOrCreateDatabase(dbPath, null);
      this.androidDb.execSQL('PRAGMA foreign_keys = ON;');
      return;
    }

    if (!this.fallback) {
      this.fallback = new InMemoryDatabase();
    }
    this.fallback.open(dbPath);
  }

  close(): void {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      try {
        jni.nativeDbClose(this.rustHandle);
      } catch {
        // Ignore close error
      }
      try {
        jni.nativeDbDestroy(this.rustHandle);
      } catch {
        // Ignore destroy error
      }
      this.rustHandle = 0;
    }
    if (this.androidDb) {
      try {
        this.androidDb.close();
      } catch {
        // Ignore close error
      }
      this.androidDb = null;
      this.txDepth = 0;
    }
    this.fallback?.close();
  }

  exec(sql: string): void {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      const rc = jni.nativeDbExec(this.rustHandle, sql);
      if (rc !== 0) {
        throw new Error(readLastJniError(jni, 'Rust SQLite exec failed'));
      }
      return;
    }

    if (this.androidDb) {
      const statements = sql
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      for (const stmt of statements) {
        this.androidDb.execSQL(`${stmt};`);
      }
      return;
    }
    this.ensureFallback().exec(sql);
  }

  prepare(sql: string): IDatabaseStatement {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      return {
        run: (...params: unknown[]): IDatabaseRunResult => this.run(sql, params),
        get: <T = Record<string, unknown>>(...params: unknown[]): T | undefined => {
          const raw = jni.nativeDbQueryGetJson(this.rustHandle, sql, serializeParams(params));
          if (raw === null || raw === undefined) {
            throw new Error(readLastJniError(jni, 'Rust SQLite query_get failed'));
          }
          const str = String(raw);
          if (!str || str === 'null') {
            return undefined;
          }
          const parsed = JSON.parse(str);
          return parsed === null ? undefined : (parsed as T);
        },
        all: <T = Record<string, unknown>>(...params: unknown[]): T[] => this.query<T>(sql, params),
      };
    }

    if (!this.androidDb) {
      return this.ensureFallback().prepare(sql);
    }

    return {
      run: (...params: unknown[]): IDatabaseRunResult => this.run(sql, params),
      get: <T = Record<string, unknown>>(...params: unknown[]): T | undefined => {
        const rows = this.query<T>(sql, params);
        return rows[0];
      },
      all: <T = Record<string, unknown>>(...params: unknown[]): T[] => this.query<T>(sql, params),
    };
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      const raw = jni.nativeDbQueryAllJson(this.rustHandle, sql, serializeParams(params));
      if (raw === null || raw === undefined) {
        throw new Error(readLastJniError(jni, 'Rust SQLite query_all failed'));
      }
      const str = String(raw);
      if (!str) {
        return [];
      }
      const parsed = JSON.parse(str);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    }

    if (!this.androidDb) {
      return this.ensureFallback().query<T>(sql, params);
    }

    const selectionArgs = this.toStringArray(params);
    const cursor = this.androidDb.rawQuery(sql, selectionArgs);
    const rows: T[] = [];
    try {
      const colCount: number = cursor.getColumnCount();
      const colNames: string[] = [];
      for (let i = 0; i < colCount; i++) {
        colNames.push(String(cursor.getColumnName(i)));
      }

      while (cursor.moveToNext()) {
        const row: Record<string, unknown> = {};
        for (let i = 0; i < colCount; i++) {
          const fieldType: number = cursor.getType(i);
          if (fieldType === 0) {
            row[colNames[i]] = null;
          } else if (fieldType === 1) {
            row[colNames[i]] = Number(cursor.getLong(i));
          } else if (fieldType === 2) {
            row[colNames[i]] = Number(cursor.getDouble(i));
          } else if (fieldType === 3) {
            row[colNames[i]] = String(cursor.getString(i));
          } else {
            row[colNames[i]] = cursor.getBlob(i);
          }
        }
        rows.push(row as T);
      }
    } finally {
      cursor.close();
    }
    return rows;
  }

  run(sql: string, params: unknown[] = []): IDatabaseRunResult {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      const raw = jni.nativeDbRunJson(this.rustHandle, sql, serializeParams(params));
      if (raw === null || raw === undefined) {
        throw new Error(readLastJniError(jni, 'Rust SQLite run failed'));
      }
      const parsed = JSON.parse(String(raw)) as Partial<IDatabaseRunResult>;
      return {
        changes: Number(parsed.changes ?? 0),
        lastInsertRowid: Number(parsed.lastInsertRowid ?? 0),
      };
    }

    if (!this.androidDb) {
      return this.ensureFallback().run(sql, params);
    }

    const trimmed = sql.trim();
    if (/^PRAGMA\s+/i.test(trimmed)) {
      this.androidDb.execSQL(trimmed);
      return { changes: 0, lastInsertRowid: 0 };
    }

    const stmt = this.androidDb.compileStatement(trimmed);
    try {
      for (let i = 0; i < params.length; i++) {
        const val = params[i];
        const idx = i + 1;
        if (val === null || val === undefined) {
          stmt.bindNull(idx);
        } else if (typeof val === 'number') {
          if (Number.isInteger(val)) {
            stmt.bindLong(idx, val);
          } else {
            stmt.bindDouble(idx, val);
          }
        } else if (typeof val === 'boolean') {
          stmt.bindLong(idx, val ? 1 : 0);
        } else {
          stmt.bindString(idx, String(val));
        }
      }

      if (/^INSERT\s+/i.test(trimmed)) {
        const rowId = Number(stmt.executeInsert());
        return { changes: rowId >= 0 ? 1 : 0, lastInsertRowid: rowId >= 0 ? rowId : 0 };
      }

      if (/^(UPDATE|DELETE)\s+/i.test(trimmed)) {
        const changes = Number(stmt.executeUpdateDelete());
        return { changes, lastInsertRowid: 0 };
      }

      stmt.execute();
      return { changes: 0, lastInsertRowid: 0 };
    } finally {
      stmt.close();
    }
  }

  transaction<T>(fn: () => T): T {
    const jni = this.rustJni;
    if (jni && this.rustHandle) {
      const beginRc = jni.nativeDbBeginTx(this.rustHandle);
      if (beginRc !== 0) {
        throw new Error(readLastJniError(jni, 'Rust SQLite begin_transaction failed'));
      }
      try {
        const result = fn();
        const commitRc = jni.nativeDbCommitTx(this.rustHandle);
        if (commitRc !== 0) {
          throw new Error(readLastJniError(jni, 'Rust SQLite commit_transaction failed'));
        }
        return result;
      } catch (err) {
        try {
          jni.nativeDbRollbackTx(this.rustHandle);
        } catch {
          // Preserve original error
        }
        throw err;
      }
    }

    if (!this.androidDb) {
      return this.ensureFallback().transaction(fn);
    }

    const isOuter = this.txDepth === 0;
    this.txDepth += 1;
    if (isOuter) {
      this.androidDb.beginTransaction();
    }
    try {
      const result = fn();
      if (isOuter) {
        this.androidDb.setTransactionSuccessful();
      }
      return result;
    } finally {
      if (isOuter) {
        this.androidDb.endTransaction();
      }
      this.txDepth -= 1;
    }
  }

  private ensureFallback(): InMemoryDatabase {
    if (!this.fallback) {
      this.fallback = new InMemoryDatabase();
    }
    return this.fallback;
  }

  private toStringArray(params: unknown[]): any {
    if (!params || params.length === 0) return null;
    const arr = Array.create(java.lang.String, params.length);
    for (let i = 0; i < params.length; i++) {
      arr[i] = params[i] == null ? '' : String(params[i]);
    }
    return arr;
  }
}
