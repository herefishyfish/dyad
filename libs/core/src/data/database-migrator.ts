import { Inject, Injectable, Optional } from '@angular/core';
import { DYAD_DATABASE, DYAD_LOGGER, IDatabase, ILogger } from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { DATABASE_MIGRATIONS, DatabaseMigration } from './migrations';

@Injectable({ providedIn: 'root' })
export class DatabaseMigrator {
  private readonly logger: ILogger;

  constructor(
    @Inject(DYAD_DATABASE) private readonly database: IDatabase,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
  }

  getDatabaseVersion(): number {
    const row = this.database.prepare('PRAGMA user_version').get<{ user_version: number }>();
    return Number(row?.user_version ?? 0);
  }

  migrate(migrations: readonly DatabaseMigration[] = DATABASE_MIGRATIONS): number {
    const currentVersion = this.getDatabaseVersion();
    const pending = [...migrations]
      .filter((m) => m.id > currentVersion)
      .sort((a, b) => a.id - b.id);

    if (pending.length === 0) {
      this.logger.info(`Database is up to date (v${currentVersion}).`, 'DatabaseMigrator', 'migrate');
      return currentVersion;
    }

    let appliedVersion = currentVersion;
    for (const migration of pending) {
      try {
        this.database.transaction(() => {
          for (const stmt of migration.statements) {
            this.database.prepare(stmt).run();
          }
          this.database.prepare(`PRAGMA user_version = ${migration.id};`).run();
        });
        appliedVersion = migration.id;
        this.logger.info(`Migration ${migration.name} applied (v${migration.id}).`, 'DatabaseMigrator', 'migrate');
      } catch (err) {
        this.logger.error(err, `Failed to apply migration ${migration.name}`, 'DatabaseMigrator', 'migrate');
        throw err;
      }
    }

    return appliedVersion;
  }
}
