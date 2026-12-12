import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the onboarding tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run onboarding tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const PASSWORD = "onboarding-test-pass";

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

async function registerProfessional(email: string): Promise<string> {
  const result = await call("POST", "/api/auth/register", {
    fullName: "Onboarding Tester",
    email,
    password: PASSWORD,
    role: "professional",
  });
  assert.equal(result.status, 201);
  return result.cookie!;
}

const organisationDetails = {
  name: "Northstar Digital",
  industry: "Technology",
  size: "11–50 people",
  location: "Harare, Zimbabwe",
  website: "https://northstar.example",
  accountType: "Company hiring team",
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

describe("professional onboarding", () => {
  let cookie: string;

  before(async () => {
    cookie = await registerProfessional("onboard@example.com");
  });

  it("starts at step 1 and is not completed", async () => {
    const result = await call("GET", "/api/onboarding", undefined, cookie);
    assert.equal(result.status, 200);
    assert.equal(result.body.step, 1);
    assert.equal(result.body.completed, false);
    assert.deepEqual(result.body.data, {});
    assert.equal(result.body.user.email, "onboard@example.com");
  });

  it("refuses answers outside the allowed fields and values", async () => {
    const unknownField = await call("PUT", "/api/onboarding", { step: 2, data: { salary: "100000" } }, cookie);
    assert.equal(unknownField.status, 400);

    const badChoice = await call(
      "PUT",
      "/api/onboarding",
      { step: 2, data: { experienceLevel: "Wizard" } },
      cookie,
    );
    assert.equal(badChoice.status, 400);

    const badStep = await call("PUT", "/api/onboarding", { step: 9, data: {} }, cookie);
    assert.equal(badStep.status, 400);

    const badList = await call(
      "PUT",
      "/api/onboarding",
      { step: 4, data: { workPreferences: ["Remote", "Underwater"] } },
      cookie,
    );
    assert.equal(badList.status, 400);
  });

  it("saves progress for a step and resumes it later", async () => {
    const saved = await call(
      "PUT",
      "/api/onboarding",
      { step: 2, data: { profession: "Product Designer", experienceLevel: "Mid-level" } },
      cookie,
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.step, 2);

    const resumed = await call("GET", "/api/onboarding", undefined, cookie);
    assert.equal(resumed.body.step, 2);
    assert.equal(resumed.body.data.profession, "Product Designer");
  });

  it("saves the profile summary and skills without moving the step", async () => {
    const saved = await call(
      "PUT",
      "/api/onboarding",
      { step: 2, data: { summary: "Designer who ships clear products.", skills: "Figma, UX research" } },
      cookie,
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.step, 2);
    assert.equal(saved.body.data.summary, "Designer who ships clear products.");
    assert.equal(saved.body.data.skills, "Figma, UX research");

    const tooLong = await call(
      "PUT",
      "/api/onboarding",
      { step: 2, data: { summary: "x".repeat(1001) } },
      cookie,
    );
    assert.equal(tooLong.status, 400);
  });

  it("keeps earlier answers when a later step is saved", async () => {
    await call("PUT", "/api/onboarding", { step: 4, data: { workPreferences: ["Remote", "Hybrid"] } }, cookie);
    const resumed = await call("GET", "/api/onboarding", undefined, cookie);
    assert.equal(resumed.body.data.profession, "Product Designer");
    assert.deepEqual(resumed.body.data.workPreferences, ["Remote", "Hybrid"]);
  });

  it("will not finish until the required answers are filled in", async () => {
    const result = await call("POST", "/api/onboarding/complete", { data: { location: "" } }, cookie);
    assert.equal(result.status, 400);
    assert.deepEqual(result.body.missing.sort(), ["location"]);

    const status = await call("GET", "/api/onboarding", undefined, cookie);
    assert.equal(status.body.completed, false);
  });

  it("finishes onboarding once the required answers are present", async () => {
    const result = await call(
      "POST",
      "/api/onboarding/complete",
      { data: { location: "Harare, Zimbabwe" } },
      cookie,
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.user.onboardingCompleted, true);

    const me = await call("GET", "/api/auth/me", undefined, cookie);
    assert.equal(me.body.user.onboardingCompleted, true);

    const status = await call("GET", "/api/onboarding", undefined, cookie);
    assert.equal(status.body.completed, true);
  });

  it("reports completion again after signing in later", async () => {
    const login = await call("POST", "/api/auth/login", { email: "onboard@example.com", password: PASSWORD });
    assert.equal(login.body.user.onboardingCompleted, true);
  });

  it("does not let a professional read the employer organisation", async () => {
    const result = await call("GET", "/api/employer/organisation", undefined, cookie);
    assert.equal(result.status, 403);
  });
});

describe("employer sign-up and organisation", () => {
  it("requires organisation details for an employer account", async () => {
    const missing = await call("POST", "/api/auth/register", {
      fullName: "Tendai Ncube",
      email: "no-org@example.com",
      password: PASSWORD,
      role: "employer",
    });
    assert.equal(missing.status, 400);
  });

  it("rejects an unknown industry and a non-web address", async () => {
    const badIndustry = await call("POST", "/api/auth/register", {
      fullName: "Tendai Ncube",
      email: "bad-industry@example.com",
      password: PASSWORD,
      role: "employer",
      organisation: { ...organisationDetails, industry: "Mining" },
    });
    assert.equal(badIndustry.status, 400);

    const badWebsite = await call("POST", "/api/auth/register", {
      fullName: "Tendai Ncube",
      email: "bad-site@example.com",
      password: PASSWORD,
      role: "employer",
      organisation: { ...organisationDetails, website: "javascript:alert(1)" },
    });
    assert.equal(badWebsite.status, 400);
  });

  it("stores the organisation at sign-up, unverified", async () => {
    const created = await call("POST", "/api/auth/register", {
      fullName: "Tendai Ncube",
      email: "hr@northstar.example",
      password: PASSWORD,
      role: "employer",
      organisation: organisationDetails,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.user.organisation.name, "Northstar Digital");
    assert.equal(created.body.user.organisation.verificationStatus, "unverified");

    const org = await call("GET", "/api/employer/organisation", undefined, created.cookie);
    assert.equal(org.status, 200);
    assert.equal(org.body.organisation.industry, "Technology");
    assert.equal(org.body.organisation.website, "https://northstar.example");
    assert.equal(org.body.organisation.accountType, "Company hiring team");
    assert.equal(org.body.organisation.verificationStatus, "unverified");
  });

  it("does not give an employer the professional onboarding", async () => {
    const login = await call("POST", "/api/auth/login", {
      email: "hr@northstar.example",
      password: PASSWORD,
      role: "employer",
    });
    const result = await call("GET", "/api/onboarding", undefined, login.cookie);
    assert.equal(result.status, 403);
  });

  it("accepts an employer without a website", async () => {
    const created = await call("POST", "/api/auth/register", {
      fullName: "Rudo Chikore",
      email: "agency@example.com",
      password: PASSWORD,
      role: "employer",
      organisation: { ...organisationDetails, name: "Chikore Recruitment", website: "" },
    });
    assert.equal(created.status, 201);
    const org = await call("GET", "/api/employer/organisation", undefined, created.cookie);
    assert.equal(org.body.organisation.website, null);
  });
});

describe("onboarding access", () => {
  it("refuses onboarding requests without a session", async () => {
    const result = await call("GET", "/api/onboarding");
    assert.equal(result.status, 401);
  });
});
