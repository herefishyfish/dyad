import { Subject } from 'rxjs';
import { AudioOutputDevice, WindowBounds } from '../models/domain.models';
import {
  AudioPlaybackStateEvent,
  AudioTransitionMode,
  DirectoryWalkResult,
  DiscordPresencePayload,
  DragRect,
  FileStat,
  IAudioEngine,
  IDatabase,
  IDatabaseRunResult,
  IDatabaseStatement,
  IDesktopWindow,
  IFileSystem,
  IImageService,
  ILogger,
  IMetadataService,
  ISettingsStore,
  ISystemIntegration,
  MediaCommand,
  MediaMetadataPayload,
  SystemPlatformInfo,
  TrackMetadata,
  TrackMetadataPatch,
} from './platform-adapters';

// ---------------------------------------------------------------------------
// 1. MockAudioEngine
// ---------------------------------------------------------------------------
export class MockAudioEngine implements IAudioEngine {
  readonly playbackFinishedSubject = new Subject<void>();
  readonly playbackFailedSubject = new Subject<{ filePath: string; error: string }>();
  readonly playingPreloadedTrackSubject = new Subject<string>();
  readonly stateChangedSubject = new Subject<AudioPlaybackStateEvent>();

  readonly playbackFinished$ = this.playbackFinishedSubject.asObservable();
  readonly playbackFailed$ = this.playbackFailedSubject.asObservable();
  readonly playingPreloadedTrack$ = this.playingPreloadedTrackSubject.asObservable();
  readonly stateChanged$ = this.stateChangedSubject.asObservable();

  positionSeconds = 0;
  durationSeconds = 180;
  isPaused = true;
  currentFilePath: string | undefined;
  preloadedFilePath: string | undefined;
  volume = 0.5;
  replayGainMultiplier = 1;
  playbackRate = 1;
  transitionMode: AudioTransitionMode = 'none';
  crossfadeDurationSeconds = 5;
  equalizerEnabled = false;
  equalizerGains: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  outputDeviceId = '';
  outputDevices: AudioOutputDevice[] = [
    { deviceId: 'default', label: 'Default Audio Device', isDefault: true },
  ];
  frequencyData = new Uint8Array(128);

  async playAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    this.currentFilePath = filePath;
    this.replayGainMultiplier = replayGainMultiplier;
    this.positionSeconds = 0;
    this.isPaused = false;
    this.emitState(true);
  }

  async startPausedAsync(filePath: string, startSeconds: number, replayGainMultiplier = 1): Promise<void> {
    this.currentFilePath = filePath;
    this.replayGainMultiplier = replayGainMultiplier;
    this.positionSeconds = startSeconds;
    this.isPaused = true;
    this.emitState(false);
  }

  pause(): void {
    this.isPaused = true;
    this.emitState(false);
  }

  async resumeAsync(): Promise<void> {
    this.isPaused = false;
    this.emitState(true);
  }

  stop(): void {
    this.currentFilePath = undefined;
    this.preloadedFilePath = undefined;
    this.positionSeconds = 0;
    this.isPaused = true;
    this.emitState(false);
  }

  async seekAsync(seconds: number): Promise<void> {
    this.positionSeconds = Math.max(0, Math.min(this.durationSeconds, seconds));
    this.emitState(!this.isPaused);
  }

  setVolume(volume: number, replayGainMultiplier = 1): void {
    this.volume = volume;
    this.replayGainMultiplier = replayGainMultiplier;
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = rate;
  }

  setTransitionMode(mode: AudioTransitionMode, crossfadeDurationSeconds: number): void {
    this.transitionMode = mode;
    this.crossfadeDurationSeconds = crossfadeDurationSeconds;
  }

  async preloadNextAsync(filePath: string, replayGainMultiplier = 1): Promise<void> {
    this.preloadedFilePath = filePath;
    this.replayGainMultiplier = replayGainMultiplier;
  }

  clearPreloaded(): void {
    this.preloadedFilePath = undefined;
  }

  setEqualizerEnabled(enabled: boolean): void {
    this.equalizerEnabled = enabled;
  }

  setEqualizerGains(gainsDb: number[]): void {
    this.equalizerGains = [...gainsDb];
  }

  async getOutputDevicesAsync(): Promise<AudioOutputDevice[]> {
    return [...this.outputDevices];
  }

  async setOutputDeviceAsync(deviceId: string): Promise<void> {
    this.outputDeviceId = deviceId;
  }

  getFrequencyData(): Uint8Array {
    return this.frequencyData;
  }

  simulateTrackEnd(): void {
    this.playbackFinishedSubject.next();
  }

  simulatePreloadedTrackActive(filePath: string): void {
    this.currentFilePath = filePath;
    this.preloadedFilePath = undefined;
    this.positionSeconds = 0;
    this.isPaused = false;
    this.playingPreloadedTrackSubject.next(filePath);
  }

  private emitState(isPlaying: boolean): void {
    this.stateChangedSubject.next({
      positionSeconds: this.positionSeconds,
      durationSeconds: this.durationSeconds,
      isPlaying,
      isPaused: this.isPaused,
    });
  }
}

// ---------------------------------------------------------------------------
// 2. InMemoryDatabase (lightweight SQLite-compatible test engine)
// ---------------------------------------------------------------------------
interface InMemoryTable {
  columns: string[];
  primaryKey?: string;
  autoIncrementSeq: number;
  rows: Record<string, unknown>[];
}

export class InMemoryDatabase implements IDatabase {
  isOpen = false;
  dbPath = '';
  userVersion = 0;
  readonly tables = new Map<string, InMemoryTable>();
  readonly indexes = new Set<string>();
  readonly executedSql: string[] = [];

  private snapshotStack: Array<{
    userVersion: number;
    tables: Map<string, InMemoryTable>;
    indexes: Set<string>;
  }> = [];

  open(dbPath: string): void {
    this.dbPath = dbPath;
    this.isOpen = true;
  }

  close(): void {
    this.isOpen = false;
  }

  exec(sql: string): void {
    const trimmed = sql.trim();
    if (!trimmed) return;
    this.executedSql.push(trimmed);
    this.executeStatement(trimmed, []);
  }

