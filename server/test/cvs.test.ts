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

async function call(method: string, path: string, cookie?: string, payload?: unknown): Promise<Result> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (payload !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(base + path, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const setCookie = response.headers.get("set-cookie");
  const cookiePair = setCookie?.match(/arcway_session=[^;]*/)?.[0];
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: cookiePair };
}

function sampleContent() {
  return {
    template: "Modern minimal",
    personal: {
      fullName: "Farai Moyo",
      headline: "Product Designer",
      location: "Harare, Zimbabwe",
      email: "farai@example.com",
      website: "portfolio.example",
    },
    summary: "Product designer creating clear digital products.",
    experience: [
      {
        role: "Senior Product Designer",
        employer: "Northstar Digital",
        start: "2022",
        end: "Present",
        description: "Led discovery for financial products.",
      },
    ],
    education: [{ qualification: "BSc Information Systems", institution: "Midlands State University", year: "2019" }],
    skills: ["Product design", "Figma"],
  };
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

describe("CV create, read and update", () => {
  it("saves a new CV with its content and returns it", async () => {
    const owner = await register("cv-create@example.com", "professional");
    const created = await call("POST", "/api/cvs", owner.cookie, {
      name: "Product Designer CV",
      target: "Product Designer",
      content: sampleContent(),
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.cv.name, "Product Designer CV");
    assert.equal(created.body.cv.kind, "Original");
    assert.equal(created.body.cv.status, "Draft");
    assert.deepEqual(created.body.cv.content, sampleContent());

    const read = await call("GET", `/api/cvs/${created.body.cv.id}`, owner.cookie);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.cv.content, sampleContent());
  });

  it("refuses a CV without a name", async () => {
    const owner = await register("cv-noname@example.com", "professional");
    const result = await call("POST", "/api/cvs", owner.cookie, { target: "Designer", content: sampleContent() });
    assert.equal(result.status, 400);
  });

  it("refuses invalid content", async () => {
    const owner = await register("cv-badcontent@example.com", "professional");
    const badTemplate = { ...sampleContent(), template: "Neon" };
    assert.equal(
      (await call("POST", "/api/cvs", owner.cookie, { name: "A", content: badTemplate })).status,
      400,
    );
    const tooManySkills = { ...sampleContent(), skills: Array.from({ length: 41 }, (_, i) => `Skill ${i}`) };
    assert.equal(
      (await call("POST", "/api/cvs", owner.cookie, { name: "A", content: tooManySkills })).status,
      400,
    );
  });

  it("updates content and name, and keeps what was not sent", async () => {
    const owner = await register("cv-update@example.com", "professional");
    const created = await call("POST", "/api/cvs", owner.cookie, { name: "Draft", content: sampleContent() });
    const id = created.body.cv.id;

    const updated = await call("PUT", `/api/cvs/${id}`, owner.cookie, {
      name: "Final CV",
      content: { ...sampleContent(), summary: "Changed summary." },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.cv.name, "Final CV");
    assert.equal(updated.body.cv.target, "");
    assert.equal(updated.body.cv.content.summary, "Changed summary.");

    const renamed = await call("PUT", `/api/cvs/${id}`, owner.cookie, { target: "Lead Designer" });
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.cv.name, "Final CV");
    assert.equal(renamed.body.cv.target, "Lead Designer");
    assert.equal(renamed.body.cv.content.summary, "Changed summary.");
  });

  it("refuses a blank name on update", async () => {
    const owner = await register("cv-blankname@example.com", "professional");
    const created = await call("POST", "/api/cvs", owner.cookie, { name: "Keep", content: sampleContent() });
    const result = await call("PUT", `/api/cvs/${created.body.cv.id}`, owner.cookie, { name: "   " });
    assert.equal(result.status, 400);
  });

  it("will not show or change another professional's CV", async () => {
    const owner = await register("cv-private-owner@example.com", "professional");
    const stranger = await register("cv-private-other@example.com", "professional");
    const created = await call("POST", "/api/cvs", owner.cookie, { name: "Private", content: sampleContent() });
    const id = created.body.cv.id;

    assert.equal((await call("GET", `/api/cvs/${id}`, stranger.cookie)).status, 404);
    assert.equal((await call("PUT", `/api/cvs/${id}`, stranger.cookie, { name: "Hijacked" })).status, 404);
    const stillOwned = await call("GET", `/api/cvs/${id}`, owner.cookie);
    assert.equal(stillOwned.body.cv.name, "Private");
  });

  it("returns 404 for an id that is not a CV", async () => {
    const owner = await register("cv-missing@example.com", "professional");
    assert.equal((await call("GET", "/api/cvs/999999", owner.cookie)).status, 404);
    assert.equal((await call("GET", "/api/cvs/abc", owner.cookie)).status, 404);
  });
});
