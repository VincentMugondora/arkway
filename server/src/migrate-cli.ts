import { createPool, migrate } from "./db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const ran = await migrate(pool);
  console.log(ran.length ? `Applied ${ran.length} migration(s).` : "Database is up to date.");
} finally {
  await pool.end();
}
