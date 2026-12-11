import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";
import type { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the auth tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run auth tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const PASSWORD = "correct-horse-battery";

const ORGANISATION = {
  name: "Acme Trading",
  industry: "Professional services",
  size: "1–10 people",
  location: "Harare, Zimbabwe",
  website: "",
  accountType: "Company hiring team",
};

interface Result {
  status: number;
  body: any;
  cookie?: string;
}

async function call(method: string, path: string, body?: unknown, cookie?: string): Promise<Result> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get("set-cookie");
  const cookiePair = setCookie?.match(/arcway_session=[^;]*/)?.[0];
  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    cookie: cookiePair,
  };
}

/** Pulls the latest token for a given purpose out of the dev outbox. */
async function latestToken(to: string, kind: "verify" | "reset"): Promise<string> {
  const { rows } = await pool.query<{ body: string }>(
    "SELECT body FROM outbound_emails WHERE to_address = $1 ORDER BY id DESC",
    [to],
  );
  for (const row of rows) {
    const match = row.body.match(new RegExp(`[?&]${kind === "verify" ? "verify" : "reset"}=([A-Za-z0-9_-]+)`));
    if (match) return match[1];
  }
  throw new Error(`No ${kind} email found for ${to}`);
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

describe("registration", () => {
  it("creates a professional account, signs them in and sends a verification email", async () => {
    const result = await call("POST", "/api/auth/register", {
      fullName: "Farai Moyo",
      email: "Farai@Example.com ",
      password: PASSWORD,
      role: "professional",
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.user.email, "farai@example.com");
    assert.equal(result.body.user.role, "professional");
    assert.equal(result.body.user.emailVerified, false);
    assert.ok(result.cookie?.startsWith("arcway_session="), "session cookie is set");

    const me = await call("GET", "/api/auth/me", undefined, result.cookie);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.fullName, "Farai Moyo");

    await latestToken("farai@example.com", "verify");
  });

  it("stores passwords as bcrypt hashes, not plain text", async () => {
    const { rows } = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE lower(email) = 'farai@example.com'",
    );
    assert.ok(rows[0].password_hash.startsWith("$2"));
    assert.notEqual(rows[0].password_hash, PASSWORD);
  });

  it("rejects a duplicate email, ignoring case", async () => {
    const result = await call("POST", "/api/auth/register", {
      fullName: "Another Person",
      email: "FARAI@example.com",
      password: PASSWORD,
      role: "employer",
      organisation: ORGANISATION,
    });
    assert.equal(result.status, 409);
  });

  it("rejects a short password and an unknown role", async () => {
    const short = await call("POST", "/api/auth/register", {
      fullName: "Short Pass",
      email: "short@example.com",
      password: "abc",
      role: "professional",
    });
    assert.equal(short.status, 400);

    const badRole = await call("POST", "/api/auth/register", {
      fullName: "Bad Role",
      email: "badrole@example.com",
      password: PASSWORD,
      role: "admin",
    });
    assert.equal(badRole.status, 400);
  });

  it("creates an employer account", async () => {
    const result = await call("POST", "/api/auth/register", {
      fullName: "Tendai Ncube",
      email: "hr@acme.example",
      password: PASSWORD,
      role: "employer",
      organisation: ORGANISATION,
    });
    assert.equal(result.status, 201);
    assert.equal(result.body.user.role, "employer");
  });
});

describe("sign in and sign out", () => {
  it("rejects a wrong password with a generic message", async () => {
    const result = await call("POST", "/api/auth/login", { email: "farai@example.com", password: "wrong-password" });
    assert.equal(result.status, 401);
    assert.equal(result.body.error, "Invalid email or password.");
  });

  it("gives the same generic message for an unknown email", async () => {
    const result = await call("POST", "/api/auth/login", { email: "nobody@example.com", password: PASSWORD });
    assert.equal(result.status, 401);
    assert.equal(result.body.error, "Invalid email or password.");
  });

  it("refuses sign-in when the account type does not match", async () => {
    const result = await call("POST", "/api/auth/login", {
      email: "farai@example.com",
      password: PASSWORD,
      role: "employer",
    });
    assert.equal(result.status, 403);
  });

  it("signs in with the matching account type and returns a session cookie", async () => {
    const result = await call("POST", "/api/auth/login", {
      email: "farai@example.com",
      password: PASSWORD,
      role: "professional",
    });
    assert.equal(result.status, 200);
    assert.equal(result.body.user.role, "professional");
    assert.ok(result.cookie);
  });

  it("returns 401 from /me without a session", async () => {
    const result = await call("GET", "/api/auth/me");
    assert.equal(result.status, 401);
  });

  it("ends the session on logout", async () => {
    const login = await call("POST", "/api/auth/login", { email: "farai@example.com", password: PASSWORD });
    const logout = await call("POST", "/api/auth/logout", undefined, login.cookie);
    assert.equal(logout.status, 200);
    const me = await call("GET", "/api/auth/me", undefined, login.cookie);
    assert.equal(me.status, 401);
  });

  it("locks sign-in for an email after repeated failures", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await call("POST", "/api/auth/login", { email: "lock@example.com", password: "wrong-password" });
    }
    const blocked = await call("POST", "/api/auth/login", { email: "lock@example.com", password: PASSWORD });
    assert.equal(blocked.status, 429);
  });
});