  prepare(sql: string): IDatabaseStatement {
    return {
      run: (...params: unknown[]) => this.run(sql, params),
      get: <T = Record<string, unknown>>(...params: unknown[]) => {
        const rows = this.query<T>(sql, params);
        return rows[0];
      },
      all: <T = Record<string, unknown>>(...params: unknown[]) => this.query<T>(sql, params),
    };
  }

  query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const trimmed = sql.trim();
    this.executedSql.push(trimmed);

    if (/^PRAGMA\s+user_version\s*;?$/i.test(trimmed)) {
      return [{ user_version: this.userVersion } as unknown as T];
    }

    const selectMatch = trimmed.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?([\s\S]*)$/i);
    if (!selectMatch) {
      return [];
    }

    const selectColsRaw = selectMatch[1].trim();
    const tableName = this.resolveTableName(selectMatch[2]);
    const table = this.tables.get(tableName);
    if (!table) return [];

    let rest = selectMatch[4].trim().replace(/;$/, '');
    let rows = table.rows.map((r) => ({ ...r }));

    // Handle simple INNER JOIN
    const joinRegex = /^(?:INNER\s+|LEFT\s+)?JOIN\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?\s+ON\s+([A-Za-z_.\w]+)\s*=\s*([A-Za-z_.\w]+)\s*/i;
    while (joinRegex.test(rest)) {
      const jm = rest.match(joinRegex)!;
      const joinTable = this.tables.get(this.resolveTableName(jm[1]));
      const leftCol = jm[3].split('.').pop()!;
      const rightCol = jm[4].split('.').pop()!;
      if (joinTable) {
        const joined: Record<string, unknown>[] = [];
        for (const row of rows) {
          for (const jRow of joinTable.rows) {
            const lv = this.getFieldCaseInsensitive(row, leftCol) ?? this.getFieldCaseInsensitive(row, rightCol);
            const rv = this.getFieldCaseInsensitive(jRow, rightCol) ?? this.getFieldCaseInsensitive(jRow, leftCol);
            if (lv === rv) {
              joined.push({ ...jRow, ...row });
            }
          }
        }
        rows = joined;
      }
      rest = rest.slice(jm[0].length).trim();
    }

    // Extract LIMIT
    let limit: number | undefined;
    const limitMatch = rest.match(/\s*LIMIT\s+(\d+)\s*$/i);
    if (limitMatch) {
      limit = parseInt(limitMatch[1], 10);
      rest = rest.slice(0, limitMatch.index).trim();
    }

    // Extract ORDER BY
    let orderCol: string | undefined;
    let orderDesc = false;
    const orderMatch = rest.match(/\s*ORDER\s+BY\s+([A-Za-z_.\w]+)(?:\s+(ASC|DESC))?\s*$/i);
    if (orderMatch) {
      orderCol = orderMatch[1].split('.').pop();
      orderDesc = (orderMatch[2] ?? 'ASC').toUpperCase() === 'DESC';
      rest = rest.slice(0, orderMatch.index).trim();
    }

    // Extract WHERE
    const whereMatch = rest.match(/^WHERE\s+([\s\S]+)$/i);
    if (whereMatch) {
      let paramIdx = 0;
      const expr = whereMatch[1].trim();
      rows = rows.filter((row) => this.evaluateWhere(row, expr, params, () => params[paramIdx++]));
      // reset paramIdx properly per row
      rows = table.rows.length ? this.filterRowsWithWhere(rows.length ? rows : [], undefined, []) : rows;
      // Clean re-run per row with fresh param cursor
      const sourceRows = this.rebuildBaseRows(tableName, selectMatch[4].trim().replace(/;$/, ''));
      rows = sourceRows.filter((row) => {
        let cursor = 0;
        return this.evaluateWhere(row, expr, params, () => params[cursor++]);
      });
    }

    if (orderCol) {
      rows.sort((a, b) => {
        const av = this.getFieldCaseInsensitive(a, orderCol!);
        const bv = this.getFieldCaseInsensitive(b, orderCol!);
        if (av === bv) return 0;
        if (av == null) return orderDesc ? 1 : -1;
        if (bv == null) return orderDesc ? -1 : 1;
        const cmp = av < bv ? -1 : 1;
        return orderDesc ? -cmp : cmp;
      });
    }

    if (limit !== undefined) {
      rows = rows.slice(0, limit);
    }

    if (/^COUNT\s*\(\s*\*\s*\)(?:\s+AS\s+(\w+))?$/i.test(selectColsRaw)) {
      const m = selectColsRaw.match(/^COUNT\s*\(\s*\*\s*\)(?:\s+AS\s+(\w+))?$/i)!;
      const alias = m[1] ?? 'count';
      return [{ [alias]: rows.length } as unknown as T];
    }

    if (/^DISTINCT\s+/i.test(selectColsRaw)) {
      const colSpec = selectColsRaw.replace(/^DISTINCT\s+/i, '').trim();
      const cols = colSpec.split(',').map((c) => c.trim());
      const seen = new Set<string>();
      const out: T[] = [];
      for (const row of rows) {
        const projected = this.projectRow(row, cols);
        const key = JSON.stringify(projected);
        if (!seen.has(key)) {
          seen.add(key);
          out.push(projected as unknown as T);
        }
      }
      return out;
    }

    if (selectColsRaw === '*' || /^[A-Za-z_]\w*\.\*$/.test(selectColsRaw)) {
      return rows as unknown as T[];
    }

    const cols = selectColsRaw.split(',').map((c) => c.trim());
    return rows.map((row) => this.projectRow(row, cols) as unknown as T);
  }

  run(sql: string, params: unknown[] = []): IDatabaseRunResult {
    const trimmed = sql.trim();
    this.executedSql.push(trimmed);
    return this.executeStatement(trimmed, params);
  }

  transaction<T>(fn: () => T): T {
    this.beginTransaction();
    try {
      const result = fn();
      this.commitTransaction();
      return result;
    } catch (err) {
      this.rollbackTransaction();
      throw err;
    }
  }

  private filterRowsWithWhere(rows: Record<string, unknown>[], _unused: undefined, _p: unknown[]): Record<string, unknown>[] {
    return rows;
  }

  private rebuildBaseRows(tableName: string, restRaw: string): Record<string, unknown>[] {
    const table = this.tables.get(tableName);
    if (!table) return [];
    let rows = table.rows.map((r) => ({ ...r }));
    let rest = restRaw;
    const joinRegex = /^(?:INNER\s+|LEFT\s+)?JOIN\s+([A-Za-z_]\w*)(?:\s+(?:AS\s+)?([A-Za-z_]\w*))?\s+ON\s+([A-Za-z_.\w]+)\s*=\s*([A-Za-z_.\w]+)\s*/i;
    while (joinRegex.test(rest)) {
      const jm = rest.match(joinRegex)!;
      const joinTable = this.tables.get(this.resolveTableName(jm[1]));
      const leftCol = jm[3].split('.').pop()!;
      const rightCol = jm[4].split('.').pop()!;
      if (joinTable) {
        const joined: Record<string, unknown>[] = [];
        for (const row of rows) {
          for (const jRow of joinTable.rows) {
            const lv = this.getFieldCaseInsensitive(row, leftCol) ?? this.getFieldCaseInsensitive(row, rightCol);
            const rv = this.getFieldCaseInsensitive(jRow, rightCol) ?? this.getFieldCaseInsensitive(jRow, leftCol);
            if (lv === rv) {
              joined.push({ ...jRow, ...row });
            }
          }
        }
        rows = joined;
      }
      rest = rest.slice(jm[0].length).trim();
    }
    return rows;
  }

  private executeStatement(trimmed: string, params: unknown[]): IDatabaseRunResult {
    if (/^BEGIN(\s+TRANSACTION)?\s*;?$/i.test(trimmed)) {
      this.beginTransaction();
      return { changes: 0, lastInsertRowid: 0 };
    }
    if (/^COMMIT(\s+TRANSACTION)?\s*;?$/i.test(trimmed)) {
      this.commitTransaction();
      return { changes: 0, lastInsertRowid: 0 };
    }
    if (/^ROLLBACK(\s+TRANSACTION)?\s*;?$/i.test(trimmed)) {
      this.rollbackTransaction();
      return { changes: 0, lastInsertRowid: 0 };
    }

    const pragmaSet = trimmed.match(/^PRAGMA\s+user_version\s*=\s*(\d+)\s*;?$/i);
    if (pragmaSet) {
      this.userVersion = parseInt(pragmaSet[1], 10);
      return { changes: 0, lastInsertRowid: 0 };
    }
    if (/^PRAGMA\s+/i.test(trimmed)) {
      return { changes: 0, lastInsertRowid: 0 };
    }

    const createTable = trimmed.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)\s*\(([\s\S]+)\)\s*;?$/i);
    if (createTable) {
      const tableName = createTable[1];
      const body = createTable[2];
      const parts = this.splitTopLevelComma(body);
      const columns: string[] = [];
      let primaryKey: string | undefined;

      for (const rawPart of parts) {
        const part = rawPart.trim();
        const pkConstraint = part.match(/^PRIMARY\s+KEY\s*\(\s*([A-Za-z_]\w*)\s*\)/i);
        if (pkConstraint) {
          primaryKey = pkConstraint[1];
          continue;
        }
        if (/^FOREIGN\s+KEY\b/i.test(part)) {
          continue;
        }
        const colMatch = part.match(/^([A-Za-z_]\w*)\s+/);
        if (colMatch) {
          columns.push(colMatch[1]);
          if (/PRIMARY\s+KEY/i.test(part)) {
            primaryKey = colMatch[1];
          }
        }
      }

      if (!this.tables.has(tableName)) {
        this.tables.set(tableName, { columns, primaryKey, autoIncrementSeq: 0, rows: [] });
      }
      return { changes: 0, lastInsertRowid: 0 };
    }

    const alterAdd = trimmed.match(/^ALTER\s+TABLE\s+([A-Za-z_]\w*)\s+ADD\s+(?:COLUMN\s+)?([A-Za-z_]\w*)\s+([A-Za-z_]+)(?:\s+DEFAULT\s+([^;\s]+))?\s*;?$/i);
    if (alterAdd) {
      const table = this.tables.get(this.resolveTableName(alterAdd[1]));
      if (table) {
        const colName = alterAdd[2];
        const defaultRaw = alterAdd[4];
        const defaultVal =
          defaultRaw === undefined
            ? null
            : /^-?\d+(\.\d+)?$/.test(defaultRaw)
              ? Number(defaultRaw)
              : defaultRaw.replace(/^'|'$/g, '');
        if (!table.columns.includes(colName)) {
          table.columns.push(colName);
          for (const row of table.rows) {
            row[colName] = defaultVal;
          }
        }
      }
      return { changes: 0, lastInsertRowid: 0 };
    }

    const createIndex = trimmed.match(/^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)/i);
    if (createIndex) {
      this.indexes.add(createIndex[1]);
      return { changes: 0, lastInsertRowid: 0 };
    }

    const insertMatch = trimmed.match(
      /^INSERT\s+(?:OR\s+REPLACE\s+|OR\s+IGNORE\s+)?INTO\s+([A-Za-z_]\w*)\s*\(([^)]+)\)\s*VALUES\s*\(([\s\S]+)\)\s*;?$/i
    );
    if (insertMatch) {
      const isReplace = /OR\s+REPLACE/i.test(trimmed);
      const table = this.tables.get(this.resolveTableName(insertMatch[1]));
      if (!table) throw new Error(`No such table: ${insertMatch[1]}`);
      const cols = insertMatch[2].split(',').map((c) => c.trim());
      const valsRaw = this.splitTopLevelComma(insertMatch[3]);
      const row: Record<string, unknown> = {};
      for (const c of table.columns) row[c] = null;

      let paramIdx = 0;
      for (let i = 0; i < cols.length; i++) {
        const valToken = valsRaw[i]?.trim() ?? 'NULL';
        row[cols[i]] = this.parseValueToken(valToken, () => params[paramIdx++]);
      }

      let lastId = 0;
      if (table.primaryKey) {
        if (row[table.primaryKey] == null) {
          table.autoIncrementSeq += 1;
          row[table.primaryKey] = table.autoIncrementSeq;
          lastId = table.autoIncrementSeq;
        } else if (typeof row[table.primaryKey] === 'number') {
          lastId = row[table.primaryKey] as number;
          table.autoIncrementSeq = Math.max(table.autoIncrementSeq, lastId);
        }

        if (isReplace) {
          const idx = table.rows.findIndex((r) => r[table.primaryKey!] === row[table.primaryKey!]);
          if (idx >= 0) {
            table.rows[idx] = row;
            return { changes: 1, lastInsertRowid: lastId };
          }
        }
      }

      table.rows.push(row);
      return { changes: 1, lastInsertRowid: lastId };
    }

    const updateMatch = trimmed.match(/^UPDATE\s+([A-Za-z_]\w*)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+?))?\s*;?$/i);
    if (updateMatch) {
      const table = this.tables.get(this.resolveTableName(updateMatch[1]));
      if (!table) throw new Error(`No such table: ${updateMatch[1]}`);
      const assignments = this.splitTopLevelComma(updateMatch[2]);
      const whereExpr = updateMatch[3]?.trim();

      let changes = 0;
      for (const row of table.rows) {
        let paramIdx = 0;
        // Count params used in SET
        const setValues: Array<[string, unknown]> = [];
        for (const assign of assignments) {
          const eqIdx = assign.indexOf('=');
          const col = assign.slice(0, eqIdx).trim();
          const expr = assign.slice(eqIdx + 1).trim();
          setValues.push([col, this.evaluateExpression(row, expr, () => params[paramIdx++])]);
        }
        const matches = whereExpr
          ? this.evaluateWhere(row, whereExpr, params, () => params[paramIdx++])
          : true;
        if (matches) {
          for (const [col, val] of setValues) {
            row[col] = val;
          }
          changes += 1;
        }
      }
      return { changes, lastInsertRowid: 0 };
    }

    const deleteMatch = trimmed.match(/^DELETE\s+FROM\s+([A-Za-z_]\w*)(?:\s+WHERE\s+([\s\S]+?))?\s*;?$/i);
    if (deleteMatch) {
      const table = this.tables.get(this.resolveTableName(deleteMatch[1]));
      if (!table) return { changes: 0, lastInsertRowid: 0 };
      const whereExpr = deleteMatch[2]?.trim();
      if (!whereExpr) {
        const changes = table.rows.length;
        table.rows = [];
        return { changes, lastInsertRowid: 0 };
      }
      const before = table.rows.length;
      table.rows = table.rows.filter((row) => {
        let cursor = 0;
        return !this.evaluateWhere(row, whereExpr, params, () => params[cursor++]);
      });
      return { changes: before - table.rows.length, lastInsertRowid: 0 };
    }

    return { changes: 0, lastInsertRowid: 0 };
  }

  private beginTransaction(): void {
    const tablesClone = new Map<string, InMemoryTable>();
    for (const [name, t] of this.tables.entries()) {
      tablesClone.set(name, {
        columns: [...t.columns],
        primaryKey: t.primaryKey,
        autoIncrementSeq: t.autoIncrementSeq,
        rows: t.rows.map((r) => ({ ...r })),
      });
    }
    this.snapshotStack.push({
      userVersion: this.userVersion,
      tables: tablesClone,
      indexes: new Set(this.indexes),
    });
  }

  private commitTransaction(): void {
    this.snapshotStack.pop();
  }

  private rollbackTransaction(): void {
    const snap = this.snapshotStack.pop();
    if (!snap) return;
    this.userVersion = snap.userVersion;
    this.tables.clear();
    for (const [k, v] of snap.tables.entries()) this.tables.set(k, v);
    this.indexes.clear();
    for (const idx of snap.indexes) this.indexes.add(idx);
  }

  private resolveTableName(name: string): string {
    if (this.tables.has(name)) return name;
    const lower = name.toLowerCase();
    for (const key of this.tables.keys()) {
      if (key.toLowerCase() === lower) return key;
    }
    return name;
  }

  private getFieldCaseInsensitive(row: Record<string, unknown>, col: string): unknown {
    if (col in row) return row[col];
    const lower = col.toLowerCase();
    for (const key of Object.keys(row)) {
      if (key.toLowerCase() === lower) return row[key];
    }
    return undefined;
  }

  private projectRow(row: Record<string, unknown>, cols: string[]): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const colExpr of cols) {
      const aliasMatch = colExpr.match(/^([\s\S]+?)\s+AS\s+([A-Za-z_]\w*)$/i);
      const rawExpr = aliasMatch ? aliasMatch[1].trim() : colExpr;
      const colName = rawExpr.split('.').pop()!;
      const outKey = aliasMatch ? aliasMatch[2] : colName;
      out[outKey] = this.getFieldCaseInsensitive(row, colName);
    }
    return out;
  }

  private evaluateExpression(row: Record<string, unknown>, expr: string, nextParam: () => unknown): unknown {
    const mulMatch = expr.match(/^([A-Za-z_]\w*)\s*\*\s*(-?\d+(?:\.\d+)?)$/);
    if (mulMatch) {
      const current = Number(this.getFieldCaseInsensitive(row, mulMatch[1]) ?? 0);
      return current * Number(mulMatch[2]);
    }
    return this.parseValueToken(expr, nextParam);
  }

  private parseValueToken(token: string, nextParam: () => unknown): unknown {
    if (token === '?') return nextParam();
    if (/^NULL$/i.test(token)) return null;
    if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token);
    if (token.startsWith("'") && token.endsWith("'")) {
      return token.slice(1, -1).replace(/''/g, "'");
    }
    return token;
  }

  private evaluateWhere(
    row: Record<string, unknown>,
    rawExpr: string,
    _allParams: unknown[],
    nextParam: () => unknown
  ): boolean {
    let expr = rawExpr.trim();
    while (expr.startsWith('(') && expr.endsWith(')') && this.isWrappedByOuterParens(expr)) {
      expr = expr.slice(1, -1).trim();
    }

    const orParts = this.splitTopLevelKeyword(expr, 'OR');
    if (orParts.length > 1) {
      let matched = false;
      for (const p of orParts) {
        if (this.evaluateWhere(row, p, _allParams, nextParam)) matched = true;
      }
      return matched;
    }

    const andParts = this.splitTopLevelKeyword(expr, 'AND');
    if (andParts.length > 1) {
      let matched = true;
      for (const p of andParts) {
        if (!this.evaluateWhere(row, p, _allParams, nextParam)) matched = false;
      }
      return matched;
    }

    const isNullMatch = expr.match(/^([A-Za-z_.\w]+)\s+IS\s+(NOT\s+)?NULL$/i);
    if (isNullMatch) {
      const col = isNullMatch[1].split('.').pop()!;
      const val = this.getFieldCaseInsensitive(row, col);
      return isNullMatch[2] ? val != null : val == null;
    }

    const inMatch = expr.match(/^([A-Za-z_.\w]+)\s+(NOT\s+)?IN\s*\(([^)]+)\)$/i);
    if (inMatch) {
      const col = inMatch[1].split('.').pop()!;
      const val = this.getFieldCaseInsensitive(row, col);
      const items = this.splitTopLevelComma(inMatch[3]).map((t) => this.parseValueToken(t.trim(), nextParam));
      const found = items.includes(val);
      return inMatch[2] ? !found : found;
    }

    const likeMatch = expr.match(/^(?:NOT\s+)?([\s\S]+?)\s+LIKE\s+([\s\S]+)$/i);
    if (likeMatch) {
      const negated = /^NOT\s+/i.test(expr);
      const lhsExpr = likeMatch[1].trim();
      const rhsVal = String(this.parseValueToken(likeMatch[2].trim(), nextParam) ?? '');
      const lhsVal = String(this.evalSqlStringFn(row, lhsExpr) ?? '');
      const escaped = rhsVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
      const matched = new RegExp(`^${escaped}$`, 'i').test(lhsVal);
      return negated ? !matched : matched;
    }

    const cmpMatch = expr.match(/^([\s\S]+?)\s*(!=|<>|<=|>=|=|<|>)\s*([\s\S]+)$/);
    if (cmpMatch) {
      const lhs = this.evalSqlStringFn(row, cmpMatch[1].trim());
      const op = cmpMatch[2];
      const rhs = this.parseValueToken(cmpMatch[3].trim(), nextParam);
      switch (op) {
        case '=':
          return lhs == rhs;
        case '!=':
        case '<>':
          return lhs != rhs;
        case '>':
          return Number(lhs) > Number(rhs);
        case '<':
          return Number(lhs) < Number(rhs);
        case '>=':
          return Number(lhs) >= Number(rhs);
        case '<=':
          return Number(lhs) <= Number(rhs);
      }
    }

    return true;
  }

  private evalSqlStringFn(row: Record<string, unknown>, expr: string): unknown {
    const lowerMatch = expr.match(/^LOWER\s*\(([\s\S]+)\)$/i);
    if (lowerMatch) {
      return String(this.evalSqlStringFn(row, lowerMatch[1].trim()) ?? '').toLowerCase();
    }
    const replaceMatch = expr.match(/^REPLACE\s*\(([\s\S]+)\)$/i);
    if (replaceMatch) {
      const args = this.splitTopLevelComma(replaceMatch[1]);
      if (args.length === 3) {
        const src = String(this.evalSqlStringFn(row, args[0].trim()) ?? '');
        const from = String(this.parseValueToken(args[1].trim(), () => '') ?? '');
        const to = String(this.parseValueToken(args[2].trim(), () => '') ?? '');
        return src.split(from).join(to);
      }
    }
    const col = expr.split('.').pop()!;
    return this.getFieldCaseInsensitive(row, col);
  }

  private isWrappedByOuterParens(s: string): boolean {
    let depth = 0;
    let inQuote = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "'") inQuote = !inQuote;
      if (inQuote) continue;
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth === 0 && i < s.length - 1) return false;
    }
    return depth === 0;
  }

  private splitTopLevelComma(input: string): string[] {
    const result: string[] = [];
    let current = '';
    let depth = 0;
    let inQuote = false;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === "'") inQuote = !inQuote;
      if (!inQuote) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (ch === ',' && depth === 0) {
          result.push(current);
          current = '';
          continue;
        }
      }
      current += ch;
    }
    if (current.length > 0) result.push(current);
    return result;
  }

  private splitTopLevelKeyword(input: string, keyword: 'AND' | 'OR'): string[] {
    const result: string[] = [];
    let current = '';
    let depth = 0;
    let inQuote = false;
    const kwLen = keyword.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === "'") inQuote = !inQuote;
      if (!inQuote) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        if (depth === 0) {
          const slice = input.slice(i, i + kwLen);
          const prev = i > 0 ? input[i - 1] : ' ';
          const next = i + kwLen < input.length ? input[i + kwLen] : ' ';
          if (slice.toUpperCase() === keyword && /\s/.test(prev) && /\s/.test(next)) {
            result.push(current.trim());
            current = '';
            i += kwLen - 1;
            continue;
          }
        }
      }
      current += ch;
    }
    if (current.trim().length > 0) result.push(current.trim());
    return result;
  }
}

