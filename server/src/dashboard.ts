import type { Request, Response } from "express";
import type { Pool } from "pg";
import { missingRequiredFields, ONBOARDING_FIELDS, type OnboardingData } from "./onboarding.js";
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
  };
}

function isFilled(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === "string" && value.trim() !== "";
}

export function summariseProfile(data: OnboardingData, completed: boolean) {
  const keys = Object.keys(ONBOARDING_FIELDS);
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
         (SELECT count(*) FROM jobs WHERE status = 'Active')
         + (SELECT count(*) FROM external_jobs WHERE status = 'Active') AS open_jobs,
         (SELECT count(*) FROM jobs WHERE status = 'Active' AND created_at >= now() - interval '7 days')
         + (SELECT count(*) FROM external_jobs WHERE status = 'Active' AND created_at >= now() - interval '7 days')
         AS new_jobs`,
    );

    const { rows: applicationRows } = await pool.query<{ total: string; new_this_week: string }>(
      `SELECT count(*) AS total,
              count(*) FILTER (WHERE applied_at >= now() - interval '7 days') AS new_this_week
         FROM applications
        WHERE user_id = $1`,
      [user.id],
    );

    const summary: DashboardSummary = {
      profile,
      openJobs: Number(countRows[0].open_jobs),
      newJobsThisWeek: Number(countRows[0].new_jobs),
      applications: {
        total: Number(applicationRows[0].total),
        newThisWeek: Number(applicationRows[0].new_this_week),
      },
    };
    res.json(summary);
  };
}
