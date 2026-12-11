import type { Request, Response } from "express";
import type { Pool } from "pg";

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
}

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | null {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : null;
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
  if (!title || !description || !location || !workMode || !employmentType || !category || !experienceLevel) {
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
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw.deadline) return null;
    deadline = raw.deadline;
  }

  return { title, description, location, workMode, employmentType, category, experienceLevel, skills, deadline };
}

/** The job shape the app uses. Match scores need the matching step, so they are not sent yet. */
function toJob(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    title: row.title,
    company: row.company,
    location: row.location,
    type: row.employment_type,
    mode: row.work_mode,
    category: row.category,
    level: row.experience_level,
    skills: row.skills ?? [],
    description: row.description,
    deadline: row.deadline ?? null,
    posted: row.created_at,
    status: row.status,
  };
}

const JOB_COLUMNS = `
  j.id, j.title, j.description, j.location, j.work_mode, j.employment_type, j.category,
  j.experience_level, j.skills, to_char(j.deadline, 'YYYY-MM-DD') AS deadline, j.status,
  j.created_at, o.name AS company`;

/** GET /api/jobs: active listings, newest first. Public, so people can browse before signing up. */
export function listJobsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const { rows } = await pool.query(
      `SELECT ${JOB_COLUMNS}
         FROM jobs j JOIN organisations o ON o.id = j.organisation_id
        WHERE j.status = 'Active'
        ORDER BY j.created_at DESC
        LIMIT 200`,
    );
    res.json({ jobs: rows.map(toJob) });
  };
}

/** GET /api/jobs/:id: one active listing. */
export function jobDetailHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This job could not be found." });
      return;
    }
    const { rows } = await pool.query(
      `SELECT ${JOB_COLUMNS}
         FROM jobs j JOIN organisations o ON o.id = j.organisation_id
        WHERE j.id = $1 AND j.status = 'Active'`,
      [id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This job could not be found." });
      return;
    }
    res.json({ job: toJob(rows[0]) });
  };
}

/** GET /api/employer/jobs: every listing from the signed-in employer's organisation, including paused and closed ones. */
export function employerJobsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as { id: string };
    const { rows } = await pool.query(
      `SELECT ${JOB_COLUMNS}
         FROM jobs j JOIN organisations o ON o.id = j.organisation_id
        WHERE o.owner_id = $1
        ORDER BY j.created_at DESC`,
      [user.id],
    );
    res.json({ jobs: rows.map(toJob) });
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
                         category, experience_level, skills, deadline)
       SELECT o.id, $2, $3, $4, $5, $6, $7, $8, $9, $10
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
