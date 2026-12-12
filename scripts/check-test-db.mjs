// Stops the API tests from running against a database that is not a test database.
// The tests delete every account and listing in the database they connect to, so the
// database name must end in "_test" (for example arcway_test). Run before `test:api`.
const url = process.env.DATABASE_URL;

if (!url) {
  console.error("DATABASE_URL is not set. Point it at a disposable test database, such as arcway_test.");
  process.exit(1);
}

let name;
try {
  name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
} catch {
  console.error("DATABASE_URL is not a valid connection string.");
  process.exit(1);
}

if (!name.endsWith("_test")) {
  console.error(
    `Refusing to run the API tests: database "${name}" does not end in "_test". ` +
      "The tests delete all users and listings in that database. Use a test database such as arcway_test.",
  );
  process.exit(1);
}
