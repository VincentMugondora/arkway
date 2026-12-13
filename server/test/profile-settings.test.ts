import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run profile/settings tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run tests with NODE_ENV=production.");
}

const PASSWORD = "profile-settings-pass-1";
let pool: Pool;
let server: Server;
let base: string;
let activeJobId: number;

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

async function register(email: string, role: "professional" | "employer") {
  const body: Record<string, unknown> = {
    fullName: role === "employer" ? "Org Owner" : "Pro Tester",
    email,
    password: PASSWORD,
    role,
  };
  if (role === "employer") {
    body.organisation = {
      name: "TestCo",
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
  return cookie;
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

  const empCookie = await register("ps-emp@example.com", "employer");
  const jobRes = await call("POST", "/api/employer/jobs", empCookie, {
    title: "Frontend Engineer",
    description: "Build modern React interfaces for our web platform.",
    location: "Harare, Zimbabwe",
    workMode: "Hybrid",
    employmentType: "Full-time",
    category: "Software Development",
    experienceLevel: "Mid-level",
    skills: ["React", "TypeScript"],
  });
  assert.equal(jobRes.status, 201);
  activeJobId = jobRes.body.job.id;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("Profile, saved jobs, and account settings API", () => {
  it("persists structured profile details and employer visibility", async () => {
    const cookie = await register("ps-pro1@example.com", "professional");

    const initial = await call("GET", "/api/profile", cookie);
    assert.equal(initial.status, 200);
    assert.equal(initial.body.profile.visibleToEmployers, false);

    const updated = await call("PUT", "/api/profile", cookie, {
      visibleToEmployers: true,
      experience: [
        { role: "Frontend Engineer", employer: "ZimTech", start: "2023", end: "Present", description: "Led React UI." },
      ],
      education: [{ qualification: "BSc Computer Science", institution: "UZ", year: "2022" }],
      projects: [{ title: "Arcway UI", summary: "Design system." }],
      certifications: [{ name: "AWS CCP", issuer: "AWS", year: "2024" }],
      portfolioLinks: "https://example.com/portfolio",
      languages: "English, Shona",
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.profile.visibleToEmployers, true);
    assert.equal(updated.body.profile.experience.length, 1);

    const reloaded = await call("GET", "/api/profile", cookie);
    assert.equal(reloaded.status, 200);
    assert.equal(reloaded.body.profile.portfolioLinks, "https://example.com/portfolio");
    assert.equal(reloaded.body.profile.languages, "English, Shona");
  });

  it("saves and removes bookmarked jobs", async () => {
    const cookie = await register("ps-pro2@example.com", "professional");

    const save = await call("POST", "/api/saved-jobs", cookie, { jobId: activeJobId });
    assert.equal(save.status, 201);

    const list = await call("GET", "/api/saved-jobs", cookie);
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.jobIds, [activeJobId]);

    const del = await call("DELETE", `/api/saved-jobs/${activeJobId}`, cookie);
    assert.equal(del.status, 200);

    const afterDel = await call("GET", "/api/saved-jobs", cookie);
    assert.deepEqual(afterDel.body.jobIds, []);
  });

  it("persists settings, updates full name, changes password, and deletes account", async () => {
    const email = "ps-pro3@example.com";
    const cookie = await register(email, "professional");

    const putSettings = await call("PUT", "/api/settings", cookie, {
      emailAlerts: false,
      applicationReminders: true,
      vacancyChanges: false,
    });
    assert.equal(putSettings.status, 200);
    assert.equal(putSettings.body.settings.emailAlerts, false);

    const rename = await call("PATCH", "/api/account", cookie, { fullName: "Updated Name" });
    assert.equal(rename.status, 200);
    const me = await call("GET", "/api/auth/me", cookie);
    assert.equal(me.body.user.fullName, "Updated Name");

    const badPw = await call("POST", "/api/auth/change-password", cookie, {
      currentPassword: "wrong-password",
      newPassword: "new-password-123",
    });
    assert.equal(badPw.status, 400);

    const goodPw = await call("POST", "/api/auth/change-password", cookie, {
      currentPassword: PASSWORD,
      newPassword: "new-password-123",
    });
    assert.equal(goodPw.status, 200);

    const loginNew = await call("POST", "/api/auth/login", undefined, {
      email,
      password: "new-password-123",
    });
    assert.equal(loginNew.status, 200);

    const deleted = await call("DELETE", "/api/account", cookie);
    assert.equal(deleted.status, 200);

    const afterDelete = await call("GET", "/api/auth/me", cookie);
    assert.equal(afterDelete.status, 401);
  });
});