// ---------------------------------------------------------------------------
// 3. InMemoryFileSystem
// ---------------------------------------------------------------------------
interface MemFileEntry {
  bytes: Uint8Array;
  createdTicks: number;
  modifiedTicks: number;
}

export class InMemoryFileSystem implements IFileSystem {
  readonly pathSeparator = '/';
  readonly files = new Map<string, MemFileEntry>();
  readonly dirs = new Set<string>(['/']);

  private norm(p: string): string {
    const replaced = p.replace(/\\/g, '/').replace(/\/+/g, '/');
    return replaced.length > 1 && replaced.endsWith('/') ? replaced.slice(0, -1) : replaced;
  }

  combinePath(parts: string[]): string {
    return this.norm(parts.filter((p) => p.length > 0).join('/'));
  }

  getDirectoryPath(p: string): string {
    const n = this.norm(p);
    const idx = n.lastIndexOf('/');
    return idx <= 0 ? '/' : n.slice(0, idx);
  }

  getFileName(p: string): string {
    const n = this.norm(p);
    const idx = n.lastIndexOf('/');
    return idx < 0 ? n : n.slice(idx + 1);
  }

  getFileNameWithoutExtension(p: string): string {
    const name = this.getFileName(p);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? name : name.slice(0, dot);
  }

