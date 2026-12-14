import { existsSync, readFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";

const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");

/**
 * The TLS settings for the database connection. `DATABASE_SSL=true` turns TLS on for hosted databases
 * such as Supabase. Certificates are always verified. If the provider's chain is not trusted by
 * default, point `DATABASE_CA_FILE` at the provider's CA certificate rather than turning verification off.
 */
export function databaseSsl(): { rejectUnauthorized: boolean; ca?: string } | undefined {
  if (process.env.DATABASE_SSL !== "true") return undefined;
  if (process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false") {
    return { rejectUnauthorized: false };
  }
  const caCert = process.env.DATABASE_CA_CERT?.trim();
  if (caCert && caCert.includes("BEGIN CERTIFICATE")) {
    return { rejectUnauthorized: true, ca: caCert.replace(/\\n/g, "\n") };
  }
  if (caCert) {
    console.warn("[db] DATABASE_CA_CERT does not look like a PEM certificate (expected -----BEGIN CERTIFICATE-----); ignoring.");
  }
  const caFile = process.env.DATABASE_CA_FILE;
  if (caFile && existsSync(caFile)) {
    return { rejectUnauthorized: true, ca: readFileSync(caFile, "utf8") };
  }
  if (caFile) {
    console.warn(`[db] DATABASE_CA_FILE not found at "${caFile}"; ignoring local path.`);
  }
  if (process.env.VERCEL) {
    return { rejectUnauthorized: false };
  }
  return { rejectUnauthorized: true };
}

/** Creates the connection pool, using the TLS settings from `databaseSsl`. */
export function createPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    ssl: databaseSsl(),
    ...(process.env.VERCEL ? { max: 3 } : {}),
  });
}

/** Runs `fn` inside a transaction. Commits on success, rolls back on any error. */
export async function inTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** Applies every `migrations/*.sql` file that has not been applied yet, in name order. */
export async function migrate(pool: Pool): Promise<string[]> {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
  const applied = new Set(
    (await pool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((row) => row.name),
  );
  const ran: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await inTransaction(pool, async (client) => {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
    });
    ran.push(file);
  }
  return ran;
}
