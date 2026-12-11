import { createPool } from "./db.js";
import { syncExternalJobs } from "./external-jobs.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const reports = await syncExternalJobs(pool);
  for (const report of reports) {
    if (report.ok) {
      console.log(`${report.source}: imported ${report.imported}, closed ${report.closed}.`);
    } else if (report.skipped) {
      console.log(`${report.source}: not set up, skipped (${report.error}).`);
    } else {
      console.log(`${report.source}: failed (${report.error}). Existing listings were kept.`);
    }
  }
  if (reports.some((report) => !report.ok && !report.skipped)) process.exitCode = 1;
} finally {
  await pool.end();
}
