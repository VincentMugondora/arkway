import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import { createPool, migrate } from "../src/db.js";
import {
  adzunaFeed,
  himalayasFeed,
  jobicyFeed,
  remoteOkFeed,
  syncExternalJobs,
  weWorkRemotelyFeed,
} from "../src/external-jobs.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Set DATABASE_URL to a disposable PostgreSQL database to run the feed tests.");
}
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to run feed tests with NODE_ENV=production.");
}

let pool: Pool;

/** Answers each URL with a fixed body, so the tests never reach the network. */
function answer(routes: Array<{ match: (url: string) => boolean; body: string; type?: string }>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const route = routes.find((item) => item.match(url));
    if (!route) return new Response("not found", { status: 404 });
    return new Response(route.body, {
      status: 200,
      headers: { "content-type": route.type ?? "application/json" },
    });
  }) as typeof fetch;
}

const remoteOkBody = JSON.stringify([
  { legal: "Legal notice that is not a job." },
  {
    id: "1001",
    position: "Product Designer",
    company: "Remote Studio",
    location: "Worldwide",
    tags: ["design", "figma"],
    description: "<div>Design <strong>systems</strong> for teams.</div>",
    url: "https://remoteok.com/remote-jobs/1001",
    epoch: 1797000000,
  },
  {
    id: "1002",
    position: "Office Administrator",
    company: "Not A Match",
    location: "Harare",
    tags: ["admin"],
    description: "Not one of Arcway's categories.",
    url: "https://remoteok.com/remote-jobs/1002",
    epoch: 1797000000,
  },
]);

const weWorkRemotelyXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title><![CDATA[Acme: Senior Product Designer]]></title>
    <link>https://weworkremotely.com/remote-jobs/acme-senior-product-designer</link>
    <guid>https://weworkremotely.com/remote-jobs/acme-senior-product-designer</guid>
    <description><![CDATA[<p>Own product design end to end.</p>]]></description>
    <pubDate>Fri, 11 Dec 2026 08:00:00 +0000</pubDate>
    <region>Anywhere in the World</region>
    <category>Design</category>
    <type>Full-Time</type>
  </item>
  <item>
    <title>Headline without a company separator</title>
    <link>https://weworkremotely.com/remote-jobs/no-company</link>
    <guid>https://weworkremotely.com/remote-jobs/no-company</guid>
    <description>Skipped.</description>
    <category>Design</category>
  </item>
