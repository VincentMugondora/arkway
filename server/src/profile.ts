import type { Request, Response } from "express";
import type { Pool } from "pg";
import type { CurrentUser } from "./session.js";

export interface ProfileExperience {
  role: string;
  employer: string;
  start: string;
  end: string;
  description: string;
}

export interface ProfileEducation {
  qualification: string;
  institution: string;
  year: string;
}

export interface ProfileProject {
  title: string;
  summary: string;
}

export interface ProfileCertification {
  name: string;
  issuer: string;
  year: string;
}

export interface ProfileDetails {
  visibleToEmployers: boolean;
  experience: ProfileExperience[];
  education: ProfileEducation[];
  projects: ProfileProject[];
  certifications: ProfileCertification[];
  portfolioLinks: string;
  languages: string;
}

interface ProfileRow {
  visible_to_employers: boolean;
  experience: unknown;
  education: unknown;
  projects: unknown;
  certifications: unknown;
  portfolio_links: string;
  languages: string;
}

export function emptyProfileDetails(): ProfileDetails {
  return {
    visibleToEmployers: false,
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    portfolioLinks: "",
    languages: "",
  };
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

function parseExperience(input: unknown): ProfileExperience[] | null {
  if (!Array.isArray(input) || input.length > 20) return null;
  const out: ProfileExperience[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    const role = text(raw.role ?? "", 120);
    const employer = text(raw.employer ?? "", 120);
    const start = text(raw.start ?? "", 20);
    const end = text(raw.end ?? "", 20);
    const description = text(raw.description ?? "", 2000);
    if (role === null || employer === null || start === null || end === null || description === null) return null;
    if (role || employer || description) out.push({ role, employer, start, end, description });
  }
  return out;
}

function parseEducation(input: unknown): ProfileEducation[] | null {
  if (!Array.isArray(input) || input.length > 10) return null;
  const out: ProfileEducation[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    const qualification = text(raw.qualification ?? "", 120);
    const institution = text(raw.institution ?? "", 120);
    const year = text(raw.year ?? "", 20);
    if (qualification === null || institution === null || year === null) return null;
    if (qualification || institution) out.push({ qualification, institution, year });
  }
  return out;
}

function parseProjects(input: unknown): ProfileProject[] | null {
  if (!Array.isArray(input) || input.length > 15) return null;
  const out: ProfileProject[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    const title = text(raw.title ?? "", 120);
    const summary = text(raw.summary ?? "", 500);
    if (title === null || summary === null) return null;
    if (title || summary) out.push({ title, summary });
  }
  return out;
}

function parseCertifications(input: unknown): ProfileCertification[] | null {
  if (!Array.isArray(input) || input.length > 15) return null;
  const out: ProfileCertification[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    const name = text(raw.name ?? "", 120);
    const issuer = text(raw.issuer ?? "", 120);
    const year = text(raw.year ?? "", 20);
    if (name === null || issuer === null || year === null) return null;
    if (name || issuer) out.push({ name, issuer, year });
  }
  return out;
}

function toProfileDetails(row: ProfileRow | undefined): ProfileDetails {
  if (!row) return emptyProfileDetails();
  return {
    visibleToEmployers: Boolean(row.visible_to_employers),
    experience: parseExperience(row.experience) ?? [],
    education: parseEducation(row.education) ?? [],
    projects: parseProjects(row.projects) ?? [],
    certifications: parseCertifications(row.certifications) ?? [],
    portfolioLinks: row.portfolio_links ?? "",
    languages: row.languages ?? "",
  };
}

/** Loads the professional's stored structured profile details (never throws if row does not exist yet). */
export async function loadProfileDetails(pool: Pool, userId: string): Promise<ProfileDetails> {
  const { rows } = await pool.query<ProfileRow>(
    `SELECT visible_to_employers, experience, education, projects, certifications, portfolio_links, languages
       FROM professional_profiles
      WHERE user_id = $1`,
    [userId],
  );
  return toProfileDetails(rows[0]);
}

/** GET /api/profile: return the signed-in professional's structured profile details. */
export function getProfileHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const profile = await loadProfileDetails(pool, user.id);
    res.json({ profile });
  };
}

/** PUT /api/profile: save any subset of the signed-in professional's structured profile details. */
export function updateProfileHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const current = await loadProfileDetails(pool, user.id);
    const body = (req.body ?? {}) as Record<string, unknown>;

    let visibleToEmployers = current.visibleToEmployers;
    if (body.visibleToEmployers !== undefined) {
      if (typeof body.visibleToEmployers !== "boolean") {
        res.status(400).json({ error: "Visibility setting must be true or false." });
        return;
      }
      visibleToEmployers = body.visibleToEmployers;
    }

    const experience =
      body.experience === undefined ? current.experience : parseExperience(body.experience);
    const education =
      body.education === undefined ? current.education : parseEducation(body.education);
    const projects =
      body.projects === undefined ? current.projects : parseProjects(body.projects);
    const certifications =
      body.certifications === undefined ? current.certifications : parseCertifications(body.certifications);
    const portfolioLinks =
      body.portfolioLinks === undefined ? current.portfolioLinks : text(body.portfolioLinks, 500);
    const languages =
      body.languages === undefined ? current.languages : text(body.languages, 300);

    if (
      experience === null ||
      education === null ||
      projects === null ||
      certifications === null ||
      portfolioLinks === null ||
      languages === null
    ) {
      res.status(400).json({ error: "Check your profile details and try again." });
      return;
    }

    const { rows } = await pool.query<ProfileRow>(
      `INSERT INTO professional_profiles (
         user_id, visible_to_employers, experience, education, projects, certifications, portfolio_links, languages, updated_at
       )
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8, now())
       ON CONFLICT (user_id) DO UPDATE SET
         visible_to_employers = EXCLUDED.visible_to_employers,
         experience = EXCLUDED.experience,
         education = EXCLUDED.education,
         projects = EXCLUDED.projects,
         certifications = EXCLUDED.certifications,
         portfolio_links = EXCLUDED.portfolio_links,
         languages = EXCLUDED.languages,
         updated_at = now()
       RETURNING visible_to_employers, experience, education, projects, certifications, portfolio_links, languages`,
      [
        user.id,
        visibleToEmployers,
        JSON.stringify(experience),
        JSON.stringify(education),
        JSON.stringify(projects),
        JSON.stringify(certifications),
        portfolioLinks,
        languages,
      ],
    );
    res.json({ profile: toProfileDetails(rows[0]) });
  };
}
