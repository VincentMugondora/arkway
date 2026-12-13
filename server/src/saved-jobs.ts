import type { Request, Response } from "express";
import type { Pool } from "pg";
import type { CurrentUser } from "./session.js";

function positiveInteger(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** GET /api/saved-jobs: list the signed-in professional's saved job ids, newest first. */
export function listSavedJobsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows } = await pool.query<{ job_id: string }>(
      "SELECT job_id FROM saved_jobs WHERE user_id = $1 ORDER BY saved_at DESC",
      [user.id],
    );
    res.json({ jobIds: rows.map((row) => Number(row.job_id)) });
  };
}

/** POST /api/saved-jobs: bookmark a job for the signed-in professional. */
export function saveJobHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const jobId = positiveInteger(req.body?.jobId);
    if (jobId === null) {
      res.status(400).json({ error: "Choose a job to save." });
      return;
    }
    await pool.query(
      `INSERT INTO saved_jobs (user_id, job_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, job_id) DO NOTHING`,
      [user.id, jobId],
    );
    res.status(201).json({ jobId });
  };
}

/** DELETE /api/saved-jobs/:jobId: remove a bookmarked job for the signed-in professional. */
export function removeSavedJobHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const jobId = positiveInteger(req.params.jobId);
    if (jobId === null) {
      res.status(400).json({ error: "Invalid job id." });
      return;
    }
    await pool.query("DELETE FROM saved_jobs WHERE user_id = $1 AND job_id = $2", [user.id, jobId]);
    res.json({ ok: true });
  };
}
