import { createApp } from "./app.js";
import { createPool } from "./db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set. Point it at a PostgreSQL database and run `pnpm db:migrate` first.");
  process.exit(1);
}

const isProduction = process.env.NODE_ENV === "production";
const appOrigin = process.env.APP_ORIGIN ?? "http://localhost:8443";
const port = Number(process.env.API_PORT ?? 4000);

const pool = createPool(databaseUrl);
const app = createApp({ pool, appOrigin, isProduction });

app.listen(port, () => {
  console.log(`Arcway API listening on http://localhost:${port}`);
});
