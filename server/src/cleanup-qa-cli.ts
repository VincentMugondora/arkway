import { createPool } from "./db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

const apply = process.argv.includes("--apply");
const pool = createPool(databaseUrl);

try {
  const { rows } = await pool.query<{ id: string; email: string; role: string }>(
    `SELECT id, email, role
       FROM users
      WHERE email LIKE 'qa-emp-%@example.com'
         OR email LIKE 'qa-pro-%@example.com'
      ORDER BY created_at ASC`,
  );

  if (rows.length === 0) {
    console.log("No QA test accounts found.");
    process.exit(0);
  }

  console.log(`Found ${rows.length} QA test account(s):`);
  for (const row of rows) {
    console.log(` - [${row.role}] ${row.email}`);
  }

  if (!apply) {
    console.log("Dry run only. Re-run with `-- --apply` to permanently remove them.");
    process.exit(0);
  }

  const ids = rows.map((r) => r.id);
  await pool.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [ids]);
  console.log(`Deleted ${rows.length} QA test account(s) and their cascaded records.`);
} finally {
  await pool.end();
}
