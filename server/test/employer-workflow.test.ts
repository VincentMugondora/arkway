import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run employer workflow tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run tests with NODE_ENV=production.");
}

const PASSWORD = "employer-workflow-pass-1";
let pool: Pool;
let server: Server;
let base: string;

async function call(method: string, path: string, cookie?: string, payload?: unknown) {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (payload !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(base + path, {
    method,
    headers,
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}

async function register(email: string, role: "professional" | "employer", name: string) {
  const body: Record<string, unknown> = {
    fullName: name,
    email,
    password: PASSWORD,
    role,
  };
  if (role === "employer") {
    body.organisation = {
      name: `${name} Org`,
      industry: "Technology",
      size: "11–50 people",
      location: "Harare, Zimbabwe",
      accountType: "Company hiring team",
    };
  }
  const res = await call("POST", "/api/auth/register", undefined, body);
  assert.equal(res.status, 201);
  const cookie = res.headers.get("set-cookie")?.match(/arcway_session=[^;]*/)?.[0];
  assert.ok(cookie);
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email]);
  return { cookie, id: rows[0].id };
}

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  await pool.query("TRUNCATE outbound_emails, auth_tokens, sessions, users RESTART IDENTITY CASCADE");
  await pool.query("TRUNCATE external_jobs, jobs CASCADE");
  server = createApp({ pool, appOrigin: "http://localhost:8443", isProduction: false }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("Employer end-to-end API workflow", () => {
  it("reviews applications, syncs status, enforces talent privacy, shortlists, edits org, and messages", async () => {
    const emp1 = await register("ew-emp1@example.com", "employer", "Zambezi");
    const emp2 = await register("ew-emp2@example.com", "employer", "OtherCo");
    const proVisible = await register("ew-pro1@example.com", "professional", "Kuda Moyo");
    const proPrivate = await register("ew-pro2@example.com", "professional", "Private User");

    // Visible professional opts into employer discovery.
    const vis = await call("PUT", "/api/profile", proVisible.cookie, { visibleToEmployers: true });
    assert.equal(vis.status, 200);

    // Employer 1 updates organisation profile.
    const orgUpdate = await call("PUT", "/api/employer/organisation", emp1.cookie, {
      name: "Zambezi Labs",
      industry: "Technology",
      size: "11–50 people",
      location: "Harare, Zimbabwe",
      website: "https://zambezilabs.example",
      accountType: "Company hiring team",
      description: "Developer tools in Harare.",
      cultureNote: "Small autonomous teams.",
      contactEmail: "hiring@zambezilabs.example",
    });
    assert.equal(orgUpdate.status, 200);
    assert.equal(orgUpdate.body.organisation.description, "Developer tools in Harare.");

    // Employer 1 publishes a job.
    const jobRes = await call("POST", "/api/employer/jobs", emp1.cookie, {
      title: "Product Engineer",
      description: "Build reliable web products for our customers.",
      location: "Harare, Zimbabwe",
      workMode: "Hybrid",
      employmentType: "Full-time",
      category: "Software Development",
      experienceLevel: "Mid-level",
      skills: ["React", "TypeScript"],
    });
    assert.equal(jobRes.status, 201);
    const jobId = jobRes.body.job.id as number;

    // Professional creates CV and applies directly.
    const cvRes = await call("POST", "/api/cvs", proVisible.cookie, { name: "Main CV", target: "Product Engineer" });
    assert.equal(cvRes.status, 201);
    const applyRes = await call("POST", "/api/applications", proVisible.cookie, {
      jobId,
      cvId: cvRes.body.cv.id,
    });
    assert.equal(applyRes.status, 201);
    const applicationId = applyRes.body.application.id as number;

    // Employer 1 lists applications, updates status + note; Employer 2 cannot touch it.
    const empApps = await call("GET", "/api/employer/applications", emp1.cookie);
    assert.equal(empApps.status, 200);
    assert.equal(empApps.body.applications.length, 1);

    const forbiddenPatch = await call("PATCH", `/api/employer/applications/${applicationId}`, emp2.cookie, {
      status: "Shortlisted",
    });
    assert.equal(forbiddenPatch.status, 404);

    const patchApp = await call("PATCH", `/api/employer/applications/${applicationId}`, emp1.cookie, {
      status: "Shortlisted",
      employerNote: "Strong React experience",
    });
    assert.equal(patchApp.status, 200);
    assert.equal(patchApp.body.application.status, "Shortlisted");

    // Status syncs back to the professional's Applications list.
    const proApps = await call("GET", "/api/applications", proVisible.cookie);
    assert.equal(proApps.body.applications[0].status, "Shortlisted");

    // Discover Talent returns only visible professionals and never exposes email.
    const talentRes = await call("GET", "/api/employer/talent", emp1.cookie);
    assert.equal(talentRes.status, 200);
    assert.equal(talentRes.body.professionals.length, 1);
    assert.equal(talentRes.body.professionals[0].id, proVisible.id);
    assert.equal("email" in talentRes.body.professionals[0], false);

    const privateProfileRes = await call("GET", `/api/employer/talent/${proPrivate.id}`, emp1.cookie);
    assert.equal(privateProfileRes.status, 404);

    // Shortlist add, note update, and delete.
    const addSl = await call("POST", "/api/employer/shortlist", emp1.cookie, { professionalId: proVisible.id });
    assert.equal(addSl.status, 201);
    const patchSl = await call("PATCH", `/api/employer/shortlist/${proVisible.id}`, emp1.cookie, {
      note: "Top candidate",
      listName: "Future opportunities",
    });
    assert.equal(patchSl.status, 200);
    const listSl = await call("GET", "/api/employer/shortlist", emp1.cookie);
    assert.equal(listSl.body.shortlist[0].note, "Top candidate");
    const delSl = await call("DELETE", `/api/employer/shortlist/${proVisible.id}`, emp1.cookie);
    assert.equal(delSl.status, 200);

    // Messaging: employer starts thread, professional reads and replies, third party blocked.
    const startMsg = await call("POST", "/api/messages/conversations", emp1.cookie, {
      professionalId: proVisible.id,
      jobId,
      initialMessage: "Hi Kuda, let's talk!",
    });
    assert.equal(startMsg.status, 201);
    const convId = startMsg.body.conversationId as number;

    const thirdParty = await call("GET", `/api/messages/conversations/${convId}`, emp2.cookie);
    assert.equal(thirdParty.status, 404);

    const proInbox = await call("GET", "/api/messages/conversations", proVisible.cookie);
    assert.equal(proInbox.body.conversations.length, 1);
    assert.equal(proInbox.body.conversations[0].unreadCount, 1);

    const proThread = await call("GET", `/api/messages/conversations/${convId}`, proVisible.cookie);
    assert.equal(proThread.status, 200);
    assert.equal(proThread.body.messages.length, 1);

    const reply = await call("POST", `/api/messages/conversations/${convId}`, proVisible.cookie, {
      body: "Sounds great!",
    });
    assert.equal(reply.status, 201);
  });
});
