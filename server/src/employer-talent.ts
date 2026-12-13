import type { Request, Response } from "express";
import type { Pool } from "pg";
import type {
  ProfileCertification,
  ProfileEducation,
  ProfileExperience,
  ProfileProject,
} from "./profile.js";
import type { CurrentUser } from "./session.js";

export interface TalentProfile {
  id: string;
  name: string;
  headline: string;
  profession: string;
  industry: string;
  summary: string;
  skills: string[];
  experienceLevel: string;
  location: string;
  educationSummary: string;
  availability: string;
  arrangement: string;
  employmentTypes: string[];
  experience: ProfileExperience[];
  education: ProfileEducation[];
  projects: ProfileProject[];
  certifications: ProfileCertification[];
  portfolioLinks: string;
  languages: string;
  completeness: number;
  updatedAt: string;
}

export interface ShortlistEntry {
  professionalId: string;
  listName: string;
  note: string;
  savedAt: string;
  updatedAt: string;
  profile: TalentProfile;
}

interface TalentRow {
  id: string;
  full_name: string;
  onboarding_data: Record<string, unknown> | null;
  experience: unknown;
  education: unknown;
  projects: unknown;
  certifications: unknown;
  portfolio_links: string | null;
  languages: string | null;
  updated_at: Date;
}

