import type { Request, Response } from "express";
import type { Pool } from "pg";
import type { CurrentUser } from "./session.js";
import { EXTERNAL_ID_OFFSET } from "./jobs.js";

export const APPLICATION_STATUSES = [
  "Draft",
  "Clicked Apply",
  "Submitted",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Successful",
  "Unsuccessful",
  "Withdrawn",
] as const;

/** An application as the applications page shows it. */
export interface ApplicationItem {
  id: number;
  jobId: number;
  title: string;
  company: string;
  source: string;
  method: "Direct" | "External";
  cv: string;
  status: string;
  note: string;
  applied: string;
  updated: string;
}

interface ApplicationRow {
  id: string;
  job_id: string;
  job_title: string;
  company: string;
  source: string;
  method: "Direct" | "External";
  cv_label: string;
  status: string;
  note: string;
  applied_at: Date;
  updated_at: Date;
}

const APPLICATION_COLUMNS =
  "id, job_id, job_title, company, source, method, cv_label, status, note, applied_at, updated_at";

function toApplication(row: ApplicationRow): ApplicationItem {
  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    title: row.job_title,
    company: row.company,
    source: row.source,
    method: row.method,
    cv: row.cv_label,
    status: row.status,
    note: row.note,
    applied: row.applied_at.toISOString(),
    updated: row.updated_at.toISOString(),
  };
}

/** Reads a positive whole number from the request, or returns null. */
function positiveInteger(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/** GET /api/applications: the signed-in professional's applications, most recent first. */
export function listApplicationsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows } = await pool.query<ApplicationRow>(
      `SELECT ${APPLICATION_COLUMNS} FROM applications WHERE user_id = $1 ORDER BY applied_at DESC`,
      [user.id],
    );
    res.json({ applications: rows.map(toApplication) });
  };
}

/**
 * POST /api/applications: apply to a job.
 * An employer job is a direct application and needs one of the professional's CVs.
 * An imported listing is recorded as an external referral; no CV is sent through Arcway.
 */
export function createApplicationHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const jobId = positiveInteger(req.body?.jobId);
    if (jobId === null) {
      res.status(400).json({ error: "Choose a job to apply for." });
      return;
    }
    const cvId = req.body?.cvId === undefined || req.body?.cvId === null ? null : positiveInteger(req.body.cvId);

    let job: { title: string; company: string; source: string; method: "Direct" | "External" };
    let cvLabel = "";
    let storedCvId: number | null = null;

    if (jobId > EXTERNAL_ID_OFFSET) {
      const { rows } = await pool.query<{ title: string; company: string; source: string }>(
        `SELECT title, company, source FROM external_jobs WHERE id = $1 AND status = 'Active'`,
        [jobId - EXTERNAL_ID_OFFSET],
      );
      if (!rows[0]) {
        res.status(404).json({ error: "This job is no longer available." });
        return;
      }
      job = { ...rows[0], method: "External" };
    } else {
      const { rows } = await pool.query<{ title: string; company: string }>(
        `SELECT j.title, o.name AS company
           FROM jobs j JOIN organisations o ON o.id = j.organisation_id
          WHERE j.id = $1 AND j.status = 'Active'`,
        [jobId],
      );
      if (!rows[0]) {
        res.status(404).json({ error: "This job is no longer available." });
        return;
      }
      if (cvId === null) {
        res.status(400).json({ error: "Choose one of your CVs to send with this application." });
        return;
      }
      const cv = await pool.query<{ id: string; name: string; version: number }>(
        "SELECT id, name, version FROM cvs WHERE id = $1 AND user_id = $2",
        [cvId, user.id],
      );
      if (!cv.rows[0]) {
        res.status(400).json({ error: "Choose one of your CVs to send with this application." });
        return;
      }
      storedCvId = Number(cv.rows[0].id);
      cvLabel = `${cv.rows[0].name} · v${cv.rows[0].version}`;
      job = { ...rows[0], source: "Arcway employer", method: "Direct" };
    }

    const initialStatus =
      job.method === "External" && req.body?.status === "Clicked Apply" ? "Clicked Apply" : "Submitted";
    const initialNote =
      initialStatus === "Clicked Apply" ? `Clicked Apply to open the listing on ${job.source}.` : "";

    const { rows } = await pool.query<ApplicationRow>(
      `INSERT INTO applications (user_id, job_id, job_title, company, source, method, cv_id, cv_label, status, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (user_id, job_id) DO NOTHING
       RETURNING ${APPLICATION_COLUMNS}`,
      [user.id, jobId, job.title, job.company, job.source, job.method, storedCvId, cvLabel, initialStatus, initialNote],
    );
    if (!rows[0]) {
      res.status(409).json({ error: "You have already applied for this job." });
      return;
    }
    res.status(201).json({ application: toApplication(rows[0]) });
  };
}

/**
 * PATCH /api/applications/:id: the professional can change the note on any of their applications.
 * The status is their own to record only for external referrals; for direct applications the
 * employer updates it.
 */
export function updateApplicationHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = positiveInteger(req.params.id);
    if (id === null) {
      res.status(404).json({ error: "This application could not be found." });
      return;
    }
    const note = req.body?.note;
    const status = req.body?.status;
    if (note !== undefined && (typeof note !== "string" || note.length > 2000)) {
      res.status(400).json({ error: "Check the note and try again." });
      return;
    }
    if (status !== undefined && !APPLICATION_STATUSES.includes(status)) {
      res.status(400).json({ error: "Choose a valid status." });
      return;
    }
    if (note === undefined && status === undefined) {
      res.status(400).json({ error: "Nothing to save." });
      return;
    }

    const existing = await pool.query<{ method: string }>(
      "SELECT method FROM applications WHERE id = $1 AND user_id = $2",
      [id, user.id],
    );
    if (!existing.rows[0]) {
      res.status(404).json({ error: "This application could not be found." });
      return;
    }
    if (status !== undefined && existing.rows[0].method !== "External") {
      res.status(400).json({ error: "The employer updates the status of a direct application." });
      return;
    }

    const { rows } = await pool.query<ApplicationRow>(
      `UPDATE applications
          SET note = COALESCE($3, note),
              status = COALESCE($4, status),
              updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING ${APPLICATION_COLUMNS}`,
      [id, user.id, note ?? null, status ?? null],
    );
    res.json({ application: toApplication(rows[0]) });
  };
}
