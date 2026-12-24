/**
 * Stands in for `src/node/sqlite.ts` when the host's tests run on Postgres (`postgres-catalog.test.ts`): `openSqlite(path)`
 * answers a driver over a database of its own. That is Postgres compiled to WebAssembly in this process (PGlite), with the
 * host's own translation of SQL and values; or, when `OA_TEST_DATABASE_URL` names a server where databases may be made,
 * the host's own driver over a real one.
 *
 * `db.exec` (the tests' SQLite pragmas) does nothing.
 */

import { randomBytes } from 'node:crypto';
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import type { SqlDriver, SqlStatement, SqlValue } from '../src/core/types.ts';
import { parseDatabaseEnv } from '../src/node/database-env.ts';
import { openPostgres, type PostgresDriver } from '../src/node/postgres.ts';
import { BOOLEAN_TYPE, fromPostgres, NUMBER_TYPES, postgresSql, toPostgres } from '../src/node/postgres-sql.ts';

export interface SqliteDriver extends SqlDriver {
  readonly db: { exec(sql: string): void };
  close(): void;
}

const cleanups: (() => Promise<void>)[] = [];
after(async () => {
  for (const cleanup of cleanups) await cleanup();
});

/** An empty database on the server at `url`, dropped after the file's tests. */
export async function realDatabase(url: string): Promise<string> {
  const { default: pg } = await import('pg');
  const name = `oa_test_${randomBytes(8).toString('hex')}`;
  const admin = async (sql: string): Promise<void> => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(sql).finally(() => client.end());
  };
  await admin(`CREATE DATABASE ${name}`);
  cleanups.push(() => admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`));
  const own = new URL(url);
  own.pathname = `/${name}`;
  return own.href;
}

/** One PGlite holds a database for each path: a schema each, chosen before every statement. */
let shared: Promise<PGlite> | null = null;
let schemas = 0;
/** One statement or transaction at a time (PGlite's own lock is taken by each of its calls, so it cannot hold several). */
let queue: Promise<unknown> = Promise.resolve();
const parsers = Object.fromEntries([...NUMBER_TYPES, BOOLEAN_TYPE, 114, 3802].map((type) => [type, (text: string) => fromPostgres(type, text)]));

async function inProcess(): Promise<SqlDriver> {
  if (!shared) {
    shared = PGlite.create({ parsers });
    cleanups.push(async () => (await shared)?.close());
  }
  const db = await shared;
  const schema = `s${schemas++}`;
  await db.exec(`CREATE SCHEMA ${schema}`);
  const run = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(async () => {
      await db.exec(`SET search_path = ${schema}`);
      return work();
    });
    queue = next.catch(() => undefined);
    return next;
  };
  const query = <T>(sql: string, params?: SqlValue[]) => run(() => db.query<T>(postgresSql(sql), toPostgres(params)));
  return {
    all: async <T>(sql: string, params?: SqlValue[]) => (await query<T>(sql, params)).rows,
    get: async <T>(sql: string, params?: SqlValue[]) => (await query<T>(sql, params)).rows[0],
    run: async (sql, params) => ({ changes: (await query(sql, params)).affectedRows ?? 0 }),
    batch: (statements: SqlStatement[]) =>
      run(async () => {
        await db.exec('BEGIN');
        try {
          for (const { sql, params } of statements) await db.query(postgresSql(sql), toPostgres(params));
          await db.exec('COMMIT');
        } catch (error) {
          await db.exec('ROLLBACK');
          throw error;
        }
      }),
  };
}

/** A database of its own on the server, and the driver of those who have it open now. */
interface OnServer {
  url: Promise<string>;
  driver: Promise<PostgresDriver> | null;
  users: number;
}

/** With few connections, which end when the last one closes it: a server takes 100 as it comes, and many files run at once. */
function onServer(base: OnServer): Promise<PostgresDriver> {
  base.users++;
  return (base.driver ??= base.url.then((url) => {
    const driver = openPostgres(parseDatabaseEnv({ OA_DATABASE_URL: url })!, { readers: 2 });
    cleanups.unshift(() => driver.close());
    return driver;
  }));
}

const servers = new Map<string, OnServer>();
const opened = new Map<string, Promise<SqlDriver>>();

/** The database of `path`, made on first use (the seam is asynchronous, `openSqlite` is not); `:memory:` is a new one each time. */
export function openSqlite(path: string): SqliteDriver {
  const server = process.env.OA_TEST_DATABASE_URL;
  const kept = path !== ':memory:';
  let made: Promise<SqlDriver>;
  let close = (): void => undefined; // In this process, the file's tests share one Postgres, which ends after them.
  if (server) {
    const base = (kept ? servers.get(path) : undefined) ?? { url: realDatabase(server), driver: null, users: 0 };
    if (kept) servers.set(path, base);
    const driver = onServer(base);
    made = driver;
    close = () => {
      close = () => undefined;
      if (--base.users > 0) return;
      base.driver = null;
      void driver.then((one) => one.close()).catch(() => undefined);
    };
  } else {
    made = (kept ? opened.get(path) : undefined) ?? inProcess();
    if (kept) opened.set(path, made);
  }
  return {
    db: { exec: () => undefined },
    all: async <T>(sql: string, params?: SqlValue[]) => (await made).all<T>(sql, params),
    get: async <T>(sql: string, params?: SqlValue[]) => (await made).get<T>(sql, params),
    run: async (sql, params) => (await made).run(sql, params),
    batch: async (statements) => (await made).batch(statements),
    close: () => close(),
  };
}
