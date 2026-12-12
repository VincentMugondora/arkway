import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the application tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run application tests with NODE_ENV=production.");
}

const EXTERNAL_ID_OFFSET = 1_000_000_000;
const PASSWORD = "applications-test-pass-1";

let pool: Pool;
let server: Server;
let base: string;
let employerJobId: number;
let closedJobId: number;
let externalId: number;

interface Result {
  status: number;
  body: any;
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
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

/** Signs up a user and returns their session cookie and id. */
async function register(email: string, role: "professional" | "employer"): Promise<{ cookie: string; id: string }> {
  const body: Record<string, unknown> = {
    fullName: role === "employer" ? "Hiring Manager" : "Applicant",
    email,
    password: PASSWORD,
    role,
  };
  if (role === "employer") {
    body.organisation = {
      name: "Northstar Digital",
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

/** Makes a CV for a professional and returns its id. */
async function makeCv(cookie: string, name: string): Promise<number> {
  const result = await call("POST", "/api/cvs", cookie, {
    name,
    target: "Product Designer",
    content: {
      template: "Editorial clean",
      personal: { fullName: "Applicant", headline: "", location: "", email: "", website: "" },
      summary: "",
      experience: [],
      education: [],
      skills: [],
    },
  });
  assert.equal(result.status, 201);
  return result.body.cv.id;
}

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  await pool.query("TRUNCATE outbound_emails, auth_tokens, sessions, users RESTART IDENTITY CASCADE");
  await pool.query("TRUNCATE external_jobs, jobs");
  server = createApp({ pool, appOrigin: "http://localhost:8443", isProduction: false }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;

  // An employer with two jobs (one closed) and one imported listing.
  const employer = await register("apply-employer@example.com", "employer");
  const org = await pool.query<{ id: string }>("SELECT id FROM organisations WHERE owner_id = $1", [employer.id]);
  const jobDetails = `
    INSERT INTO jobs (organisation_id, title, description, location, work_mode, employment_type,
                      category, experience_level, status)
    VALUES ($1, $2, 'Design the product experience for customers across the region.', 'Harare, Zimbabwe',
            'Hybrid', 'Full-time', 'Product and UI/UX Design', 'Senior', $3)
    RETURNING id`;
  employerJobId = Number(
    (await pool.query<{ id: string }>(jobDetails, [org.rows[0].id, "Senior Product Designer", "Active"])).rows[0].id,
  );
  closedJobId = Number(
    (await pool.query<{ id: string }>(jobDetails, [org.rows[0].id, "Old Role", "Closed"])).rows[0].id,
  );
  externalId = Number(
    (
      await pool.query<{ id: string }>(
      `INSERT INTO external_jobs (source, external_id, title, company, location, employment_type, work_mode,
                                  category, experience_level, skills, description, apply_url, posted_at, status, last_seen_at)
       VALUES ('Remotive', 'ext-1', 'Digital Experience Designer', 'Acme Studio', 'Remote', 'Full-time', 'Remote',
               'Product and UI/UX Design', 'Senior', '{}', 'Design systems for a remote team.',
               'https://remotive.com/remote-jobs/design/ext-1', now(), 'Active', now())
       RETURNING id`,
        [],
      )
    ).rows[0].id,
  );
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("applications", () => {
  it("needs a professional session", async () => {
    assert.equal((await call("GET", "/api/applications")).status, 401);
    const employer = await register("apply-only-employer@example.com", "employer");
    assert.equal((await call("GET", "/api/applications", employer.cookie)).status, 403);
  });

  it("is empty for a new professional", async () => {
    const applicant = await register("apply-empty@example.com", "professional");
    const result = await call("GET", "/api/applications", applicant.cookie);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { applications: [] });
  });

  it("records a direct application with the CV version used", async () => {
    const applicant = await register("apply-direct@example.com", "professional");
    const cvId = await makeCv(applicant.cookie, "Product Designer CV");
    const created = await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId });
    assert.equal(created.status, 201);
    assert.equal(created.body.application.title, "Senior Product Designer");
    assert.equal(created.body.application.company, "Northstar Digital");
    assert.equal(created.body.application.method, "Direct");
    assert.equal(created.body.application.cv, "Product Designer CV · v1");
    assert.equal(created.body.application.status, "Submitted");

    const listed = await call("GET", "/api/applications", applicant.cookie);
    assert.equal(listed.body.applications.length, 1);
    assert.equal(listed.body.applications[0].jobId, employerJobId);
  });

  it("refuses a second application to the same job", async () => {
    const applicant = await register("apply-twice@example.com", "professional");
    const cvId = await makeCv(applicant.cookie, "CV");
    assert.equal((await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId })).status, 201);
    const again = await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId });
    assert.equal(again.status, 409);
  });

  it("needs a CV that belongs to the applicant for a direct application", async () => {
    const applicant = await register("apply-nocv@example.com", "professional");
    const other = await register("apply-othercv@example.com", "professional");
    const theirCv = await makeCv(other.cookie, "Not mine");
    assert.equal((await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId })).status, 400);
    assert.equal(
      (await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId: theirCv })).status,
      400,
    );
  });

  it("refuses a job that is no longer open", async () => {
    const applicant = await register("apply-closed@example.com", "professional");
    const cvId = await makeCv(applicant.cookie, "CV");
    const result = await call("POST", "/api/applications", applicant.cookie, { jobId: closedJobId, cvId });
    assert.equal(result.status, 404);
  });

  it("records an external referral without a CV, and lets the applicant update its status", async () => {
    const applicant = await register("apply-external@example.com", "professional");
    const created = await call("POST", "/api/applications", applicant.cookie, {
      jobId: EXTERNAL_ID_OFFSET + externalId,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.application.method, "External");
    assert.equal(created.body.application.source, "Remotive");
    assert.equal(created.body.application.cv, "");

    const id = created.body.application.id;
    const updated = await call("PATCH", `/api/applications/${id}`, applicant.cookie, {
      status: "Interview",
      note: "Panel on Friday.",
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.application.status, "Interview");
    assert.equal(updated.body.application.note, "Panel on Friday.");
  });

  it("does not let the applicant change the status of a direct application", async () => {
    const applicant = await register("apply-status@example.com", "professional");
    const cvId = await makeCv(applicant.cookie, "CV");
    const created = await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId });
    const id = created.body.application.id;
    assert.equal((await call("PATCH", `/api/applications/${id}`, applicant.cookie, { status: "Successful" })).status, 400);
    // A note can still be added to it.
    const noted = await call("PATCH", `/api/applications/${id}`, applicant.cookie, { note: "Followed up." });
    assert.equal(noted.status, 200);
    assert.equal(noted.body.application.status, "Submitted");
  });

  it("does not show or change another applicant's application", async () => {
    const owner = await register("apply-private-owner@example.com", "professional");
    const stranger = await register("apply-private-other@example.com", "professional");
    const cvId = await makeCv(owner.cookie, "CV");
    const created = await call("POST", "/api/applications", owner.cookie, { jobId: employerJobId, cvId });
    const id = created.body.application.id;

    const listed = await call("GET", "/api/applications", stranger.cookie);
    assert.deepEqual(listed.body, { applications: [] });
    assert.equal((await call("PATCH", `/api/applications/${id}`, stranger.cookie, { note: "Mine now" })).status, 404);
  });

  it("refuses an unknown status", async () => {
    const applicant = await register("apply-badstatus@example.com", "professional");
    const cvId = await makeCv(applicant.cookie, "CV");
    const created = await call("POST", "/api/applications", applicant.cookie, { jobId: employerJobId, cvId });
    const id = created.body.application.id;
    assert.equal((await call("PATCH", `/api/applications/${id}`, applicant.cookie, { status: "Hired" })).status, 400);
  });
});
