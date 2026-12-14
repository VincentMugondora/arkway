import type { Request, Response } from "express";
import type { Pool } from "pg";
import { COMPLETION_FIELDS, missingRequiredFields, type OnboardingData } from "./onboarding.js";
import type { CurrentUser } from "./session.js";

/** The figures the professional dashboard shows. Each one is read from the database. */
export interface DashboardSummary {
  profile: {
    completed: boolean;
    /** How many of the onboarding answers have been filled in. */
    filled: number;
    total: number;
    percent: number;
    /** Required answers still missing, such as "location". */
    missingRequired: string[];
  };
  openJobs: number;
  newJobsThisWeek: number;
  /** The professional's own applications. */
  applications: {
    total: number;
    newThisWeek: number;
    /** How many applications are at each stage of the pipeline. */
    pipeline: { submitted: number; review: number; interview: number };
  };
  /** The professional's own CVs, and the most recently updated one. */
  cvs: {
    total: number;
    latest: { id: number; name: string; updated: string } | null;
  };
}

function isFilled(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === "string" && value.trim() !== "";
}

export function summariseProfile(data: OnboardingData, completed: boolean) {
  const keys = COMPLETION_FIELDS;
  const filled = keys.filter((key) => isFilled(data[key])).length;
  return {
    completed,
    filled,
    total: keys.length,
    percent: Math.round((filled / keys.length) * 100),
    missingRequired: missingRequiredFields(data),
  };
}

/** GET /api/dashboard: the signed-in professional's onboarding progress and the live listing counts. */
export function dashboardHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows: profileRows } = await pool.query<{ data: OnboardingData; completed_at: Date | null }>(
      "SELECT data, completed_at FROM professional_onboarding WHERE user_id = $1",
      [user.id],
    );
    const profile = summariseProfile(profileRows[0]?.data ?? {}, profileRows[0]?.completed_at != null);

    const { rows: countRows } = await pool.query<{ open_jobs: number; new_jobs: number }>(
      `SELECT
         (SELECT count(*) FROM jobs WHERE status = 'Active' AND (deadline IS NULL OR deadline >= CURRENT_DATE))
         + (SELECT count(*) FROM external_jobs WHERE status = 'Active') AS open_jobs,
         (SELECT count(*) FROM jobs WHERE status = 'Active' AND (deadline IS NULL OR deadline >= CURRENT_DATE) AND created_at >= now() - interval '7 days')
         + (SELECT count(*) FROM external_jobs WHERE status = 'Active' AND created_at >= now() - interval '7 days')
         AS new_jobs`,
    );

    const { rows: applicationRows } = await pool.query<{
      total: string;
      new_this_week: string;
      submitted: string;
      review: string;
      interview: string;
    }>(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE applied_at >= now() - interval '7 days') AS new_this_week,
              count(*) FILTER (WHERE status = 'Submitted') AS submitted,
              count(*) FILTER (WHERE status IN ('Under Review', 'Shortlisted')) AS review,
              count(*) FILTER (WHERE status = 'Interview') AS interview
         FROM applications
        WHERE user_id = $1`,
      [user.id],
    );

    const { rows: cvRows } = await pool.query<{ id: string; name: string; updated_at: Date | null }>(
      `SELECT id, name, updated_at FROM cvs WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      [user.id],
    );
    const { rows: cvCountRows } = await pool.query<{ total: string }>(
      "SELECT count(*) AS total FROM cvs WHERE user_id = $1",
      [user.id],
    );

    const summary: DashboardSummary = {
      profile,
      openJobs: Number(countRows[0].open_jobs),
      newJobsThisWeek: Number(countRows[0].new_jobs),
      applications: {
        total: Number(applicationRows[0].total),
        newThisWeek: Number(applicationRows[0].new_this_week),
        pipeline: {
          submitted: Number(applicationRows[0].submitted),
          review: Number(applicationRows[0].review),
          interview: Number(applicationRows[0].interview),
        },
      },
      cvs: {
        total: Number(cvCountRows[0].total),
        latest: cvRows[0]
          ? {
              id: Number(cvRows[0].id),
              name: cvRows[0].name,
              updated: cvRows[0].updated_at!.toISOString(),
            }
          : null,
      },
    };
    res.json(summary);
  };
}