</channel></rss>`;

const jobicyBody = JSON.stringify({
  jobs: [
    {
      id: 9001,
      jobTitle: "Senior Software Engineer",
      companyName: "Dev Co",
      jobIndustry: "Software Engineering",
      jobType: "Full-Time",
      jobLevel: "Senior",
      jobGeo: "Anywhere",
      pubDate: "2026-12-11T13:37:01+00:00",
      url: "https://jobicy.com/jobs/9001-senior-software-engineer",
      jobDescription: "<p>Build reliable services.</p>",
    },
  ],
});

const himalayasBody = JSON.stringify({
  jobs: [
    {
      guid: "https://himalayas.app/companies/brand-co/jobs/marketing-manager",
      title: "Marketing Manager",
      companyName: "Brand Co",
      employmentType: "Full Time",
      seniority: "Mid-level",
      locationRestrictions: "Africa",
      parentCategories: ["Marketing"],
      description: "<p>Run campaigns across the region.</p>",
      pubDate: 1797023927,
    },
  ],
});

before(async () => {
  pool = createPool(databaseUrl);
  await migrate(pool);
  await pool.query("TRUNCATE external_jobs");
});

after(async () => {
  await pool.query("TRUNCATE external_jobs");
  await pool.end();
});

describe("keyless feeds", () => {
  it("reads RemoteOK, skipping the legal notice and unmatched roles", async () => {
    const reports = await syncExternalJobs(pool, {
      adapters: [remoteOkFeed],
      fetchImpl: answer([{ match: (url) => url.startsWith("https://remoteok.com/api"), body: remoteOkBody }]),
    });
    assert.equal(reports[0].ok, true);
    assert.equal(reports[0].imported, 1);
    const { rows } = await pool.query(
      "SELECT title, company, apply_url, work_mode, description FROM external_jobs WHERE source = 'RemoteOK'",
    );
    assert.equal(rows[0].title, "Product Designer");
    assert.equal(rows[0].apply_url, "https://remoteok.com/remote-jobs/1001");
    assert.equal(rows[0].work_mode, "Remote");
    assert.ok(!rows[0].description.includes("<"));
  });

  it("reads the We Work Remotely RSS feed and splits 'Company: Title'", async () => {
    const reports = await syncExternalJobs(pool, {
      adapters: [weWorkRemotelyFeed],
      fetchImpl: answer([
        {
          match: (url) => url.startsWith("https://weworkremotely.com/remote-jobs.rss"),
          body: weWorkRemotelyXml,
          type: "application/rss+xml",
        },
      ]),
    });
    assert.equal(reports[0].ok, true);
    assert.equal(reports[0].imported, 1);
    const { rows } = await pool.query(
      "SELECT title, company, category, employment_type FROM external_jobs WHERE source = 'We Work Remotely'",
    );
    assert.equal(rows[0].title, "Senior Product Designer");
    assert.equal(rows[0].company, "Acme");
    assert.equal(rows[0].category, "Product and UI/UX Design");
    assert.equal(rows[0].employment_type, "Full-time");
  });

  it("reads Jobicy and Himalayas", async () => {
    const reports = await syncExternalJobs(pool, {
      adapters: [jobicyFeed, himalayasFeed],
      fetchImpl: answer([
        { match: (url) => url.startsWith("https://jobicy.com/api/v2/remote-jobs"), body: jobicyBody },
        { match: (url) => url.startsWith("https://himalayas.app/jobs/api"), body: himalayasBody },
      ]),
    });
    assert.deepEqual(
      reports.map((report) => [report.source, report.ok, report.imported]),
      [
        ["Jobicy", true, 1],
        ["Himalayas", true, 1],
      ],
    );
    const { rows } = await pool.query(
      "SELECT source, experience_level, apply_url FROM external_jobs WHERE source IN ('Jobicy', 'Himalayas') ORDER BY source",
    );
    assert.equal(rows.find((row) => row.source === "Jobicy").experience_level, "Senior");
    assert.equal(
      rows.find((row) => row.source === "Himalayas").apply_url,
      "https://himalayas.app/companies/brand-co/jobs/marketing-manager",
    );
  });

  it("is skipped, not failed, when Adzuna has no keys", async () => {
    const saved = [process.env.ADZUNA_APP_ID, process.env.ADZUNA_APP_KEY];
    delete process.env.ADZUNA_APP_ID;
    delete process.env.ADZUNA_APP_KEY;
    try {
      const reports = await syncExternalJobs(pool, {
        adapters: [adzunaFeed],
        fetchImpl: () => {
          throw new Error("must not be called without keys");
        },
      });
      assert.equal(reports[0].skipped, true);
      assert.equal(reports[0].ok, false);
    } finally {
      if (saved[0] !== undefined) process.env.ADZUNA_APP_ID = saved[0];
      if (saved[1] !== undefined) process.env.ADZUNA_APP_KEY = saved[1];
    }
  });

  it("reads Adzuna across South Africa, Kenya and Nigeria once keys are set", async () => {
    const saved = [process.env.ADZUNA_APP_ID, process.env.ADZUNA_APP_KEY];
    process.env.ADZUNA_APP_ID = "test-id";
    process.env.ADZUNA_APP_KEY = "test-key";
    try {
      const empty = JSON.stringify({ results: [] });
      const za = JSON.stringify({
        results: [
          {
            id: 111,
            title: "Digital Marketing Manager",
            company: { display_name: "Savanna Media" },
            location: { display_name: "Johannesburg" },
            description: "Lead marketing for our brands.",
            redirect_url: "https://www.adzuna.co.za/details/111",
            created: "2026-12-10T08:00:00Z",
            contract_time: "full_time",
            category: { label: "Marketing" },
          },
        ],
      });
      const reports = await syncExternalJobs(pool, {
        adapters: [adzunaFeed],
        fetchImpl: answer([
          { match: (url) => url.includes("/jobs/za/"), body: za },
          { match: (url) => url.includes("/jobs/ke/"), body: empty },
          { match: (url) => url.includes("/jobs/ng/"), body: empty },
        ]),
      });
      assert.equal(reports[0].ok, true);
      assert.equal(reports[0].imported, 1);
      const { rows } = await pool.query(
        "SELECT location, apply_url, employment_type FROM external_jobs WHERE source = 'Adzuna'",
      );
      assert.equal(rows[0].location, "Johannesburg");
      assert.equal(rows[0].apply_url, "https://www.adzuna.co.za/details/111");
      assert.equal(rows[0].employment_type, "Full-time");
    } finally {
      if (saved[0] === undefined) delete process.env.ADZUNA_APP_ID;
      else process.env.ADZUNA_APP_ID = saved[0];
      if (saved[1] === undefined) delete process.env.ADZUNA_APP_KEY;
      else process.env.ADZUNA_APP_KEY = saved[1];
    }
  });
});
