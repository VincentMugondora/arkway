import { createPool } from "./db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const target = process.argv[2]?.trim();
const status = (process.argv[3]?.trim() || "verified").toLowerCase();
const allowed = ["verified", "pending", "unverified"];

if (!target || !allowed.includes(status)) {
  console.error("Usage: npm run org:verify -- <owner-email-or-org-name> [verified|pending|unverified]");
  process.exit(1);
}

const pool = createPool(databaseUrl);
try {
  const { rows } = await pool.query<{
    id: string;
    name: string;
    email: string;
    verification_status: string;
  }>(
    `UPDATE organisations o
        SET verification_status = $2
       FROM users u
      WHERE o.owner_id = u.id
        AND (lower(u.email) = lower($1) OR lower(o.name) = lower($1))
      RETURNING o.id, o.name, u.email, o.verification_status`,
    [target, status],
  );
  if (rows.length === 0) {
    console.error(`No organisation matched "${target}".`);
    process.exit(1);
  }
  for (const row of rows) {
    console.log(`Updated "${row.name}" (${row.email}) -> verification_status=${row.verification_status}`);
  }
} finally {
  await pool.end();
}
