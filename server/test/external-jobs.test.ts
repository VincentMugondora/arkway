import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createApp } from "../src/app.js";
import { createPool, migrate } from "../src/db.js";
import {
  classify,
  employmentFrom,
  FEEDS,
  levelFrom,
  plainText,
  syncExternalJobs,
} from "../src/external-jobs.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    "Set DATABASE_URL to a disposable PostgreSQL database to run the external job tests.",
  );
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run external job tests with NODE_ENV=production.");
}

let pool: Pool;
let server: Server;
let base: string;

const OFFSET = 1_000_000_000;

/** A fetch stand-in that answers each feed URL with the given body, so the tests never reach the network. */
function feedFetch(responses: Record<string, unknown | "fail">): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const body = responses[url];
    if (body === "fail") throw new Error("network unavailable");
    if (body === undefined) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const REMOTIVE_URL = "https://remotive.com/api/remote-jobs";
const ARBEITNOW_URL = "https://www.arbeitnow.com/api/job-board-api";

const remotiveBody = {
  jobs: [
    {
      id: 501,
      url: "https://remotive.com/remote-jobs/design/senior-product-designer-501",
      title: "Senior Product Designer",
      company_name: "Acme Studio",
      category: "Design",
      job_type: "full_time",
      publication_date: "2026-12-01T09:00:00",
      candidate_required_location: "Worldwide",
      tags: ["Figma", "UX research"],
      description:
        "<p>Lead <b>product design</b> &amp; research.</p><ul><li>Own the design system</li></ul>",
    },
    {
      id: 502,
      url: "http://insecure.example.com/job/502",
      title: "Software Engineer",
      company_name: "Plain Http Ltd",
      category: "Software Development",
      job_type: "contract",
      publication_date: "2026-12-02T09:00:00",
      tags: [],
      description: "An unsafe link should be skipped.",
    },
    {
      id: 503,
      url: "https://remotive.com/remote-jobs/hr/office-manager-503",
      title: "Office Manager",
      company_name: "Other Co",
      category: "Human Resources",
      job_type: "full_time",
      publication_date: "2026-12-02T09:00:00",
      tags: [],
      description: "Not one of Arcway's categories, so it is skipped.",
    },
  ],
};

