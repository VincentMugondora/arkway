import type { Request, Response } from "express";
import type { Pool } from "pg";
import { findSessionUser, readSessionToken } from "./session.js";
import { loadCandidateMatchProfile, scoreJobForCandidate, type CandidateMatchProfile } from "./matching.js";

export const JOB_CATEGORIES = [
  "Product and UI/UX Design",
  "Software Development",
  "Finance and Accounting",
  "Digital Marketing",
] as const;
export const JOB_WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;
export const JOB_EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Internship"] as const;
export const JOB_EXPERIENCE_LEVELS = ["Entry level", "Mid-level", "Senior", "Leadership"] as const;
export const JOB_STATUSES = ["Active", "Paused", "Closed"] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export interface JobInput {
  title: string;
  description: string;
  location: string;
  workMode: string;
  employmentType: string;
  category: string;
  experienceLevel: string;
  skills: string[];
  deadline: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  positions: number;
  responsibilities: string;
  qualifications: string;
  additionalInstructions: string;
}

/** An optional whole number between min and max. Returns undefined when missing, null when invalid. */
function optionalInt(value: unknown, min: number, max: number): number | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const number = typeof value === "string" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isInteger(number) || number < min || number > max) return null;
  return number;
}

/** Optional long text. Empty when missing. Returns null when too long or not text. */
function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | null {
  return typeof value === "string" && (options as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

/** Checks a job posting. Returns null if any required value is invalid. */
export function parseJob(input: unknown): JobInput | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;

  const title = text(raw.title, 2, 120);
  const description = text(raw.description, 10, 5000);
  const location = text(raw.location, 2, 120);
  const workMode = oneOf(raw.workMode, JOB_WORK_MODES);
  const employmentType = oneOf(raw.employmentType, JOB_EMPLOYMENT_TYPES);
  const category = oneOf(raw.category, JOB_CATEGORIES);
  const experienceLevel = oneOf(raw.experienceLevel, JOB_EXPERIENCE_LEVELS);
  if (
    !title ||
    !description ||
    !location ||
    !workMode ||
    !employmentType ||
    !category ||
    !experienceLevel
  ) {
    return null;
  }

  // Skills are optional, but each one must be short and the list stays small.
  let skills: string[] = [];
  if (raw.skills !== undefined) {
    if (!Array.isArray(raw.skills) || raw.skills.length > 10) return null;
    skills = [];
    for (const item of raw.skills) {
      const skill = text(item, 1, 40);
      if (!skill) return null;
      skills.push(skill);
    }
  }

  // The deadline is optional. When given, it must be a real calendar date (YYYY-MM-DD).
  let deadline: string | null = null;
  if (raw.deadline !== undefined && raw.deadline !== null && raw.deadline !== "") {
    if (typeof raw.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.deadline)) return null;
    const date = new Date(`${raw.deadline}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw.deadline)
      return null;
    deadline = raw.deadline;
  }

  // Salary is optional. When both ends are given, the minimum cannot be above the maximum.
  const salaryMin = optionalInt(raw.salaryMin, 0, 100_000_000);
  const salaryMax = optionalInt(raw.salaryMax, 0, 100_000_000);
  if (salaryMin === null || salaryMax === null) return null;
  if (salaryMin !== undefined && salaryMax !== undefined && salaryMin > salaryMax) return null;

  // Number of positions is optional and defaults to 1.
  const positions = optionalInt(raw.positions, 1, 50);
  if (positions === null) return null;

  const responsibilities = optionalText(raw.responsibilities, 3000);
  const qualifications = optionalText(raw.qualifications, 3000);
  const additionalInstructions = optionalText(raw.additionalInstructions, 3000);
  if (responsibilities === null || qualifications === null || additionalInstructions === null) return null;

  return {
    title,
    description,
    location,
    workMode,
    employmentType,
    category,
    experienceLevel,
    skills,
    deadline,
    salaryMin: salaryMin ?? null,
    salaryMax: salaryMax ?? null,
    positions: positions ?? 1,
    responsibilities,
    qualifications,
    additionalInstructions,
  };
}

/**
 * Imported listings (external_jobs) get ids above this offset, so they never clash with employer job ids.
 * An imported listing's API id is EXTERNAL_ID_OFFSET + its external_jobs id.
 */
export const EXTERNAL_ID_OFFSET = 1_000_000_000;

/** The job shape the app uses, enriched with match score and reasons when a professional is signed in. */
function toJob(row: Record<string, unknown>, candidate: CandidateMatchProfile | null = null) {
  const base = {
    id: Number(row.id),
    title: String(row.title ?? ""),
    company: String(row.company ?? ""),
    location: String(row.location ?? ""),
    type: String(row.employment_type ?? "Not stated"),
    mode: String(row.work_mode ?? "Not stated"),
    category: String(row.category ?? ""),
    level: String(row.experience_level ?? "Not stated"),
    skills: Array.isArray(row.skills) ? (row.skills as string[]) : [],
    description: String(row.description ?? ""),
    deadline: row.deadline ?? null,
    posted: row.created_at,
    status: row.status,
    /** Where the listing came from: "Arcway employer" or the name of the job site. */
    source: row.source,
    salaryMin: row.salary_min ?? null,
    salaryMax: row.salary_max ?? null,
    positions: row.positions ?? null,
    responsibilities: row.responsibilities ?? "",
    qualifications: row.qualifications ?? "",
    additionalInstructions: row.additional_instructions ?? "",
    /** True for listings from other job sites. Applying happens on their page. */
    external: row.apply_url !== null,
    applyUrl: row.apply_url ?? null,
  };
  if (!candidate) {
    return { ...base, match: null, matchReasons: [], matchGaps: [] };
  }
  const scored = scoreJobForCandidate(base, candidate);
  return { ...base, ...scored };
}

async function optionalCandidateProfile(pool: Pool, req: Request): Promise<CandidateMatchProfile | null> {
  const token = readSessionToken(req);
  if (!token) return null;
  const user = await findSessionUser(pool, token);
  if (!user || user.role !== "professional") return null;
  return loadCandidateMatchProfile(pool, user.id);
}

// Both queries return these columns in this order, so they can be combined with UNION ALL.
const JOB_COLUMNS = `
  j.id, j.title, j.description, j.location, j.work_mode, j.employment_type, j.category,
  j.experience_level, j.skills, to_char(j.deadline, 'YYYY-MM-DD') AS deadline, j.status,
  j.created_at, o.name AS company, 'Arcway employer'::text AS source, NULL::text AS apply_url,
  j.salary_min, j.salary_max, j.positions, j.responsibilities, j.qualifications, j.additional_instructions`;

const EXTERNAL_COLUMNS = `
  (${EXTERNAL_ID_OFFSET} + e.id) AS id, e.title, e.description, e.location, e.work_mode, e.employment_type,
  e.category, e.experience_level, e.skills, NULL::text AS deadline, e.status,
  COALESCE(e.posted_at, e.created_at) AS created_at, e.company, e.source, e.apply_url,
  NULL::integer AS salary_min, NULL::integer AS salary_max, NULL::integer AS positions,
  NULL::text AS responsibilities, NULL::text AS qualifications, NULL::text AS additional_instructions`;

/** Marks any Active employer listings whose deadline is in the past as Closed. */
export async function closeExpiredJobs(pool: Pool): Promise<number> {
  const result = await pool.query(
    `UPDATE jobs
        SET status = 'Closed'
      WHERE status = 'Active'
        AND deadline IS NOT NULL
        AND deadline < CURRENT_DATE`,
  );
  return result.rowCount ?? 0;
}

/** GET /api/jobs: active listings (not past their deadline) from employers and other job sites, newest first. Public. */
export function listJobsHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const [result, candidate] = await Promise.all([
      pool.query(
        `SELECT * FROM (
           SELECT ${JOB_COLUMNS}
             FROM jobs j JOIN organisations o ON o.id = j.organisation_id
            WHERE j.status = 'Active'
              AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)
           UNION ALL
           SELECT ${EXTERNAL_COLUMNS}
             FROM external_jobs e
            WHERE e.status = 'Active'
         ) listing
         ORDER BY created_at DESC
         LIMIT 200`,
      ),
      optionalCandidateProfile(pool, req),
    ]);
    res.json({ jobs: result.rows.map((row) => toJob(row, candidate)) });
  };
}

/** GET /api/jobs/:id: one active listing (not past its deadline), from employers or from another job site. */
export function jobDetailHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This job could not be found." });
      return;
    }
    const isExternal = id > EXTERNAL_ID_OFFSET;
    const [{ rows }, candidate] = await Promise.all([
      isExternal
        ? pool.query(
            `SELECT ${EXTERNAL_COLUMNS}
               FROM external_jobs e
              WHERE e.id = $1 AND e.status = 'Active'`,
            [id - EXTERNAL_ID_OFFSET],
          )
        : pool.query(
            `SELECT ${JOB_COLUMNS}
               FROM jobs j JOIN organisations o ON o.id = j.organisation_id
              WHERE j.id = $1
                AND j.status = 'Active'
                AND (j.deadline IS NULL OR j.deadline >= CURRENT_DATE)`,
            [id],
          ),
      optionalCandidateProfile(pool, req),
    ]);
    if (!rows[0]) {
      res.status(404).json({ error: "This job could not be found." });
      return;
    }
    res.json({ job: toJob(rows[0], candidate) });
  };
}

/** GET /api/employer/jobs: every listing from the signed-in employer's organisation, including paused and closed ones. */
export function employerJobsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as { id: string };
    const { rows } = await pool.query(
      `SELECT ${JOB_COLUMNS},
              (SELECT count(*)::int FROM applications a WHERE a.job_id = j.id) AS applicant_count
         FROM jobs j JOIN organisations o ON o.id = j.organisation_id
        WHERE o.owner_id = $1
        ORDER BY j.created_at DESC`,
      [user.id],
    );
    res.json({
      jobs: rows.map((row) => ({
        ...toJob(row),
        applicants: Number(row.applicant_count ?? 0),
      })),
    });
  };
}

/** POST /api/employer/jobs: publish a listing for the signed-in employer's organisation. */
export function createJobHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const job = parseJob(req.body);
    if (!job) {
      res.status(400).json({ error: "Check the job details and try again." });
      return;
    }
    const user = res.locals.user as { id: string };
    const { rows } = await pool.query(
      `INSERT INTO jobs (organisation_id, title, description, location, work_mode, employment_type,
                         category, experience_level, skills, deadline, salary_min, salary_max, positions,
                         responsibilities, qualifications, additional_instructions)
       SELECT o.id, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16
         FROM organisations o WHERE o.owner_id = $1
       RETURNING id`,
      [
        user.id,
        job.title,
        job.description,
        job.location,
        job.workMode,
        job.employmentType,
        job.category,
        job.experienceLevel,
        job.skills,
        job.deadline,
        job.salaryMin,
        job.salaryMax,
        job.positions,
        job.responsibilities,
        job.qualifications,
        job.additionalInstructions,
      ],
    );
    if (!rows[0]) {
      res.status(400).json({ error: "Create your organisation profile before posting a job." });
      return;
    }
    res.status(201).json({ id: Number(rows[0].id) });
  };
}

/** PATCH /api/employer/jobs/:id: pause, reopen or close one of the organisation's listings. */
export function updateJobStatusHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const status = oneOf(req.body?.status, JOB_STATUSES);
    if (!Number.isInteger(id) || id <= 0 || !status) {
      res.status(400).json({ error: "Check the job details and try again." });
      return;
    }
    const user = res.locals.user as { id: string };
    const { rowCount } = await pool.query(
      `UPDATE jobs j SET status = $3, updated_at = now()
         FROM organisations o
        WHERE j.id = $1 AND j.organisation_id = o.id AND o.owner_id = $2`,
      [id, user.id, status],
    );
    if (!rowCount) {
      res.status(404).json({ error: "This job could not be found." });
      return;
    }
    res.json({ ok: true }); 
  };
}
