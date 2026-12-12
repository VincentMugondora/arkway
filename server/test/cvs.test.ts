import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the CV tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run CV tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const PASSWORD = "cvs-test-pass-1";

interface Result {
  status: number;
  body: any;
  cookie?: string;
}

async function call(method: string, path: string, cookie?: string): Promise<Result> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  const response = await fetch(base + path, { method, headers });
  const setCookie = response.headers.get("set-cookie");
  const cookiePair = setCookie?.match(/arcway_session=[^;]*/)?.[0];
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: cookiePair };
}

async function register(email: string, role: "professional" | "employer"): Promise<{ cookie: string; id: string }> {
  const body: Record<string, unknown> = {
    fullName: role === "employer" ? "Hiring Manager" : "CV Owner",
    email,
    password: PASSWORD,
    role,
  };
  if (role === "employer") {
    body.organisation = {
      name: "CV Test Co",
      industry: "Technology",
      size: "11–50 people",
      location: "Harare, Zimbabwe",
      accountType: "Company hiring team",
    };
  }
  const response = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie")?.match(/arcway_session=[^;]*/)?.[0];
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
  return { cookie: cookie!, id: rows[0].id };
}

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  await pool.query("TRUNCATE outbound_emails, auth_tokens, sessions, users RESTART IDENTITY CASCADE");
  server = createApp({ pool, appOrigin: "http://localhost:8443", isProduction: false }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("CV list", () => {
  it("needs a professional session", async () => {
    assert.equal((await call("GET", "/api/cvs")).status, 401);
    const employer = await register("cv-employer@example.com", "employer");
    assert.equal((await call("GET", "/api/cvs", employer.cookie)).status, 403);
  });

  it("is empty for a new professional", async () => {
    const owner = await register("cv-owner@example.com", "professional");
    const result = await call("GET", "/api/cvs", owner.cookie);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { cvs: [] });
  });

  it("returns only the signed-in professional's CVs, most recent first", async () => {
    const owner = await register("cv-first@example.com", "professional");
    const other = await register("cv-second@example.com", "professional");
    await pool.query(
      `INSERT INTO cvs (user_id, name, target, kind, status, version, updated_at) VALUES
         ($1, 'Older CV', 'Product Designer', 'Original', 'Primary', 1, now() - interval '2 days'),
         ($1, 'Newer CV', 'Senior Product Designer', 'Tailored', 'Ready', 2, now()),
         ($2, 'Not yours', 'Accountant', 'General', 'Draft', 1, now())`,
      [owner.id, other.id],
    );
    const result = await call("GET", "/api/cvs", owner.cookie);
    assert.equal(result.status, 200);
    assert.deepEqual(
      result.body.cvs.map((cv: { name: string }) => cv.name),
      ["Newer CV", "Older CV"],
    );
    const [first] = result.body.cvs;
    assert.equal(typeof first.id, "number");
    assert.equal(first.target, "Senior Product Designer");
    assert.equal(first.kind, "Tailored");
    assert.equal(first.status, "Ready");
    assert.equal(first.version, 2);
    assert.match(first.updated, /^\d{4}-\d{2}-\d{2}T/);
  });
});
