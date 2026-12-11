import type { Request, Response } from "express";
import type { Pool } from "pg";

export const ORGANISATION_INDUSTRIES = ["Technology", "Financial services", "Professional services", "Education"] as const;
export const ORGANISATION_SIZES = ["1–10 people", "11–50 people", "51–200 people", "201+ people"] as const;
export const ORGANISATION_ACCOUNT_TYPES = ["Company hiring team", "Recruitment agency", "Independent recruiter"] as const;

export interface OrganisationInput {
  name: string;
  industry: string;
  size: string;
  location: string;
  website: string | null;
  accountType: string;
}

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length >= min && trimmed.length <= max ? trimmed : null;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T | null {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : null;
}

/** Checks the organisation details from the employer sign-up form. Returns null if any value is invalid. */
export function parseOrganisation(input: unknown): OrganisationInput | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const name = text(raw.name, 2, 120);
  const industry = oneOf(raw.industry, ORGANISATION_INDUSTRIES);
  const size = oneOf(raw.size, ORGANISATION_SIZES);
  const location = text(raw.location, 2, 120);
  const accountType = oneOf(raw.accountType, ORGANISATION_ACCOUNT_TYPES);

  let website: string | null = null;
  if (raw.website !== undefined && raw.website !== null && raw.website !== "") {
    const candidate = text(raw.website, 4, 200);
    if (!candidate) return null;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      website = candidate;
    } catch {
      return null;
    }
  }

  if (!name || !industry || !size || !location || !accountType) return null;
  return { name, industry, size, location, website, accountType };
}

/** GET /api/employer/organisation: the organisation registered for the signed-in employer. */
export function organisationHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as { id: string };
    const { rows } = await pool.query(
      `SELECT name, industry, size, location, website, account_type, verification_status
         FROM organisations WHERE owner_id = $1`,
      [user.id],
    );
    const row = rows[0];
    if (!row) {
      res.status(404).json({ error: "No organisation profile was found for this account." });
      return;
    }
    res.json({
      organisation: {
        name: row.name,
        industry: row.industry,
        size: row.size,
        location: row.location,
        website: row.website,
        accountType: row.account_type,
        verificationStatus: row.verification_status,
      },
    });
  };
}
