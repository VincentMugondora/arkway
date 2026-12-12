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

/** Sends a raw file as an upload, with its name in the X-File-Name header. */
async function upload(cookie: string | undefined, type: string, bytes: Buffer, fileName: string) {
  const headers: Record<string, string> = { "content-type": type, "x-file-name": encodeURIComponent(fileName) };
  if (cookie) headers.cookie = cookie;
  const response = await fetch(`${base}/api/cvs/uploads`, { method: "POST", headers, body: new Uint8Array(bytes) });
  const text = await response.text();
  return { status: response.status, body: text ? safeJson(text) : null };
}

function safeJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const PDF_BYTES = Buffer.from("%PDF-1.4\n% test document\n%%EOF\n");
const DOCX_BYTES = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("word document body")]);

describe("CV uploads", () => {
  it("keeps an uploaded PDF as a CV, named after the file, and lists it", async () => {
    const owner = await register("upload-pdf@example.com", "professional");
    const result = await upload(owner.cookie, "application/pdf", PDF_BYTES, "Farai Moyo CV.pdf");
    assert.equal(result.status, 201);
    assert.equal(result.body.cv.name, "Farai Moyo CV");
    assert.equal(result.body.cv.fileName, "Farai Moyo CV.pdf");

    const listed = await call("GET", "/api/cvs", owner.cookie);
    assert.equal(listed.body.cvs[0].fileName, "Farai Moyo CV.pdf");
  });

  it("keeps an uploaded DOCX too", async () => {
    const owner = await register("upload-docx@example.com", "professional");
    const type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const result = await upload(owner.cookie, type, DOCX_BYTES, "Second CV.docx");
    assert.equal(result.status, 201);
    assert.equal(result.body.cv.name, "Second CV");
  });

  it("returns the original file, byte for byte, only to its owner", async () => {
    const owner = await register("upload-download@example.com", "professional");
    const other = await register("upload-other@example.com", "professional");
    const created = await upload(owner.cookie, "application/pdf", PDF_BYTES, "Mine.pdf");
    const id = created.body.cv.id;

    const response = await fetch(`${base}/api/cvs/${id}/file`, { headers: { cookie: owner.cookie } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.match(response.headers.get("content-disposition") ?? "", /attachment; filename\*=UTF-8''Mine\.pdf/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), PDF_BYTES);

    const stranger = await fetch(`${base}/api/cvs/${id}/file`, { headers: { cookie: other.cookie } });
    assert.equal(stranger.status, 404);
  });

  it("shows the original inline when asked to view it", async () => {
    const owner = await register("upload-view@example.com", "professional");
    const created = await upload(owner.cookie, "application/pdf", PDF_BYTES, "Viewed.pdf");
    const response = await fetch(`${base}/api/cvs/${created.body.cv.id}/file?view=1`, {
      headers: { cookie: owner.cookie },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-disposition") ?? "", /^inline;/);
  });

  it("refuses a file that is not a PDF or DOCX", async () => {
    const owner = await register("upload-type@example.com", "professional");
    assert.equal((await upload(owner.cookie, "text/plain", Buffer.from("hello"), "notes.txt")).status, 400);
    // The type says PDF, but the bytes are not a PDF.
    assert.equal((await upload(owner.cookie, "application/pdf", Buffer.from("plain text"), "fake.pdf")).status, 400);
  });

  it("refuses a file over 5 MB", async () => {
    const owner = await register("upload-large@example.com", "professional");
    const large = Buffer.concat([PDF_BYTES, Buffer.alloc(5 * 1024 * 1024)]);
    const result = await upload(owner.cookie, "application/pdf", large, "Large.pdf");
    assert.ok(result.status >= 400 && result.status < 500, `expected a client error, got ${result.status}`);
    const listed = await call("GET", "/api/cvs", owner.cookie);
    assert.equal(listed.body.cvs.length, 0);
  });

  it("needs a professional session", async () => {
    assert.equal((await upload(undefined, "application/pdf", PDF_BYTES, "x.pdf")).status, 401);
  });
});
