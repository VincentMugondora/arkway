import type { Pool } from "pg";
import { inTransaction } from "./db.js";
import { JOB_CATEGORIES } from "./jobs.js";

/**
 * Jobs imported from other job sites. Each one links to the original advert, where the
 * person applies. Only the title, company, location, a short description and the link are kept,
 * and every listing shows where it came from.
 */

export interface FeedJob {
  source: string;
  externalId: string;
  title: string;
  company: string;
  location: string;
  employmentType: string | null;
  workMode: string | null;
  category: (typeof JOB_CATEGORIES)[number];
  experienceLevel: string | null;
  skills: string[];
  description: string;
  applyUrl: string;
  postedAt: Date | null;
}

export interface FeedAdapter {
  source: string;
  /** False when the feed needs settings that are not in place (such as API keys). Such feeds are skipped. */
  enabled?(): boolean;
  /** Fetches the feed and returns the listings it can use. Throws if the feed cannot be read. */
  fetchJobs(fetchImpl: typeof fetch): Promise<FeedJob[]>;
}

export interface SyncReport {
  source: string;
  ok: boolean;
  /** True when the feed was not set up, so it was not called. */
  skipped?: boolean;
  imported: number;
  closed: number;
  error?: string;
}

const MAX_PER_FEED = 500;
const MAX_DESCRIPTION = 2000;