  getFileExtension(p: string): string {
    const name = this.getFileName(p);
    const dot = name.lastIndexOf('.');
    return dot <= 0 ? '' : name.slice(dot);
  }

  isAbsolutePath(p: string): boolean {
    return p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p);
  }

  resolvePath(baseDir: string, relativePath: string): string {
    if (this.isAbsolutePath(relativePath)) return this.norm(relativePath);
    const parts = [...this.norm(baseDir).split('/'), ...relativePath.replace(/\\/g, '/').split('/')];
    const resolved: string[] = [];
    for (const part of parts) {
      if (!part || part === '.') continue;
      if (part === '..') resolved.pop();
      else resolved.push(part);
    }
    return '/' + resolved.join('/');
  }

  getRelativePath(fromPath: string, toPath: string): string {
    const fromParts = this.norm(fromPath).split('/').filter(Boolean);
    const toParts = this.norm(toPath).split('/').filter(Boolean);
    let common = 0;
    while (common < fromParts.length && common < toParts.length && fromParts[common] === toParts[common]) {
      common++;
    }
    const ups = fromParts.slice(common).map(() => '..');
    return [...ups, ...toParts.slice(common)].join('/');
  }

  exists(p: string): boolean {
    const n = this.norm(p);
    return this.files.has(n) || this.dirs.has(n);
  }

  async existsAsync(p: string): Promise<boolean> {
    return this.exists(p);
  }

  stat(p: string): FileStat {
    const n = this.norm(p);
    const f = this.files.get(n);
    if (f) {
      return {
        size: f.bytes.byteLength,
        createdTicks: f.createdTicks,
        modifiedTicks: f.modifiedTicks,
        isFile: true,
        isDirectory: false,
      };
    }
    if (this.dirs.has(n)) {
      return { size: 0, createdTicks: 0, modifiedTicks: 0, isFile: false, isDirectory: true };
    }
    throw new Error(`ENOENT: ${p}`);
  }

  ensureDir(dirPath: string): void {
    const n = this.norm(dirPath);
    const parts = n.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc += '/' + part;
      this.dirs.add(acc);
    }
    this.dirs.add(n);
  }

  async ensureDirAsync(dirPath: string): Promise<void> {
    this.ensureDir(dirPath);
  }

  getFilesInDirectory(dirPath: string): string[] {
    const n = this.norm(dirPath);
    const out: string[] = [];
    for (const key of this.files.keys()) {
      if (this.getDirectoryPath(key) === n) out.push(key);
    }
    return out.sort();
  }

  async getFilesInDirectoryAsync(dirPath: string): Promise<string[]> {
    return this.getFilesInDirectory(dirPath);
  }

  async getDirectoriesInDirectoryAsync(dirPath: string): Promise<string[]> {
    const n = this.norm(dirPath);
    const out: string[] = [];
    for (const d of this.dirs) {
      if (d !== n && this.getDirectoryPath(d) === n) out.push(d);
    }
    return out.sort();
  }

  async walkDirectoryAsync(dirPath: string, extensions?: readonly string[]): Promise<DirectoryWalkResult> {
    const n = this.norm(dirPath);
    const prefix = n === '/' ? '/' : `${n}/`;
    const extSet = extensions ? new Set(extensions.map((e) => e.toLowerCase())) : undefined;
    const filePaths: string[] = [];
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) {
        if (!extSet || extSet.has(this.getFileExtension(key).toLowerCase())) {
          filePaths.push(key);
        }
      }
    }
    return { filePaths: filePaths.sort(), errors: [] };
  }

  readText(filePath: string): string {
    const f = this.files.get(this.norm(filePath));
    if (!f) throw new Error(`ENOENT: ${filePath}`);
    return new TextDecoder().decode(f.bytes);
  }

  async readLinesAsync(filePath: string): Promise<string[]> {
    return this.readText(filePath).split(/\r?\n/);
  }

  async readBytesAsync(filePath: string): Promise<Uint8Array> {
    const f = this.files.get(this.norm(filePath));
    if (!f) throw new Error(`ENOENT: ${filePath}`);
    return new Uint8Array(f.bytes);
  }

  writeText(filePath: string, text: string): void {
    const n = this.norm(filePath);
    this.ensureDir(this.getDirectoryPath(n));
    const now = Date.now() * 10000 + 621355968000000000;
    const existing = this.files.get(n);
    this.files.set(n, {
      bytes: new TextEncoder().encode(text),
      createdTicks: existing?.createdTicks ?? now,
      modifiedTicks: now,
    });
  }

  async writeBytesAsync(filePath: string, bytes: Uint8Array): Promise<void> {
    const n = this.norm(filePath);
    this.ensureDir(this.getDirectoryPath(n));
    const now = Date.now() * 10000 + 621355968000000000;
    const existing = this.files.get(n);
    this.files.set(n, {
      bytes: new Uint8Array(bytes),
      createdTicks: existing?.createdTicks ?? now,
      modifiedTicks: now,
    });
  }

  async appendLineAsync(filePath: string, line: string): Promise<void> {
    const existing = this.exists(filePath) ? this.readText(filePath) : '';
    this.writeText(filePath, `${existing}${line}\n`);
  }

  copyFile(src: string, dest: string): void {
    const f = this.files.get(this.norm(src));
    if (!f) throw new Error(`ENOENT: ${src}`);
    const nDest = this.norm(dest);
    this.ensureDir(this.getDirectoryPath(nDest));
    this.files.set(nDest, { ...f, bytes: new Uint8Array(f.bytes) });
  }

  rename(oldPath: string, newPath: string): void {
    const nOld = this.norm(oldPath);
    const nNew = this.norm(newPath);
    const f = this.files.get(nOld);
    if (f) {
      this.ensureDir(this.getDirectoryPath(nNew));
      this.files.set(nNew, f);
      this.files.delete(nOld);
      return;
    }
    if (this.dirs.has(nOld)) {
      this.dirs.delete(nOld);
      this.dirs.add(nNew);
      for (const [k, v] of [...this.files.entries()]) {
        if (k.startsWith(nOld + '/')) {
          this.files.set(nNew + k.slice(nOld.length), v);
          this.files.delete(k);
        }
      }
    }
  }

  async deleteFileIfExistsAsync(filePath: string): Promise<void> {
    this.files.delete(this.norm(filePath));
  }

  deleteDirectoryRecursively(dirPath: string): void {
    const n = this.norm(dirPath);
    this.dirs.delete(n);
    for (const d of [...this.dirs]) {
      if (d.startsWith(n + '/')) this.dirs.delete(d);
    }
    for (const f of [...this.files.keys()]) {
      if (f.startsWith(n + '/')) this.files.delete(f);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. MockMetadataService
// ---------------------------------------------------------------------------
export class MockMetadataService implements IMetadataService {
  readonly metadataByPath = new Map<string, TrackMetadata>();

  setMockMetadata(meta: TrackMetadata): void {
    this.metadataByPath.set(meta.path, { ...meta });
  }

  async readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata> {
    const existing = this.metadataByPath.get(filePath);
    if (existing) {
      return options?.skipPicture ? { ...existing, picture: undefined } : { ...existing };
    }
    return {
      path: filePath,
      bitRate: 320,
      sampleRate: 44100,
      durationInMilliseconds: 200000,
      mimeType: 'audio/mpeg',
      title: filePath.split(/[\\/]/).pop()?.replace(/\.[^.]+$/, '') ?? 'Unknown',
      album: 'Unknown Album',
      albumArtists: ['Unknown Artist'],
      artists: ['Unknown Artist'],
      genres: ['Electronic'],
      comment: '',
      grouping: '',
      year: 2025,
      trackNumber: 1,
      trackCount: 10,
      discNumber: 1,
      discCount: 1,
      lyrics: '',
      rating: 0,
      composers: [],
      conductor: '',
      beatsPerMinute: 120,
      replayGainTrackGain: 0,
      replayGainTrackPeak: 0,
      replayGainAlbumGain: 0,
      replayGainAlbumPeak: 0,
    };
  }

  async writeMetadataAsync(filePath: string, patch: TrackMetadataPatch): Promise<void> {
    const current = await this.readMetadataAsync(filePath);
    this.metadataByPath.set(filePath, {
      ...current,
      title: patch.title !== undefined ? (patch.title ?? '') : current.title,
      artists: patch.artists ?? current.artists,
      album: patch.album !== undefined ? (patch.album ?? '') : current.album,
      albumArtists: patch.albumArtists ?? current.albumArtists,
      genres: patch.genres ?? current.genres,
      year: patch.year !== undefined ? (patch.year ?? 0) : current.year,
      trackNumber: patch.trackNumber !== undefined ? (patch.trackNumber ?? 0) : current.trackNumber,
      trackCount: patch.trackCount !== undefined ? (patch.trackCount ?? 0) : current.trackCount,
      discNumber: patch.discNumber !== undefined ? (patch.discNumber ?? 0) : current.discNumber,
      discCount: patch.discCount !== undefined ? (patch.discCount ?? 0) : current.discCount,
      grouping: patch.grouping !== undefined ? (patch.grouping ?? '') : current.grouping,
      comment: patch.comment !== undefined ? (patch.comment ?? '') : current.comment,
      composers: patch.composers ?? current.composers,
      conductor: patch.conductor !== undefined ? (patch.conductor ?? '') : current.conductor,
      beatsPerMinute: patch.beatsPerMinute !== undefined ? (patch.beatsPerMinute ?? 0) : current.beatsPerMinute,
      rating: patch.rating !== undefined ? patch.rating : current.rating,
      lyrics: patch.lyrics !== undefined ? (patch.lyrics ?? '') : current.lyrics,
      picture: patch.picture === null ? undefined : (patch.picture ?? current.picture),
    });
  }
}

// ---------------------------------------------------------------------------
// 5. MockDesktopWindow
// ---------------------------------------------------------------------------
export class MockDesktopWindow implements IDesktopWindow {
  readonly isDesktop = true;
  readonly isMaximizedSubject = new Subject<boolean>();
  readonly isFullScreenSubject = new Subject<boolean>();
  readonly boundsChangedSubject = new Subject<WindowBounds>();
  readonly beforeCloseSubject = new Subject<void>();

  readonly isMaximized$ = this.isMaximizedSubject.asObservable();
  readonly isFullScreen$ = this.isFullScreenSubject.asObservable();
  readonly boundsChanged$ = this.boundsChangedSubject.asObservable();
  readonly beforeClose$ = this.beforeCloseSubject.asObservable();

  isMaximized = false;
  isHidden = false;
  closeConfirmed = false;
  alwaysOnTop = false;
  useSystemTitleBar = false;
  playerMode: 'full' | 'cover' = 'full';
  bounds: WindowBounds = { x: 50, y: 50, width: 1000, height: 650, isMaximized: false };
  dragRegions: DragRect[] = [];

  minimize(): void {
    this.isHidden = true;
  }
  toggleMaximize(): void {
    this.isMaximized = !this.isMaximized;
    this.bounds = { ...this.bounds, isMaximized: this.isMaximized };
    this.isMaximizedSubject.next(this.isMaximized);
  }
  close(): void {
    this.beforeCloseSubject.next();
  }
  confirmClose(): void {
    this.closeConfirmed = true;
  }
  showAndFocus(): void {
    this.isHidden = false;
  }
  hide(): void {
    this.isHidden = true;
  }
  setPlayerMode(mode: 'full' | 'cover', bounds: WindowBounds, alwaysOnTop: boolean): void {
    this.playerMode = mode;
    this.bounds = { ...bounds };
    this.alwaysOnTop = alwaysOnTop;
  }
  setAlwaysOnTop(alwaysOnTop: boolean): void {
    this.alwaysOnTop = alwaysOnTop;
  }
  setUseSystemTitleBar(useSystem: boolean): void {
    this.useSystemTitleBar = useSystem;
  }
  setDragRegions(rects: DragRect[]): void {
    this.dragRegions = [...rects];
  }
  beginDragMove(): void {
    // no-op
  }
  getWindowSize(): { width: number; height: number } {
    return { width: this.bounds.width, height: this.bounds.height };
  }
}

// ---------------------------------------------------------------------------
// 6. MockSystemIntegration
// ---------------------------------------------------------------------------
export class MockSystemIntegration implements ISystemIntegration {
  readonly nativeThemeUpdatedSubject = new Subject<boolean>();
  readonly accentColorChangedSubject = new Subject<string>();
  readonly mediaCommandSubject = new Subject<MediaCommand>();
  readonly filesOpenedSubject = new Subject<string[]>();
  readonly keyboardShortcutSubject = new Subject<string>();
  readonly trayShowRequestedSubject = new Subject<void>();
  readonly trayExitRequestedSubject = new Subject<void>();

  readonly nativeThemeUpdated$ = this.nativeThemeUpdatedSubject.asObservable();
  readonly accentColorChanged$ = this.accentColorChangedSubject.asObservable();
  readonly mediaCommand$ = this.mediaCommandSubject.asObservable();
  readonly filesOpened$ = this.filesOpenedSubject.asObservable();
  readonly keyboardShortcut$ = this.keyboardShortcutSubject.asObservable();
  readonly trayShowRequested$ = this.trayShowRequestedSubject.asObservable();
  readonly trayExitRequested$ = this.trayExitRequestedSubject.asObservable();

  appDataDir = '/appData';
  musicDir = '/Music';
  bundledAssetsDir = '/assets';
  darkMode = true;
  accentColor = '#0078d4';
  initialFiles: string[] = [];
  lastMediaMetadata: MediaMetadataPayload | undefined;
  lastMediaPlaybackState: string = 'stopped';
  lastDiscordPresence: DiscordPresencePayload | undefined;
  openedUrls: string[] = [];
  trashedFiles: string[] = [];
  selectedFolderResult = '';
  selectedFileResult = '';
  saveFileResult = '';

  getApplicationDataDirectory(): string {
    return this.appDataDir;
  }
  getMusicDirectory(): string {
    return this.musicDir;
  }
  getBundledAssetsDirectory(): string {
    return this.bundledAssetsDir;
  }
  getPlatformInfo(): SystemPlatformInfo {
    return { os: 'windows', version: '10.0.26100', arch: 'x64' };
  }
  async showSelectFolderDialogAsync(): Promise<string> {
    return this.selectedFolderResult;
  }
  async showSelectFileDialogAsync(): Promise<string> {
    return this.selectedFileResult;
  }
  async showSaveFileDialogAsync(): Promise<string> {
    return this.saveFileResult;
  }
  async openExternalUrlAsync(url: string): Promise<void> {
    this.openedUrls.push(url);
  }
  async openPathAsync(): Promise<void> {}
  showFileInDirectory(): void {}
  async moveFileToTrashAsync(filePath: string): Promise<void> {
    this.trashedFiles.push(filePath);
  }
  shouldUseDarkColors(): boolean {
    return this.darkMode;
  }
  getSystemAccentColor(): string {
    return this.accentColor;
  }
  setTrayVisible(): void {}
  updateTrayIcon(): void {}
  updateTrayContextMenu(): void {}
  updateTaskbarControls(): void {}
  setMediaMetadata(metadata: MediaMetadataPayload): void {
    this.lastMediaMetadata = metadata;
  }
  clearMediaMetadata(): void {
    this.lastMediaMetadata = undefined;
  }
  setMediaPlaybackState(state: 'playing' | 'paused' | 'stopped'): void {
    this.lastMediaPlaybackState = state;
  }
  setDiscordPresence(presence: DiscordPresencePayload): void {
    this.lastDiscordPresence = presence;
  }
  clearDiscordPresence(): void {
    this.lastDiscordPresence = undefined;
  }
  consumeInitialFiles(): string[] {
    const copy = [...this.initialFiles];
    this.initialFiles = [];
    return copy;
  }
}

// ---------------------------------------------------------------------------
// 7. MockImageService
// ---------------------------------------------------------------------------
export class MockImageService implements IImageService {
  mockAccentColor = '#ff5500';
  readonly resizedOutputs = new Map<string, Uint8Array>();

  constructor(private readonly fs?: IFileSystem) {}

  async resizeToJpegFileAsync(inputBytes: Uint8Array, destPath: string): Promise<void> {
    this.resizedOutputs.set(destPath, new Uint8Array(inputBytes));
    if (this.fs) {
      await this.fs.writeBytesAsync(destPath, inputBytes);
    }
  }

  async resizeFileToJpegFileAsync(srcPath: string, destPath: string): Promise<void> {
    const bytes = this.fs ? await this.fs.readBytesAsync(srcPath) : new Uint8Array([1, 2, 3]);
    await this.resizeToJpegFileAsync(bytes, destPath);
  }

  async extractAccentColorAsync(): Promise<string> {
    return this.mockAccentColor;
  }
}

// ---------------------------------------------------------------------------
// 8. InMemorySettingsStore
// ---------------------------------------------------------------------------
export class InMemorySettingsStore implements ISettingsStore {
  private readonly store = new Map<string, unknown>();

  constructor(initialData?: Record<string, unknown>) {
    if (initialData) {
      for (const [k, v] of Object.entries(initialData)) {
        this.store.set(k, v);
      }
    }
  }

  async initializeAsync(): Promise<void> {}

  get<T = unknown>(key: string): T | undefined {
    return this.store.get(key) as T | undefined;
  }

  set<T = unknown>(key: string, value: T): void {
    this.store.set(key, value);
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  getAll(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of this.store.entries()) out[k] = v;
    return out;
  }
}

// ---------------------------------------------------------------------------
// 9. MemoryLogger
// ---------------------------------------------------------------------------
export interface LogEntry {
  level: 'info' | 'warn' | 'error';
  message: string;
  callerClass?: string;
  callerMethod?: string;
  error?: unknown;
}

export class MemoryLogger implements ILogger {
  readonly entries: LogEntry[] = [];

  info(message: string, callerClass?: string, callerMethod?: string): void {
    this.entries.push({ level: 'info', message, callerClass, callerMethod });
  }

  warn(message: string, callerClass?: string, callerMethod?: string): void {
    this.entries.push({ level: 'warn', message, callerClass, callerMethod });
  }

  error(error: unknown, message: string, callerClass?: string, callerMethod?: string): void {
    this.entries.push({ level: 'error', message, callerClass, callerMethod, error });
  }

  getLogFilePath(): string {
    return '/appData/logs/Dyad.log';
  }
}
