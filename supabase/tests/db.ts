import { PGlite } from '@electric-sql/pglite'
import { postgis } from '@electric-sql/pglite-postgis'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const here = import.meta.dirname
const migrationsDir = join(here, '..', 'migrations')

/** The migration files, in the order Supabase applies them. */
export function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

/**
 * PGlite has none of these extensions to install. pgmq is plain SQL written to run without
 * one: the migration's `create extension` runs the same version's SQL instead. pg_net and
 * pg_cron talk to the outside world; supabase-stub.sql records their calls instead.
 */
function withPgmq(sql: string): string {
  return sql
    .replace(/create extension if not exists pgmq;/i, () => readFileSync(join(here, 'vendor', 'pgmq-1.5.1.sql'), 'utf8'))
    .replace(/create extension if not exists (pg_net|pg_cron)[^;]*;/gi, '')
}

/**
 * A fresh database with Supabase's auth schema and roles (supabase-stub.sql)
 * and every migration applied, as `supabase db reset` would leave it; with `before`, only the earlier ones.
 */
export async function createDb(options: { before?: string } = {}): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { postgis } })
  await db.exec(readFileSync(join(here, 'supabase-stub.sql'), 'utf8'))
  for (const file of migrationFiles().filter((name) => !options.before || name < options.before)) await applyMigration(db, file)
  return db
}

/** Applies one migration file, e.g. the one under test on a database made with `createDb({ before })`. */
export async function applyMigration(db: PGlite, file: string): Promise<void> {
  try {
    await db.exec(withPgmq(readFileSync(join(migrationsDir, file), 'utf8')))
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`)
  }
}

/** Runs `sql` as an API role, signed in as `userId` when given, and goes back to postgres. */
export async function asRole<T>(db: PGlite, role: 'anon' | 'authenticated' | 'service_role', userId: string | null, sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({ role, ...(userId && { sub: userId }) })
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    await tx.exec(`set local role ${role}`)
    return tx.query<T>(sql, params)
  })
}

/** The message of the error `run` throws, or null if it succeeds. */
export async function errorOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run()
    return null
  } catch (error) {
    return (error as Error).message
  }
}
