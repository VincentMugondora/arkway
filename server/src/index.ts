import { createApp } from "./app.js";
import { createPool } from "./db.js";
import { syncExternalJobs } from "./external-jobs.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set. Point it at a PostgreSQL database and run `pnpm db:migrate` first.");
  process.exit(1);
}

const isProduction = process.env.NODE_ENV === "production";
const appOrigin = process.env.APP_ORIGIN ?? "http://localhost:8443";
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);

if (isProduction) {
  if (!process.env.APP_ORIGIN || appOrigin.includes("localhost")) {
    console.warn("[startup] APP_ORIGIN is missing or points to localhost; email links will use:", appOrigin);
  }
  if (!process.env.RESEND_API_KEY) {
    console.warn("[startup] RESEND_API_KEY is not set; emails will be saved to outbound_emails instead of delivered.");
  }
  if (!process.env.GEMINI_API_KEY) {
    console.warn("[startup] GEMINI_API_KEY is not set; CV AI extraction and writing suggestions will be disabled.");
  }
}

const pool = createPool(databaseUrl);
const app = createApp({ pool, appOrigin, isProduction });

const syncMinutes = Number(process.env.JOB_SYNC_INTERVAL_MINUTES ?? 0);
if (Number.isFinite(syncMinutes) && syncMinutes >= 15) {
  let syncing = false;
  const runSync = async () => {
    if (syncing) return;
    syncing = true;
    try {
      const reports = await syncExternalJobs(pool);
      const imported = reports.reduce((sum, r) => sum + (r.ok ? r.imported : 0), 0);
      const closed = reports.reduce((sum, r) => sum + (r.ok ? r.closed : 0), 0);
      console.info(`[jobs:sync] imported=${imported} closed=${closed}`);
    } catch (err) {
      console.error("[jobs:sync] scheduled sync failed:", err);
    } finally {
      syncing = false;
    }
  };
  setInterval(() => void runSync(), syncMinutes * 60 * 1000).unref();
  console.info(`[jobs:sync] scheduled every ${syncMinutes} minutes`);
}

const server = app.listen(port, () => {
  console.log(`Arcway API listening on http://localhost:${port}`);
});

let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
