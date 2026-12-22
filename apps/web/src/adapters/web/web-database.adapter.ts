import {
  IDatabase,
  IDatabaseRunResult,
  IDatabaseStatement,
  InMemoryDatabase,
} from '@dyad/core';

const STORAGE_KEY = 'dyad.web.db.snapshot.v1';

interface SerializedDbSnapshot {
  userVersion: number;
  tables: Array<[string, Record<string, unknown>[]]>;
  autoInc: Array<[string, number]>;
}

/**
 * Browser SQLite adapter wrapping `@dyad/core`'s `InMemoryDatabase`
 * with debounced `localStorage` snapshot persistence so the indexed library
 * and schema `user_version` survive page reloads cleanly.
 */
export class WebDatabaseAdapter implements IDatabase {
  private readonly inner = new InMemoryDatabase();
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  open(dbPath: string): void {
    this.inner.open(dbPath);
    this.hydrateFromStorage();
  }

  close(): void {
    this.persistNow();
    this.inner.close();
  }

  exec(sql: string): void {
    this.inner.exec(sql);
    this.schedulePersist();
  }

  prepare(sql: string): IDatabaseStatement {
    const stmt = this.inner.prepare(sql);
    return {
      run: (...params: unknown[]): IDatabaseRunResult => {
        const res = stmt.run(...params);
        this.schedulePersist();
        return res;
      },
      get: <T = Record<string, unknown>>(...params: unknown[]): T | undefined => stmt.get<T>(...params),
      all: <T = Record<string, unknown>>(...params: unknown[]): T[] => stmt.all<T>(...params),
    };
  }

  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[] {
    return this.inner.query<T>(sql, params);
  }

  run(sql: string, params?: unknown[]): IDatabaseRunResult {
    const res = this.inner.run(sql, params);
    this.schedulePersist();
    return res;
  }

  transaction<T>(fn: () => T): T {
    const result = this.inner.transaction(fn);
    this.schedulePersist();
    return result;
  }

  private hydrateFromStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const snap = JSON.parse(raw) as SerializedDbSnapshot;
      const internal = this.inner as unknown as {
        userVersion?: number;
        tables?: Map<string, Record<string, unknown>[]>;
        autoInc?: Map<string, number>;
      };
      if (typeof snap.userVersion === 'number') {
        internal.userVersion = snap.userVersion;
      }
      if (Array.isArray(snap.tables) && internal.tables instanceof Map) {
        internal.tables.clear();
        for (const [k, rows] of snap.tables) {
          internal.tables.set(k, rows);
        }
      }
      if (Array.isArray(snap.autoInc) && internal.autoInc instanceof Map) {
        internal.autoInc.clear();
        for (const [k, v] of snap.autoInc) {
          internal.autoInc.set(k, v);
        }
      }
    } catch {
      // Ignore corrupt browser storage snapshot
    }
  }

  private schedulePersist(): void {
    if (typeof localStorage === 'undefined') return;
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
    }
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persistNow();
    }, 300);
  }

  private persistNow(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const internal = this.inner as unknown as {
        userVersion?: number;
        tables?: Map<string, Record<string, unknown>[]>;
        autoInc?: Map<string, number>;
      };
      const snap: SerializedDbSnapshot = {
        userVersion: internal.userVersion ?? 0,
        tables: internal.tables instanceof Map ? Array.from(internal.tables.entries()) : [],
        autoInc: internal.autoInc instanceof Map ? Array.from(internal.autoInc.entries()) : [],
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
    } catch {
      // Ignore quota exceeded
    }
  }
}
