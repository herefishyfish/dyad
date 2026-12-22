import { IDatabase, IDatabaseRunResult, IDatabaseStatement } from '@dyad/core';
import { getDyadNative, NativeDatabaseBridge } from './native-bridge.types';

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

export class WindowsDatabaseAdapter implements IDatabase {
  private readonly bridgeOverride?: NativeDatabaseBridge;

  constructor(bridge?: NativeDatabaseBridge) {
    this.bridgeOverride = bridge;
  }

  private get bridge(): NativeDatabaseBridge {
    const b = this.bridgeOverride ?? getDyadNative()?.DyadDatabaseBridge?.Instance;
    if (!b) {
      throw new Error('DyadDatabaseBridge is not available in the current runtime.');
    }
    return b;
  }

  open(dbPath: string): void {
    this.bridge.Open(dbPath);
  }

  close(): void {
    this.bridge.Close();
  }

  exec(sql: string): void {
    this.bridge.Exec(sql);
  }

  prepare(sql: string): IDatabaseStatement {
    return {
      run: (...params: unknown[]): IDatabaseRunResult => this.run(sql, params),
      get: <T = Record<string, unknown>>(...params: unknown[]): T | undefined => {
        const raw = this.bridge.QueryGetJson(sql, serializeParams(params));
        if (!raw || raw === 'null') {
          return undefined;
        }
        const parsed = JSON.parse(raw);
        return parsed === null ? undefined : (parsed as T);
      },
      all: <T = Record<string, unknown>>(...params: unknown[]): T[] => this.query<T>(sql, params),
    };
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const raw = this.bridge.QueryAllJson(sql, serializeParams(params));
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  }

  run(sql: string, params: unknown[] = []): IDatabaseRunResult {
    const raw = this.bridge.RunJson(sql, serializeParams(params));
    const parsed = JSON.parse(raw) as Partial<IDatabaseRunResult>;
    return {
      changes: Number(parsed.changes ?? 0),
      lastInsertRowid: Number(parsed.lastInsertRowid ?? 0),
    };
  }

  transaction<T>(fn: () => T): T {
    this.bridge.BeginTx();
    try {
      const result = fn();
      this.bridge.CommitTx();
      return result;
    } catch (err) {
      try {
        this.bridge.RollbackTx();
      } catch {
        // Preserve original error
      }
      throw err;
    }
  }
}