interface ShortlistRow extends TalentRow {
  list_name: string;
  note: string;
  saved_at: Date;
  shortlist_updated_at: Date;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(data: Record<string, unknown>, key: string): string {
  const val = data[key];
  return typeof val === "string" ? val.trim() : "";
}

function strArr(data: Record<string, unknown>, key: string): string[] {
  const val = data[key];
  if (!Array.isArray(val)) return [];
  return val.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function computeCompleteness(
  data: Record<string, unknown>,
  experience: ProfileExperience[],
  education: ProfileEducation[],
  skills: string[],
  portfolioLinks: string,
): number {
  let score = 20; // account + visible profile
  if (str(data, "profession")) score += 15;
  if (str(data, "location")) score += 10;
  if (str(data, "experienceLevel")) score += 10;
  if (str(data, "summary")) score += 15;
  if (skills.length > 0) score += 10;
  if (experience.length > 0) score += 10;
  if (education.length > 0 || str(data, "education")) score += 5;
  if (portfolioLinks.trim()) score += 5;
  return Math.min(100, score);
}

function toTalentProfile(row: TalentRow): TalentProfile {
  const data = row.onboarding_data ?? {};
  const experience = asArray<ProfileExperience>(row.experience);
  const education = asArray<ProfileEducation>(row.education);
  const projects = asArray<ProfileProject>(row.projects);
  const certifications = asArray<ProfileCertification>(row.certifications);
  const portfolioLinks = (row.portfolio_links ?? "").trim();
  const languages = (row.languages ?? "").trim();

  const profession = str(data, "profession") || "General";
  const industry = str(data, "industry") || "";
  const summary = str(data, "summary") || "";
  const skills = str(data, "skills")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const experienceLevel = str(data, "experienceLevel") || "Not stated";
  const location = str(data, "location") || "Not stated";
  const availability = str(data, "availability") || "Open to opportunities";
  const workModes = strArr(data, "workModes");
  const employmentTypes = strArr(data, "employmentTypes");
  const arrangement = workModes.length > 0 ? workModes.join(" · ") : "Flexible";
  const headline =
    experience[0]?.role
      ? `${experience[0].role}${experience[0].employer ? ` at ${experience[0].employer}` : ""}`
      : profession !== "General"
        ? profession
        : "Professional";
  const educationSummary =
    education[0]?.qualification
      ? [education[0].qualification, education[0].institution].filter(Boolean).join(" · ")
      : str(data, "education") || "Not listed";

  return {
    id: row.id,
    name: row.full_name,
    headline,
    profession,
    industry,
    summary,
    skills,
    experienceLevel,
    location,
    educationSummary,
    availability,
    arrangement,
    employmentTypes,
    experience,
    education,
    projects,
    certifications,
    portfolioLinks,
    languages,
    completeness: computeCompleteness(data, experience, education, skills, portfolioLinks),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function getEmployerOrgId(pool: Pool, ownerId: string): Promise<string | null> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM organisations WHERE owner_id = $1 LIMIT 1`,
    [ownerId],
  );
  return rows[0]?.id ?? null;
}

const SELECT_TALENT = `
  SELECT u.id, u.full_name,
         po.data AS onboarding_data,
         pp.experience, pp.education, pp.projects, pp.certifications,
         pp.portfolio_links, pp.languages,
         GREATEST(COALESCE(pp.updated_at, u.created_at), COALESCE(po.updated_at, u.created_at)) AS updated_at
    FROM users u
    JOIN professional_profiles pp ON pp.user_id = u.id
    LEFT JOIN professional_onboarding po ON po.user_id = u.id
`;

/** GET /api/employer/talent: list professionals who have opted into employer visibility. Private contact details are never returned. */
export function listEmployerTalentHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const { rows } = await pool.query<TalentRow>(
      `${SELECT_TALENT}
        WHERE u.role = 'professional' AND pp.visible_to_employers = true
        ORDER BY updated_at DESC
        LIMIT 200`,
    );
    res.json({ professionals: rows.map(toTalentProfile) });
  };
}

/** GET /api/employer/talent/:id: fetch one discoverable professional (or an applicant to this employer's jobs). */
export function getEmployerTalentHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = typeof req.params.id === "string" ? req.params.id : "";
    if (!UUID_RE.test(id)) {
      res.status(404).json({ error: "This professional profile could not be found." });
      return;
    }

    const { rows } = await pool.query<TalentRow>(
      `SELECT u.id, u.full_name,
              po.data AS onboarding_data,
              pp.experience, pp.education, pp.projects, pp.certifications,
              pp.portfolio_links, pp.languages,
              GREATEST(COALESCE(pp.updated_at, u.created_at), COALESCE(po.updated_at, u.created_at)) AS updated_at
         FROM users u
         LEFT JOIN professional_profiles pp ON pp.user_id = u.id
         LEFT JOIN professional_onboarding po ON po.user_id = u.id
        WHERE u.id = $1 AND u.role = 'professional'
          AND (
            COALESCE(pp.visible_to_employers, false) = true
            OR EXISTS (
              SELECT 1
                FROM applications a
                JOIN jobs j ON j.id = a.job_id
                JOIN organisations o ON o.id = j.organisation_id
               WHERE a.user_id = u.id AND o.owner_id = $2
            )
          )
        LIMIT 1`,
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This professional profile is not available." });
      return;
    }
    res.json({ professional: toTalentProfile(rows[0]) });
  };
}

/** GET /api/employer/shortlist: list shortlisted professionals for the signed-in employer's organisation. */
export function listShortlistHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const orgId = await getEmployerOrgId(pool, user.id);
    if (!orgId) {
      res.json({ shortlist: [] });
      return;
    }
    const { rows } = await pool.query<ShortlistRow>(
      `SELECT u.id, u.full_name,
              po.data AS onboarding_data,
              pp.experience, pp.education, pp.projects, pp.certifications,
              pp.portfolio_links, pp.languages,
              GREATEST(COALESCE(pp.updated_at, u.created_at), COALESCE(po.updated_at, u.created_at)) AS updated_at,
              es.list_name, es.note, es.created_at AS saved_at, es.updated_at AS shortlist_updated_at
         FROM employer_shortlist es
         JOIN users u ON u.id = es.professional_id
         LEFT JOIN professional_profiles pp ON pp.user_id = u.id
         LEFT JOIN professional_onboarding po ON po.user_id = u.id
        WHERE es.organisation_id = $1
        ORDER BY es.created_at DESC`,
      [orgId],
    );
    const shortlist: ShortlistEntry[] = rows.map((row) => ({
      professionalId: row.id,
      listName: row.list_name,
      note: row.note,
      savedAt: row.saved_at.toISOString(),
      updatedAt: row.shortlist_updated_at.toISOString(),
      profile: toTalentProfile(row),
    }));
    res.json({ shortlist });
  };
}

/** POST /api/employer/shortlist: add a professional to the employer's shortlist. */
export function addShortlistHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const orgId = await getEmployerOrgId(pool, user.id);
    if (!orgId) {
      res.status(400).json({ error: "No organisation is linked to this employer account." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const professionalId = typeof body.professionalId === "string" ? body.professionalId.trim() : "";
    if (!UUID_RE.test(professionalId)) {
      res.status(400).json({ error: "Choose a valid professional to shortlist." });
      return;
    }
    const listName =
      typeof body.listName === "string" && body.listName.trim()
        ? body.listName.trim().slice(0, 60)
        : "All saved talent";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : "";

    const check = await pool.query<{ id: string }>(
      `SELECT u.id
         FROM users u
         LEFT JOIN professional_profiles pp ON pp.user_id = u.id
        WHERE u.id = $1 AND u.role = 'professional'
          AND (
            COALESCE(pp.visible_to_employers, false) = true
            OR EXISTS (
              SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id
               WHERE a.user_id = u.id AND j.organisation_id = $2
            )
          )
        LIMIT 1`,
      [professionalId, orgId],
    );
    if (!check.rows[0]) {
      res.status(404).json({ error: "This professional could not be shortlisted." });
      return;
    }

    await pool.query(
      `INSERT INTO employer_shortlist (organisation_id, professional_id, list_name, note)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organisation_id, professional_id)
       DO UPDATE SET list_name = EXCLUDED.list_name,
                     note = CASE WHEN EXCLUDED.note <> '' THEN EXCLUDED.note ELSE employer_shortlist.note END,
                     updated_at = now()`,
      [orgId, professionalId, listName, note],
    );
    res.status(201).json({ ok: true, professionalId });
  };
}

/** PATCH /api/employer/shortlist/:professionalId: update the private note or list name for a shortlisted professional. */
export function updateShortlistHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const orgId = await getEmployerOrgId(pool, user.id);
    if (!orgId) {
      res.status(404).json({ error: "Shortlist entry not found." });
      return;
    }
    const professionalId =
      typeof req.params.professionalId === "string" ? req.params.professionalId : "";
    if (!UUID_RE.test(professionalId)) {
      res.status(404).json({ error: "Shortlist entry not found." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const listName =
      typeof body.listName === "string" && body.listName.trim()
        ? body.listName.trim().slice(0, 60)
        : null;
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 1000) : null;

    if (listName === null && note === null) {
      res.status(400).json({ error: "Provide a note or list name to update." });
      return;
    }

    const { rows } = await pool.query<{ professional_id: string; list_name: string; note: string }>(
      `UPDATE employer_shortlist
          SET list_name = COALESCE($3, list_name),
              note = COALESCE($4, note),
              updated_at = now()
        WHERE organisation_id = $1 AND professional_id = $2
        RETURNING professional_id, list_name, note`,
      [orgId, professionalId, listName, note],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "Shortlist entry not found." });
      return;
    }
    res.json({ ok: true, listName: rows[0].list_name, note: rows[0].note });
  };
}

/** DELETE /api/employer/shortlist/:professionalId: remove a professional from the shortlist. */
export function removeShortlistHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const orgId = await getEmployerOrgId(pool, user.id);
    if (!orgId) {
      res.json({ ok: true });
      return;
    }
    const professionalId =
      typeof req.params.professionalId === "string" ? req.params.professionalId : "";
    if (!UUID_RE.test(professionalId)) {
      res.status(404).json({ error: "Shortlist entry not found." });
      return;
    }
    await pool.query(
      `DELETE FROM employer_shortlist WHERE organisation_id = $1 AND professional_id = $2`,
      [orgId, professionalId],
    );
    res.json({ ok: true });
  };
}