const arbeitnowBody = {
  data: [
    {
      slug: "backend-developer-zanzibar",
      company_name: "Kilimo Tech",
      title: "Backend Developer",
      description: "Build APIs in Go and PostgreSQL.",
      remote: true,
      url: "https://www.arbeitnow.com/jobs/backend-developer-zanzibar",
      tags: ["Go", "PostgreSQL"],
      job_types: ["Full time"],
      location: "Remote",
      created_at: 1765000000,
    },
  ],
};

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  // Listings left by earlier test files would be counted in the list tests below.
  await pool.query("TRUNCATE external_jobs, jobs");
  server = createApp({ pool, appOrigin: "http://localhost:8443", isProduction: false }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

after(async () => {
  await pool.query("TRUNCATE external_jobs, jobs");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

describe("feed normalisation helpers", () => {
  it("strips HTML and decodes common entities", () => {
    assert.equal(plainText("<p>Lead <b>design</b> &amp; research.</p>"), "Lead design & research.");
    assert.ok(!plainText("<div>x</div>").includes("<"));
  });

  it("truncates long descriptions to 2000 characters", () => {
    const long = plainText("word ".repeat(1000));
    assert.ok(long.length <= 2000);
    assert.ok(long.endsWith("…"));
  });

  it("picks one of Arcway's categories or none", () => {
    assert.equal(classify("Senior Product Designer Figma"), "Product and UI/UX Design");
    assert.equal(classify("Backend Developer"), "Software Development");
    assert.equal(classify("Growth Marketing Lead"), "Digital Marketing");
    assert.equal(classify("Accountant"), "Finance and Accounting");
    assert.equal(classify("Office Manager"), null);
  });

  it("reads employment type and seniority from feed text", () => {
    assert.equal(employmentFrom("part_time"), "Part-time");
    assert.equal(employmentFrom("Full time"), "Full-time");
    assert.equal(employmentFrom("other"), null);
    assert.equal(levelFrom("Senior Designer"), "Senior");
    assert.equal(levelFrom("Junior Developer"), "Entry level");
    assert.equal(levelFrom("Designer"), null);
  });

  it("has every feed configured", () => {
    assert.deepEqual(FEEDS.map((feed) => feed.source), [
      "Remotive",
      "Arbeitnow",
      "RemoteOK",
      "We Work Remotely",
      "Jobicy",
      "Himalayas",
      "Adzuna",
    ]);
  });
});

describe("importing jobs from other sites", () => {
  it("imports usable listings and skips unsafe links and unknown categories", async () => {
    const reports = await syncExternalJobs(pool, {
      fetchImpl: feedFetch({ [REMOTIVE_URL]: remotiveBody, [ARBEITNOW_URL]: arbeitnowBody }),
    });
    const remotive = reports.find((report) => report.source === "Remotive")!;
    const arbeitnow = reports.find((report) => report.source === "Arbeitnow")!;
    assert.equal(remotive.ok, true);
    assert.equal(remotive.imported, 1);
    assert.equal(arbeitnow.ok, true);
    assert.equal(arbeitnow.imported, 1);
  });

  it("lists imported jobs next to employer jobs, with the source and apply link", async () => {
    const response = await fetch(`${base}/api/jobs`);
    assert.equal(response.status, 200);
    const { jobs } = (await response.json()) as { jobs: any[] };
    assert.equal(jobs.length, 2);
    const design = jobs.find((job) => job.title === "Senior Product Designer");
    assert.ok(design, "the Remotive design job is listed");
    assert.equal(design.source, "Remotive");
    assert.equal(design.external, true);
    assert.equal(
      design.applyUrl,
      "https://remotive.com/remote-jobs/design/senior-product-designer-501",
    );
    assert.equal(design.company, "Acme Studio");
    assert.equal(design.category, "Product and UI/UX Design");
    assert.equal(design.level, "Senior");
    assert.equal(design.mode, "Remote");
    assert.equal(design.type, "Full-time");
    assert.ok(design.id > OFFSET, "imported listings use ids above the employer range");
    assert.ok(!design.description.includes("<"), "HTML is removed from the description");
    assert.ok(design.description.includes("Own the design system"));
  });

  it("shows details for an imported job by its id", async () => {
    const { jobs } = (await (await fetch(`${base}/api/jobs`)).json()) as { jobs: any[] };
    const job = jobs.find((item) => item.source === "Arbeitnow");
    const response = await fetch(`${base}/api/jobs/${job.id}`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as { job: any };
    assert.equal(body.job.applyUrl, "https://www.arbeitnow.com/jobs/backend-developer-zanzibar");
    assert.equal(body.job.external, true);
  });

  it("returns 404 for an unknown imported id", async () => {
    const response = await fetch(`${base}/api/jobs/${OFFSET + 999999}`);
    assert.equal(response.status, 404);
  });

  it("treats an empty feed as a failed read, so its listings stay open", async () => {
    const reports = await syncExternalJobs(pool, {
      fetchImpl: feedFetch({ [REMOTIVE_URL]: { jobs: [] }, [ARBEITNOW_URL]: arbeitnowBody }),
    });
    const remotive = reports.find((report) => report.source === "Remotive")!;
    assert.equal(remotive.ok, false);
    assert.equal(remotive.closed, 0);
    const { jobs } = (await (await fetch(`${base}/api/jobs`)).json()) as { jobs: any[] };
    assert.equal(jobs.filter((job) => job.source === "Remotive").length, 1);
  });

  it("keeps a feed's listings when that feed cannot be reached", async () => {
    const before = (await (await fetch(`${base}/api/jobs`)).json()) as { jobs: any[] };
    const reports = await syncExternalJobs(pool, {
      fetchImpl: feedFetch({ [REMOTIVE_URL]: "fail", [ARBEITNOW_URL]: arbeitnowBody }),
    });
    const remotive = reports.find((report) => report.source === "Remotive")!;
    assert.equal(remotive.ok, false);
    assert.match(remotive.error ?? "", /network unavailable/);
    const after = (await (await fetch(`${base}/api/jobs`)).json()) as { jobs: any[] };
    assert.equal(after.jobs.length, before.jobs.length);
  });

  it("closes listings that a successful read no longer includes", async () => {
    const runAt = new Date(Date.now() + 60_000);
    const reports = await syncExternalJobs(pool, {
      fetchImpl: feedFetch({
        [REMOTIVE_URL]: remotiveBody,
        [ARBEITNOW_URL]: { data: [] },
      }),
      runAt,
    });
    const arbeitnow = reports.find((report) => report.source === "Arbeitnow")!;
    assert.equal(
      arbeitnow.ok,
      false,
      "an empty Arbeitnow feed is a failed read, so nothing closes",
    );

    // A successful Arbeitnow read that lists a different job closes the old one.
    const later = new Date(Date.now() + 120_000);
    const otherBody = {
      data: [
        {
          ...arbeitnowBody.data[0],
          slug: "digital-marketing-specialist-nairobi",
          title: "Digital Marketing Specialist",
          company_name: "Savanna",
          tags: ["SEO"],
        },
      ],
    };
    const closing = await syncExternalJobs(pool, {
      fetchImpl: feedFetch({ [REMOTIVE_URL]: remotiveBody, [ARBEITNOW_URL]: otherBody }),
      runAt: later,
    });
    const closedArbeitnow = closing.find((report) => report.source === "Arbeitnow")!;
    assert.equal(closedArbeitnow.ok, true);
    assert.equal(closedArbeitnow.closed, 1);
    const { jobs } = (await (await fetch(`${base}/api/jobs`)).json()) as { jobs: any[] };
    assert.equal(
      jobs.some((job) => job.title === "Backend Developer"),
      false,
    );
    assert.equal(
      jobs.some((job) => job.title === "Digital Marketing Specialist"),
      true,
    );
  });
});