/** Plain text from a value that should be a string. */
function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Strips HTML tags and common entities, and keeps the description within the stored length. */
export function plainText(html: string): string {
  // Tags are removed both before and after decoding entities, so escaped markup such as "&lt;p&gt;" goes too.
  const text = html
    .replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  if (text.length <= MAX_DESCRIPTION) return text;
  const cut = text.slice(0, MAX_DESCRIPTION - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 1000 ? lastSpace : cut.length)}…`;
}

/** Picks one of Arcway's four categories from a title and tags. Returns null if none fits. */
export function classify(text: string): (typeof JOB_CATEGORIES)[number] | null {
  const t = text.toLowerCase();
  if (/\b(design|designer|ux|ui)\b/.test(t)) return "Product and UI/UX Design";
  if (
    /\b(software|developer|engineer|programmer|programming|devops|frontend|front-end|backend|back-end|full[- ]?stack)\b/.test(
      t,
    )
  )
    return "Software Development";
  if (/\b(marketing|seo|social media|content|growth|brand)\b/.test(t)) return "Digital Marketing";
  if (/\b(finance|financial|accountant|accounting|bookkeeper|auditor)\b/.test(t))
    return "Finance and Accounting";
  return null;
}

/** Maps a free-text employment type to Arcway's values. Unknown types are left empty. */
export function employmentFrom(text: string): string | null {
  const t = text.toLowerCase();
  if (/part/.test(t)) return "Part-time";
  if (/contract|freelance/.test(t)) return "Contract";
  if (/intern/.test(t)) return "Internship";
  if (/full/.test(t)) return "Full-time";
  return null;
}

/** Reads the seniority from the title. Returns null when the title does not say. */
export function levelFrom(title: string): string | null {
  const t = title.toLowerCase();
  if (/\b(head of|director|chief|vp|vice president)\b/.test(t)) return "Leadership";
  if (/\b(senior|sr\.?|principal|staff)\b/.test(t)) return "Senior";
  if (/\b(junior|jr\.?|entry|graduate|intern)\b/.test(t)) return "Entry level";
  return null;
}

function toSkills(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .map(str)
    .filter((tag): tag is string => tag !== null && tag.length <= 40)
    .slice(0, 10);
}

function toDate(value: unknown): Date | null {
  if (typeof value === "number") {
    const date = new Date(value * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string" && value.trim()) {
    // Timestamps without a timezone are treated as UTC. Other formats (such as RFC 822 in RSS) are read as written.
    let text = value.trim();
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text) && !/(Z|[+-]\d{2}:?\d{2})$/.test(text)) {
      text = `${text.replace(" ", "T")}Z`;
    }
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

/** A listing as a feed sent it, before checking. Values not known to the feed are null. */
interface RawListing {
  source: string;
  externalId: string;
  title: string;
  company: string;
  location: string;
  employmentType: string | null;
  workMode: string | null;
  experienceLevel: string | null;
  /** Text the category is picked from (title, category and tags). */
  categoryText: string;
  description: unknown;
  applyUrl: unknown;
  skills: unknown;
  postedAt: unknown;
}

/** Keeps a listing only if it has a category, a secure link back to the advert and a description. */
function build(input: RawListing): FeedJob | null {
  const category = classify(input.categoryText);
  const applyUrl = str(input.applyUrl);
  const description = str(input.description);
  if (!category || !applyUrl || !applyUrl.startsWith("https://") || !description) return null;
  return {
    source: input.source,
    externalId: input.externalId,
    title: input.title,
    company: input.company,
    location: input.location,
    employmentType: input.employmentType,
    workMode: input.workMode,
    category,
    experienceLevel: input.experienceLevel,
    skills: toSkills(input.skills),
    description: plainText(description),
    applyUrl,
    postedAt: toDate(input.postedAt),
  };
}

/** Remotive: remote jobs from remotive.com/api/remote-jobs. No key needed. Attribution is shown on each listing. */
export const remotiveFeed: FeedAdapter = {
  source: "Remotive",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://remotive.com/api/remote-jobs");
    if (!response.ok) throw new Error(`Remotive responded with ${response.status}`);
    const body = (await response.json()) as { jobs?: unknown };
    if (!Array.isArray(body.jobs)) throw new Error("Remotive returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const raw of body.jobs as Record<string, unknown>[]) {
      const title = str(raw.title);
      const company = str(raw.company_name);
      const externalId = raw.id === undefined || raw.id === null ? null : String(raw.id);
      if (!title || !company || !externalId) continue;
      const job = build({
        source: "Remotive",
        externalId,
        title,
        company,
        location: str(raw.candidate_required_location) ?? "Worldwide",
        employmentType: employmentFrom(str(raw.job_type) ?? ""),
        workMode: "Remote",
        experienceLevel: levelFrom(title),
        categoryText: `${title} ${str(raw.category) ?? ""} ${toSkills(raw.tags).join(" ")}`,
        description: raw.description,
        applyUrl: raw.url,
        skills: raw.tags,
        postedAt: raw.publication_date,
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/** Arbeitnow: job board API at arbeitnow.com/api/job-board-api. No key needed. */
export const arbeitnowFeed: FeedAdapter = {
  source: "Arbeitnow",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://www.arbeitnow.com/api/job-board-api");
    if (!response.ok) throw new Error(`Arbeitnow responded with ${response.status}`);
    const body = (await response.json()) as { data?: unknown };
    if (!Array.isArray(body.data)) throw new Error("Arbeitnow returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const raw of body.data as Record<string, unknown>[]) {
      const title = str(raw.title);
      const company = str(raw.company_name);
      const externalId = str(raw.slug);
      if (!title || !company || !externalId) continue;
      const types = Array.isArray(raw.job_types) ? raw.job_types.map(String).join(" ") : "";
      const tags = toSkills(raw.tags);
      const job = build({
        source: "Arbeitnow",
        externalId,
        title,
        company,
        location: str(raw.location) ?? (raw.remote === true ? "Remote" : "Not stated"),
        employmentType: employmentFrom(types),
        workMode: raw.remote === true ? "Remote" : null,
        experienceLevel: levelFrom(title),
        categoryText: `${title} ${tags.join(" ")}`,
        description: raw.description,
        applyUrl: raw.url,
        skills: raw.tags,
        postedAt: raw.created_at,
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/** Text inside an XML element, with CDATA wrappers removed. */
function xmlTag(block: string, name: string): string | null {
  const match = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  if (!match) return null;
  const value = match[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1").trim();
  return value || null;
}

/** RemoteOK: remote jobs from remoteok.com/api. The first array item is a legal notice, so it is skipped. */
export const remoteOkFeed: FeedAdapter = {
  source: "RemoteOK",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://remoteok.com/api", {
      headers: { "user-agent": ARCWAY_USER_AGENT },
    });
    if (!response.ok) throw new Error(`RemoteOK responded with ${response.status}`);
    const body = (await response.json()) as unknown;
    if (!Array.isArray(body)) throw new Error("RemoteOK returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const raw of body.slice(1) as Record<string, unknown>[]) {
      const title = str(raw.position);
      const company = str(raw.company);
      const externalId = str(raw.id);
      if (!title || !company || !externalId) continue;
      const job = build({
        source: "RemoteOK",
        externalId,
        title,
        company,
        location: str(raw.location) ?? "Remote",
        employmentType: null,
        workMode: "Remote",
        experienceLevel: levelFrom(title),
        categoryText: `${title} ${toSkills(raw.tags).join(" ")}`,
        description: raw.description,
        // RemoteOK asks for a link back to its own listing page, so that is used rather than the employer's site.
        applyUrl: raw.url,
        skills: raw.tags,
        postedAt: raw.epoch ?? raw.date,
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/** We Work Remotely: remote jobs from its public RSS feed. Titles read "Company: Job title". */
export const weWorkRemotelyFeed: FeedAdapter = {
  source: "We Work Remotely",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://weworkremotely.com/remote-jobs.rss", {
      headers: { "user-agent": ARCWAY_USER_AGENT },
    });
    if (!response.ok) throw new Error(`We Work Remotely responded with ${response.status}`);
    const xml = await response.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g);
    if (!items) throw new Error("We Work Remotely returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const item of items) {
      const headline = xmlTag(item, "title") ?? "";
      const split = headline.indexOf(": ");
      if (split <= 0) continue;
      const company = headline.slice(0, split).trim();
      const title = headline.slice(split + 2).trim();
      const guid = xmlTag(item, "guid") ?? xmlTag(item, "link");
      if (!title || !company || !guid) continue;
      const job = build({
        source: "We Work Remotely",
        externalId: guid,
        title,
        company,
        location: xmlTag(item, "region") ?? "Anywhere",
        employmentType: employmentFrom(xmlTag(item, "type") ?? ""),
        workMode: "Remote",
        experienceLevel: levelFrom(title),
        categoryText: `${title} ${xmlTag(item, "category") ?? ""}`,
        description: xmlTag(item, "description"),
        applyUrl: xmlTag(item, "link") ?? guid,
        skills: [],
        postedAt: xmlTag(item, "pubDate"),
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/** Jobicy: remote jobs from jobicy.com/api. No key needed. */
export const jobicyFeed: FeedAdapter = {
  source: "Jobicy",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://jobicy.com/api/v2/remote-jobs?count=100", {
      headers: { "user-agent": ARCWAY_USER_AGENT },
    });
    if (!response.ok) throw new Error(`Jobicy responded with ${response.status}`);
    const body = (await response.json()) as { jobs?: unknown };
    if (!Array.isArray(body.jobs)) throw new Error("Jobicy returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const raw of body.jobs as Record<string, unknown>[]) {
      const title = str(raw.jobTitle);
      const company = str(raw.companyName);
      const externalId = raw.id === undefined || raw.id === null ? null : String(raw.id);
      if (!title || !company || !externalId) continue;
      const industry = str(raw.jobIndustry) ?? "";
      const job = build({
        source: "Jobicy",
        externalId,
        title,
        company,
        location: str(raw.jobGeo) ?? "Anywhere",
        employmentType: employmentFrom(str(raw.jobType) ?? ""),
        workMode: "Remote",
        experienceLevel: levelFrom(`${str(raw.jobLevel) ?? ""} ${title}`),
        categoryText: `${title} ${industry}`,
        description: raw.jobDescription ?? raw.jobExcerpt,
        applyUrl: raw.url,
        skills: [],
        postedAt: raw.pubDate,
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/** Himalayas: remote jobs from himalayas.app/jobs/api. No key needed. */
export const himalayasFeed: FeedAdapter = {
  source: "Himalayas",
  async fetchJobs(fetchImpl) {
    const response = await fetchImpl("https://himalayas.app/jobs/api?limit=100", {
      headers: { "user-agent": ARCWAY_USER_AGENT },
    });
    if (!response.ok) throw new Error(`Himalayas responded with ${response.status}`);
    const body = (await response.json()) as { jobs?: unknown };
    if (!Array.isArray(body.jobs)) throw new Error("Himalayas returned an unexpected format");
    const jobs: FeedJob[] = [];
    for (const raw of body.jobs as Record<string, unknown>[]) {
      const title = str(raw.title);
      const company = str(raw.companyName);
      const guid = str(raw.guid);
      if (!title || !company || !guid) continue;
      const seniority = str(raw.seniority) ?? "";
      const job = build({
        source: "Himalayas",
        externalId: guid,
        title,
        company,
        location: str(raw.locationRestrictions) ?? "Anywhere",
        employmentType: employmentFrom(str(raw.employmentType) ?? ""),
        workMode: "Remote",
        experienceLevel: levelFrom(`${seniority} ${title}`),
        categoryText: `${title} ${Array.isArray(raw.parentCategories) ? raw.parentCategories.join(" ") : ""}`,
        description: raw.description ?? raw.excerpt,
        applyUrl: guid,
        skills: [],
        postedAt: raw.pubDate,
      });
      if (job) jobs.push(job);
      if (jobs.length >= MAX_PER_FEED) break;
    }
    return jobs;
  },
};

/**
 * Adzuna: job search API covering South Africa, Kenya and Nigeria, the nearest markets to Zimbabwe
 * it covers. Free keys come from developer.adzuna.com. Until ADZUNA_APP_ID and ADZUNA_APP_KEY are set, this feed is skipped.
 */
export const adzunaFeed: FeedAdapter = {
  source: "Adzuna",
  enabled: () => Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
  async fetchJobs(fetchImpl) {
    const appId = process.env.ADZUNA_APP_ID ?? "";
    const appKey = process.env.ADZUNA_APP_KEY ?? "";
    const jobs: FeedJob[] = [];
    for (const country of ["za", "ke", "ng"]) {
      const query = new URLSearchParams({
        app_id: appId,
        app_key: appKey,
        results_per_page: "50",
        "content-type": "application/json",
      });
      const response = await fetchImpl(
        `https://api.adzuna.com/v1/api/jobs/${country}/search/1?${query}`,
        { headers: { "user-agent": ARCWAY_USER_AGENT } },
      );
      if (!response.ok) throw new Error(`Adzuna responded with ${response.status} for ${country}`);
      const body = (await response.json()) as { results?: unknown };
      if (!Array.isArray(body.results)) throw new Error("Adzuna returned an unexpected format");
      for (const raw of body.results as Record<string, any>[]) {
        const title = str(raw.title);
        const company = str(raw.company?.display_name);
        const externalId = raw.id === undefined || raw.id === null ? null : `${country}-${raw.id}`;
        if (!title || !company || !externalId) continue;
        const contract = str(raw.contract_time) ?? "";
        const job = build({
          source: "Adzuna",
          externalId,
          title,
          company,
          location: str(raw.location?.display_name) ?? country.toUpperCase(),
          employmentType: employmentFrom(contract.replace("_", " ")),
          workMode: null,
          experienceLevel: levelFrom(title),
          categoryText: `${title} ${str(raw.category?.label) ?? ""}`,
          description: raw.description,
          applyUrl: raw.redirect_url,
          skills: [],
          postedAt: raw.created,
        });
        if (job) jobs.push(job);
      }
    }
    return jobs.slice(0, MAX_PER_FEED);
  },
};

