import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the job tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run job tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const PASSWORD = "jobs-test-pass-1";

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

const organisation = (name: string) => ({
  name,
  industry: "Technology",
  size: "11–50 people",
  location: "Harare, Zimbabwe",
  accountType: "Company hiring team",
});

async function registerEmployer(email: string, name: string): Promise<string> {
  const result = await call("POST", "/api/auth/register", {
    fullName: "Hiring Manager",
    email,
    password: PASSWORD,
    role: "employer",
    organisation: organisation(name),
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

const validJob = {
  title: "Senior Product Designer",
  description: "Lead the design of clear, trusted digital products for customers across Southern Africa.",
  location: "Harare, Zimbabwe",
  workMode: "Hybrid",
  employmentType: "Full-time",
  category: "Product and UI/UX Design",
  experienceLevel: "Senior",
  skills: ["Figma", "UX research"],
  deadline: "2030-07-31",
};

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

describe("job listings", () => {
  let employerCookie: string;
  let otherEmployerCookie: string;
  let professionalCookie: string;
  let jobId: number;

  before(async () => {
    employerCookie = await registerEmployer("hiring@northstar.example", "Northstar Digital");
    otherEmployerCookie = await registerEmployer("hiring@other.example", "Other Company");
    professionalCookie = await registerProfessional("seeker@example.com");
  });

  it("shows no listings before anything is posted", async () => {
    const result = await call("GET", "/api/jobs");
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.jobs, []);
  });

  it("lets only employers post, and refuses anonymous posts", async () => {
    const anonymous = await call("POST", "/api/employer/jobs", validJob);
    assert.equal(anonymous.status, 401);

    const professional = await call("POST", "/api/employer/jobs", validJob, professionalCookie);
    assert.equal(professional.status, 403);
  });

  it("refuses invalid postings", async () => {
    const badMode = await call("POST", "/api/employer/jobs", { ...validJob, workMode: "Underwater" }, employerCookie);
    assert.equal(badMode.status, 400);

    const impossibleDate = await call(
      "POST",
      "/api/employer/jobs",
      { ...validJob, deadline: "2030-02-31" },
      employerCookie,
    );
    assert.equal(impossibleDate.status, 400);

    const tooManySkills = await call(
      "POST",
      "/api/employer/jobs",
      { ...validJob, skills: Array.from({ length: 11 }, (_, index) => `skill ${index}`) },
      employerCookie,
    );
    assert.equal(tooManySkills.status, 400);
  });

  it("publishes a valid posting and lists it publicly with the company name", async () => {
    const created = await call("POST", "/api/employer/jobs", validJob, employerCookie);
    assert.equal(created.status, 201);
    jobId = created.body.id;

    const listed = await call("GET", "/api/jobs");
    assert.equal(listed.status, 200);
    assert.equal(listed.body.jobs.length, 1);
    const job = listed.body.jobs[0];
    assert.equal(job.id, jobId);
    assert.equal(job.title, "Senior Product Designer");
    assert.equal(job.company, "Northstar Digital");
    assert.equal(job.deadline, "2030-07-31");
    assert.deepEqual(job.skills, ["Figma", "UX research"]);
    assert.equal(job.status, "Active");
  });

  it("returns one active listing and 404 for unknown ones", async () => {
    const detail = await call("GET", `/api/jobs/${jobId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.job.company, "Northstar Digital");

    const unknown = await call("GET", "/api/jobs/999999");
    assert.equal(unknown.status, 404);

    const notNumeric = await call("GET", "/api/jobs/abc");
    assert.equal(notNumeric.status, 404);
  });

  it("does not let another organisation change a listing", async () => {
    const result = await call("PATCH", `/api/employer/jobs/${jobId}`, { status: "Closed" }, otherEmployerCookie);
    assert.equal(result.status, 404);
  });

  it("pauses a listing: hidden from the public, still shown to its employer", async () => {
    const paused = await call("PATCH", `/api/employer/jobs/${jobId}`, { status: "Paused" }, employerCookie);
    assert.equal(paused.status, 200);

    const listed = await call("GET", "/api/jobs");
    assert.equal(listed.body.jobs.length, 0);

    const hidden = await call("GET", `/api/jobs/${jobId}`);
    assert.equal(hidden.status, 404);

    const own = await call("GET", "/api/employer/jobs", undefined, employerCookie);
    assert.equal(own.status, 200);
    assert.equal(own.body.jobs.length, 1);
    assert.equal(own.body.jobs[0].status, "Paused");
  });

  it("reopens a listing and refuses unknown statuses", async () => {
    const bad = await call("PATCH", `/api/employer/jobs/${jobId}`, { status: "Deleted" }, employerCookie);
    assert.equal(bad.status, 400);

    const reopened = await call("PATCH", `/api/employer/jobs/${jobId}`, { status: "Active" }, employerCookie);
    assert.equal(reopened.status, 200);

    const listed = await call("GET", "/api/jobs");
    assert.equal(listed.body.jobs.length, 1);
  });

  it("only shows the employer its own listings", async () => {
    const other = await call("GET", "/api/employer/jobs", undefined, otherEmployerCookie);
    assert.equal(other.status, 200);
    assert.deepEqual(other.body.jobs, []);
  });
});

// Runs after the listing tests above, so its extra listing does not change their counts.
describe("job posting details", () => {
  let employerCookie: string;

  before(async () => {
    employerCookie = await registerEmployer("details@northstar.example", "Northstar Digital");
  });

  it("stores the salary range, positions and descriptive sections of a posting", async () => {
    const created = await call(
      "POST",
      "/api/employer/jobs",
      {
        ...validJob,
        title: "Product Lead",
        salaryMin: 900,
        salaryMax: 1400,
        positions: 2,
        responsibilities: "Lead discovery.\nPartner with engineering.",
        qualifications: "Portfolio of shipped products.",
        additionalInstructions: "Bring two case studies.",
      },
      employerCookie,
    );
    assert.equal(created.status, 201);

    const detail = await call("GET", `/api/jobs/${created.body.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.job.salaryMin, 900);
    assert.equal(detail.body.job.salaryMax, 1400);
    assert.equal(detail.body.job.positions, 2);
    assert.equal(detail.body.job.responsibilities, "Lead discovery.\nPartner with engineering.");
    assert.equal(detail.body.job.qualifications, "Portfolio of shipped products.");
    assert.equal(detail.body.job.additionalInstructions, "Bring two case studies.");
  });

  it("refuses a salary minimum above the maximum and an impossible number of positions", async () => {
    const reversed = await call(
      "POST",
      "/api/employer/jobs",
      { ...validJob, salaryMin: 2000, salaryMax: 1000 },
      employerCookie,
    );
    assert.equal(reversed.status, 400);

    const tooMany = await call("POST", "/api/employer/jobs", { ...validJob, positions: 51 }, employerCookie);
    assert.equal(tooMany.status, 400);
  });
});
