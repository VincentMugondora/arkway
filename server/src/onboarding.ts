import type { Request, Response } from "express";
import type { Pool } from "pg";
import { loadUserById, publicUser, type CurrentUser } from "./session.js";

export const ONBOARDING_STEPS = 5;

const INDUSTRIES = ["Financial technology", "Technology", "Professional services", "Education"] as const;
const EXPERIENCE_LEVELS = ["Entry level", "Mid-level", "Senior", "Leadership"] as const;
const EDUCATION_LEVELS = ["Secondary school", "Certificate or diploma", "Bachelor's degree", "Postgraduate degree"] as const;
const PREFERRED_INDUSTRIES = ["Technology and fintech", "Professional services", "Education", "Any industry"] as const;
const PREFERRED_EXPERIENCE = ["Entry level", "Mid-level and senior", "Leadership"] as const;
const WORK_PREFERENCES = ["Remote", "Hybrid", "On-site", "Full-time", "Part-time", "Contract"] as const;

type FieldSpec =
  | { kind: "text"; max: number }
  | { kind: "choice"; options: readonly string[] }
  | { kind: "choices"; options: readonly string[]; max: number };

/** Every answer the onboarding flow may save. Anything else is rejected. */
export const ONBOARDING_FIELDS: Record<string, FieldSpec> = {
  profession: { kind: "text", max: 120 },
  location: { kind: "text", max: 120 },
  desiredTitles: { kind: "text", max: 200 },
  preferredLocations: { kind: "text", max: 200 },
  industry: { kind: "choice", options: INDUSTRIES },
  experienceLevel: { kind: "choice", options: EXPERIENCE_LEVELS },
  educationLevel: { kind: "choice", options: EDUCATION_LEVELS },
  profileMethod: { kind: "choice", options: ["upload", "manual"] },
  preferredIndustries: { kind: "choice", options: PREFERRED_INDUSTRIES },
  preferredExperience: { kind: "choice", options: PREFERRED_EXPERIENCE },
  workPreferences: { kind: "choices", options: WORK_PREFERENCES, max: 10 },
  // Profile summary and skills, edited on the profile page. Skills are typed as a comma-separated list.
  summary: { kind: "text", max: 1000 },
  skills: { kind: "text", max: 500 },
};

/** Answers the profile page edits. They do not count toward onboarding or profile completion. */
export const PROFILE_ONLY_FIELDS: readonly string[] = ["summary", "skills"];

/** The answers that make up onboarding and profile completion. */
export const COMPLETION_FIELDS = Object.keys(ONBOARDING_FIELDS).filter(
  (key) => !PROFILE_ONLY_FIELDS.includes(key),
);

/** Fields that must be filled in before onboarding can be finished. */
export const REQUIRED_FIELDS = ["profession", "location", "experienceLevel"] as const;

export type OnboardingData = Record<string, string | string[]>;

/**
 * Checks a partial set of answers. Empty text and empty choices are allowed, so people can
 * save before finishing. Returns the cleaned values, or an error message.
 */
export function parseOnboardingData(input: unknown): { data: OnboardingData } | { error: string } {
  if (input === undefined) return { data: {} };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "Onboarding answers must be an object." };
  }
  const data: OnboardingData = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const spec = ONBOARDING_FIELDS[key];
    if (!spec) return { error: `Unknown onboarding field: ${key}.` };

    if (spec.kind === "text") {
      if (typeof value !== "string") return { error: `${key} must be text.` };
      const trimmed = value.trim();
      if (trimmed.length > spec.max) return { error: `${key} is too long.` };
      data[key] = trimmed;
    } else if (spec.kind === "choice") {
      if (typeof value !== "string") return { error: `${key} has an invalid value.` };
      if (value !== "" && !spec.options.includes(value)) return { error: `${key} has an invalid value.` };
      data[key] = value;
    } else {
      if (!Array.isArray(value) || value.length > spec.max) return { error: `${key} has an invalid value.` };
      if (!value.every((item) => typeof item === "string" && spec.options.includes(item))) {
        return { error: `${key} has an invalid value.` };
      }
      data[key] = [...new Set(value as string[])];
    }
  }
  return { data };
}

export function missingRequiredFields(data: OnboardingData): string[] {
  return REQUIRED_FIELDS.filter((field) => {
    const value = data[field];
    return typeof value !== "string" || value.trim() === "";
  });
}

function parseStep(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= ONBOARDING_STEPS
    ? (value as number)
    : null;
}

interface OnboardingRow {
  step: number;
  data: OnboardingData;
  completed_at: Date | null;
}

async function ensureRow(pool: Pool, userId: string): Promise<void> {
  await pool.query("INSERT INTO professional_onboarding (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [
    userId,
  ]);
}

async function saveProgress(pool: Pool, userId: string, step: number, data: OnboardingData): Promise<OnboardingRow> {
  const { rows } = await pool.query<OnboardingRow>(
    `INSERT INTO professional_onboarding (user_id, step, data) VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (user_id) DO UPDATE
       SET step = EXCLUDED.step,
           data = professional_onboarding.data || EXCLUDED.data,
           updated_at = now()
     RETURNING step, data, completed_at`,
    [userId, step, JSON.stringify(data)],
  );
  return rows[0];
}

/** Routes for /api/onboarding. Mounted behind requireAuth and requireRole("professional"). */
export function onboardingHandlers(pool: Pool) {
  return {
    get: async (_req: Request, res: Response) => {
      const user = res.locals.user as CurrentUser;
      await ensureRow(pool, user.id);
      const { rows } = await pool.query<OnboardingRow>(
        "SELECT step, data, completed_at FROM professional_onboarding WHERE user_id = $1",
        [user.id],
      );
      const row = rows[0];
      res.json({
        user: publicUser(user),
        step: row.step,
        completed: row.completed_at !== null,
        data: row.data,
      });
    },

    save: async (req: Request, res: Response) => {
      const user = res.locals.user as CurrentUser;
      const step = parseStep(req.body?.step);
      if (!step) {
        res.status(400).json({ error: "Choose a valid onboarding step." });
        return;
      }
      const parsed = parseOnboardingData(req.body?.data);
      if ("error" in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      await ensureRow(pool, user.id);
      const row = await saveProgress(pool, user.id, step, parsed.data);
      res.json({ step: row.step, data: row.data, completed: row.completed_at !== null });
    },

    complete: async (req: Request, res: Response) => {
      const user = res.locals.user as CurrentUser;
      const parsed = parseOnboardingData(req.body?.data);
      if ("error" in parsed) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      await ensureRow(pool, user.id);
      const row = await saveProgress(pool, user.id, ONBOARDING_STEPS, parsed.data);
      const missing = missingRequiredFields(row.data);
      if (missing.length > 0) {
        res.status(400).json({
          error: "Add your profession, location and experience level before finishing.",
          missing,
        });
        return;
      }
      await pool.query(
        "UPDATE professional_onboarding SET completed_at = COALESCE(completed_at, now()) WHERE user_id = $1",
        [user.id],
      );
      const current = await loadUserById(pool, user.id);
      res.json({ user: current ? publicUser(current) : null });
    },
  };
}
