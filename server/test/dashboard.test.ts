import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the dashboard tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run dashboard tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const PASSWORD = "dashboard-test-pass-1";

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
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: cookiePair };
}

async function registerEmployer(email: string): Promise<string> {
  const result = await call("POST", "/api/auth/register", {
    fullName: "Hiring Manager",
    email,
    password: PASSWORD,
    role: "employer",
    organisation: {
      name: "Dashboard Test Co",
      industry: "Technology",
      size: "11–50 people",
      location: "Harare, Zimbabwe",
      accountType: "Company hiring team",
    },
  });
  assert.equal(result.status, 201);
  return result.cookie!;
}

async function registerProfessional(email: string): Promise<string> {
  const result = await call("POST", "/api/auth/register", {
    fullName: "Job Seeker",
    email,
    password: PASSWORD,
    role: "professional",
  });
  assert.equal(result.status, 201);
  return result.cookie!;
}

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  await pool.query("TRUNCATE outbound_emails, auth_tokens, sessions, users RESTART IDENTITY CASCADE");
  await pool.query("TRUNCATE external_jobs");
  server = createApp({ pool, appOrigin: "http://localhost:8443", isProduction: false }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await pool.query("TRUNCATE external_jobs");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("professional dashboard", () => {
  let professionalCookie: string;
  let employerCookie: string;

  it("needs a professional session", async () => {
    assert.equal((await call("GET", "/api/dashboard")).status, 401);
    employerCookie = await registerEmployer("dash-employer@example.com");
    assert.equal((await call("GET", "/api/dashboard", undefined, employerCookie)).status, 403);
  });

  it("shows an empty profile and no listings for a new professional", async () => {
    professionalCookie = await registerProfessional("dash-pro@example.com");
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, {
      profile: {
        completed: false,
        filled: 0,
        total: 11,
        percent: 0,
        missingRequired: ["profession", "location", "experienceLevel"],
      },
      openJobs: 0,
      newJobsThisWeek: 0,
      applications: { total: 0, newThisWeek: 0, pipeline: { submitted: 0, review: 0, interview: 0 } },
      cvs: { total: 0, latest: null },
    });
  });

  it("counts the professional's own applications", async () => {
    const { rows } = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [
      "dash-pro@example.com",
    ]);
    const userId = rows[0].id;
    // Two applications from this week and one from a month ago; another user's application is not counted.
    await pool.query(
      `INSERT INTO applications (user_id, job_id, job_title, company, source, method, status, applied_at)
       VALUES ($1, 101, 'Product Designer', 'Acme', 'Arcway employer', 'Direct', 'Submitted', now()),
              ($1, 102, 'UX Designer', 'Beta', 'Remotive', 'External', 'Interview', now() - interval '1 day'),
              ($1, 103, 'Old Role', 'Gamma', 'Arcway employer', 'Direct', 'Submitted', now() - interval '30 days')`,
      [userId],
    );
    await registerProfessional("dash-other@example.com");
    await pool.query(
      `INSERT INTO applications (user_id, job_id, job_title, company, source, method, status)
       SELECT id, 104, 'Not mine', 'Delta', 'Arcway employer', 'Direct', 'Submitted'
         FROM users WHERE email = 'dash-other@example.com'`,
    );
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.applications, {
      total: 3,
      newThisWeek: 2,
      pipeline: { submitted: 2, review: 0, interview: 1 },
    });
  });

  it("counts the professional's CVs and names the most recently updated one", async () => {
    const created = await call(
      "POST",
      "/api/cvs",
      {
        name: "Dashboard CV",
        target: "Product Designer",
        content: {
          template: "Editorial clean",
          personal: { fullName: "Job Seeker", headline: "", location: "", email: "", website: "" },
          summary: "",
          experience: [],
          education: [],
          skills: [],
        },
      },
      professionalCookie,
    );
    assert.equal(created.status, 201);
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.body.cvs.total, 1);
    assert.equal(result.body.cvs.latest.name, "Dashboard CV");
    assert.equal(result.body.cvs.latest.id, created.body.cv.id);
    assert.match(result.body.cvs.latest.updated, /^\d{4}-\d{2}-\d{2}T/);
  });

  it("counts a newly published listing", async () => {
    const published = await call(
      "POST",
      "/api/employer/jobs",
      {
        title: "Product Designer",
        description: "Design clear products for customers across the region.",
        location: "Harare, Zimbabwe",
        workMode: "Hybrid",
        employmentType: "Full-time",
        category: "Product and UI/UX Design",
        experienceLevel: "Mid-level",
        skills: ["Figma"],
        deadline: null,
      },
      employerCookie,
    );
    assert.equal(published.status, 201);
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.body.openJobs, 1);
    assert.equal(result.body.newJobsThisWeek, 1);
  });

  it("reflects onboarding answers as they are saved", async () => {
    const saved = await call(
      "PUT",
      "/api/onboarding",
      { step: 1, data: { profession: "Product designer", location: "Harare" } },
      professionalCookie,
    );
    assert.equal(saved.status, 200);
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.body.profile.filled, 2);
    assert.equal(result.body.profile.percent, 18);
    assert.deepEqual(result.body.profile.missingRequired, ["experienceLevel"]);
    assert.equal(result.body.profile.completed, false);
  });

  it("marks the profile complete once onboarding is finished", async () => {
    const finished = await call(
      "POST",
      "/api/onboarding/complete",
      {
        data: {
          profession: "Product designer",
          location: "Harare",
          experienceLevel: "Mid-level",
          industry: "Technology",
        },
      },
      professionalCookie,
    );
    assert.equal(finished.status, 200);
    const result = await call("GET", "/api/dashboard", undefined, professionalCookie);
    assert.equal(result.body.profile.completed, true);
    assert.equal(result.body.profile.filled, 4);
    assert.equal(result.body.profile.percent, 36);
    assert.deepEqual(result.body.profile.missingRequired, []);
  });
});