const ARCWAY_USER_AGENT = "ArcwayJobsFeed/1.0";

/** Every feed the sync reads. Feeds marked as needing keys are skipped until those keys are set. */
export const FEEDS: FeedAdapter[] = [
  remotiveFeed,
  arbeitnowFeed,
  remoteOkFeed,
  weWorkRemotelyFeed,
  jobicyFeed,
  himalayasFeed,
  adzunaFeed,
];

/**
 * Imports every feed into external_jobs. A listing that a feed no longer returns is closed,
 * but only after that feed was read successfully, so an outage never empties the list.
 */
export async function syncExternalJobs(
  pool: Pool,
  options: { adapters?: FeedAdapter[]; fetchImpl?: typeof fetch; runAt?: Date } = {},
): Promise<SyncReport[]> {
  const adapters = options.adapters ?? FEEDS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const runAt = options.runAt ?? new Date();
  const reports: SyncReport[] = [];

  for (const adapter of adapters) {
    if (adapter.enabled && !adapter.enabled()) {
      reports.push({
        source: adapter.source,
        ok: false,
        skipped: true,
        imported: 0,
        closed: 0,
        error: "not set up (missing settings)",
      });
      continue;
    }
    let jobs: FeedJob[];
    try {
      jobs = await adapter.fetchJobs(fetchImpl);
      if (jobs.length === 0) throw new Error("The feed returned no usable listings");
    } catch (error) {
      reports.push({
        source: adapter.source,
        ok: false,
        imported: 0,
        closed: 0,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    let closed: number;
    try {
      closed = await writeFeed(pool, adapter.source, jobs, runAt);
    } catch (error) {
      // A database error for one feed leaves that feed's rows unchanged and does not stop the other feeds.
      reports.push({
        source: adapter.source,
        ok: false,
        imported: 0,
        closed: 0,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    reports.push({ source: adapter.source, ok: true, imported: jobs.length, closed });
  }

  return reports;
}

/** Saves one feed's listings and closes the ones it no longer lists, in a single transaction. */
async function writeFeed(
  pool: Pool,
  source: string,
  jobs: FeedJob[],
  runAt: Date,
): Promise<number> {
  return inTransaction(pool, async (client) => {
    for (const job of jobs) {
      await client.query(
        `INSERT INTO external_jobs (source, external_id, title, company, location, employment_type, work_mode,
                                      category, experience_level, skills, description, apply_url, posted_at,
                                      status, last_seen_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'Active', $14)
           ON CONFLICT (source, external_id) DO UPDATE SET
             title = EXCLUDED.title, company = EXCLUDED.company, location = EXCLUDED.location,
             employment_type = EXCLUDED.employment_type, work_mode = EXCLUDED.work_mode,
             category = EXCLUDED.category, experience_level = EXCLUDED.experience_level,
             skills = EXCLUDED.skills, description = EXCLUDED.description, apply_url = EXCLUDED.apply_url,
             posted_at = EXCLUDED.posted_at, status = 'Active', last_seen_at = EXCLUDED.last_seen_at`,
        [
          job.source,
          job.externalId,
          job.title,
          job.company,
          job.location,
          job.employmentType,
          job.workMode,
          job.category,
          job.experienceLevel,
          job.skills,
          job.description,
          job.applyUrl,
          job.postedAt,
          runAt,
        ],
      );
    }
    const result = await client.query(
      `UPDATE external_jobs SET status = 'Closed'
        WHERE source = $1 AND status = 'Active' AND last_seen_at < $2`,
      [source, runAt],
    );
    return result.rowCount ?? 0;
  });
}