describe("email verification", () => {
  it("verifies the email with the emailed token, once only", async () => {
    const token = await latestToken("farai@example.com", "verify");
    const first = await call("POST", "/api/auth/verify-email", { token });
    assert.equal(first.status, 200);

    const again = await call("POST", "/api/auth/verify-email", { token });
    assert.equal(again.status, 400);

    const login = await call("POST", "/api/auth/login", { email: "farai@example.com", password: PASSWORD });
    assert.equal(login.body.user.emailVerified, true);
  });

  it("rejects a malformed token", async () => {
    const result = await call("POST", "/api/auth/verify-email", { token: "short" });
    assert.equal(result.status, 400);
  });
});

describe("password reset", () => {
  it("responds the same for unknown emails, and sends no email", async () => {
    const before = await pool.query("SELECT count(*)::int AS n FROM outbound_emails");
    const result = await call("POST", "/api/auth/forgot-password", { email: "ghost@example.com" });
    assert.equal(result.status, 200);
    const after = await pool.query("SELECT count(*)::int AS n FROM outbound_emails");
    assert.equal(after.rows[0].n, before.rows[0].n);
  });

  it("resets the password with the emailed token and signs out old sessions", async () => {
    const login = await call("POST", "/api/auth/login", { email: "farai@example.com", password: PASSWORD });
    const oldCookie = login.cookie;

    const request = await call("POST", "/api/auth/forgot-password", { email: "farai@example.com" });
    assert.equal(request.status, 200);
    const token = await latestToken("farai@example.com", "reset");

    const newPassword = "a-brand-new-password";
    const reset = await call("POST", "/api/auth/reset-password", { token, password: newPassword });
    assert.equal(reset.status, 200);

    const oldPasswordLogin = await call("POST", "/api/auth/login", { email: "farai@example.com", password: PASSWORD });
    assert.equal(oldPasswordLogin.status, 401);

    const newPasswordLogin = await call("POST", "/api/auth/login", {
      email: "farai@example.com",
      password: newPassword,
    });
    assert.equal(newPasswordLogin.status, 200);

    const stale = await call("GET", "/api/auth/me", undefined, oldCookie);
    assert.equal(stale.status, 401);
  });

  it("does not accept a reset token twice", async () => {
    const token = await latestToken("farai@example.com", "reset");
    const again = await call("POST", "/api/auth/reset-password", { token, password: "yet-another-password" });
    assert.equal(again.status, 400);
  });
});

describe("role-based access", () => {
  it("refuses unauthenticated requests to workspace routes", async () => {
    const result = await call("GET", "/api/professional/status");
    assert.equal(result.status, 401);
  });

  it("lets a professional into the professional workspace only", async () => {
    const login = await call("POST", "/api/auth/login", {
      email: "farai@example.com",
      password: "a-brand-new-password",
    });
    const own = await call("GET", "/api/professional/status", undefined, login.cookie);
    assert.equal(own.status, 200);
    const other = await call("GET", "/api/employer/status", undefined, login.cookie);
    assert.equal(other.status, 403);
  });

  it("lets an employer into the employer workspace only", async () => {
    const login = await call("POST", "/api/auth/login", { email: "hr@acme.example", password: PASSWORD });
    const own = await call("GET", "/api/employer/status", undefined, login.cookie);
    assert.equal(own.status, 200);
    const other = await call("GET", "/api/professional/status", undefined, login.cookie);
    assert.equal(other.status, 403);
  });
});
