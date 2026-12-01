import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

/**
 * Boots an in-process Postgres (PGlite), adds a minimal stand-in for the parts of Supabase
 * the migrations depend on (auth.users, auth.uid(), the anon/authenticated/service_role
 * roles), then applies every file in supabase/migrations in order.
 * This lets RLS tests run in CI and locally without Docker.
 */

const SUPABASE_SHIM = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    phone text,
    raw_app_meta_data jsonb not null default '{}'::jsonb,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  -- Same definition Supabase uses.
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;

  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

const MIGRATIONS_DIR = path.resolve(__dirname, "../../supabase/migrations");

export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_SHIM);
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
  return db;
}

export type DbRole = "anon" | "authenticated" | "service_role";

/**
 * Runs `fn` as a given database role and user (like a request through Supabase's API),
 * inside a transaction that is always rolled back so tests do not affect each other.
 */
export async function as<T>(
  db: PGlite,
  who: { role: DbRole; userId?: string },
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  const rollback = new Error("__rollback__");
  try {
    await db.transaction(async (tx) => {
      const claims = JSON.stringify(who.userId ? { sub: who.userId, role: who.role } : { role: who.role });
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      await tx.exec(`set local role ${who.role}`);
      result = await fn(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result as T;
}

/** Like `as`, but commits (used by rate-limit tests that need state across calls). */
export async function asCommitted<T>(
  db: PGlite,
  who: { role: DbRole; userId?: string },
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify(who.userId ? { sub: who.userId, role: who.role } : { role: who.role });
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await tx.exec(`set local role ${who.role}`);
    return fn(tx);
  });
}
