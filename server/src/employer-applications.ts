import type { Request, Response } from "express";
import type { Pool } from "pg";
import { parseCvContent, type CvContent } from "./cvs.js";
import type { CurrentUser } from "./session.js";

export const EMPLOYER_APPLICATION_STATUSES = [
  "Submitted",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Successful",
  "Unsuccessful",
] as const;

export interface EmployerApplicationItem {
  id: number;
  jobId: number;
  jobTitle: string;
  applicantId: string;
  applicantName: string;
  headline: string;
  location: string;
  experienceLevel: string;
  skills: string[];
  cvLabel: string;
  cvContent: CvContent | null;
  cvFileName: string | null;
  status: string;
  employerNote: string;
  applied: string;
  updated: string;
}

interface EmployerApplicationRow {
  id: string;
  job_id: string;
  job_title: string;
  applicant_id: string;
  applicant_name: string;
  onboarding_data: Record<string, unknown> | null;
  cv_label: string;
  cv_content: unknown;
  cv_file_name: string | null;
  status: string;
  employer_note: string;
  applied_at: Date;
  updated_at: Date;
}

function toEmployerApplication(row: EmployerApplicationRow): EmployerApplicationItem {
  const data = row.onboarding_data ?? {};
  const str = (key: string) => (typeof data[key] === "string" ? data[key].trim() : "");
  const cvContent = row.cv_content ? parseCvContent(row.cv_content) : null;
  const profileSkills = str("skills")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const skills = cvContent && cvContent.skills.length > 0 ? cvContent.skills : profileSkills;

  return {
    id: Number(row.id),
    jobId: Number(row.job_id),
    jobTitle: row.job_title,
    applicantId: row.applicant_id,
    applicantName: row.applicant_name,
    headline: cvContent?.personal.headline || str("profession") || "Professional",
    location: cvContent?.personal.location || str("location") || "Not stated",
    experienceLevel: str("experienceLevel") || "Not stated",
    skills: skills.slice(0, 10),
    cvLabel: row.cv_label,
    cvContent,
    cvFileName: row.cv_file_name ?? null,
    status: row.status,
    employerNote: row.employer_note ?? "",
    applied: row.applied_at.toISOString(),
    updated: row.updated_at.toISOString(),
  };
}

const SELECT_EMPLOYER_APPLICATIONS = `
  SELECT a.id, a.job_id, a.job_title, a.user_id AS applicant_id,
         u.full_name AS applicant_name,
         po.data AS onboarding_data,
         a.cv_label, c.content AS cv_content,
         (SELECT cf.file_name FROM cv_files cf WHERE cf.cv_id = a.cv_id) AS cv_file_name,
         a.status, a.employer_note, a.applied_at, a.updated_at
    FROM applications a
    JOIN jobs j ON j.id = a.job_id
    JOIN organisations o ON o.id = j.organisation_id
    JOIN users u ON u.id = a.user_id
    LEFT JOIN professional_onboarding po ON po.user_id = a.user_id
    LEFT JOIN cvs c ON c.id = a.cv_id
`;

/** GET /api/employer/applications: list real applications to jobs owned by the signed-in employer. */
export function listEmployerApplicationsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows } = await pool.query<EmployerApplicationRow>(
      `${SELECT_EMPLOYER_APPLICATIONS}
        WHERE o.owner_id = $1 AND a.method = 'Direct'
        ORDER BY a.applied_at DESC`,
      [user.id],
    );
    res.json({ applications: rows.map(toEmployerApplication) });
  };
}

/** PATCH /api/employer/applications/:id: update status and/or internal recruiter notes for an owned application. */
export function updateEmployerApplicationHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This application could not be found." });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    let nextStatus: string | null = null;
    if (body.status !== undefined) {
      if (
        typeof body.status !== "string" ||
        !(EMPLOYER_APPLICATION_STATUSES as readonly string[]).includes(body.status)
      ) {
        res.status(400).json({ error: "Choose a valid application status." });
        return;
      }
      nextStatus = body.status;
    }

    let nextNote: string | null = null;
    if (body.employerNote !== undefined) {
      if (typeof body.employerNote !== "string" || body.employerNote.trim().length > 2000) {
        res.status(400).json({ error: "Internal notes must be under 2,000 characters." });
        return;
      }
      nextNote = body.employerNote.trim();
    }

    if (nextStatus === null && nextNote === null) {
      res.status(400).json({ error: "Provide a status or internal note to update." });
      return;
    }

    const updated = await pool.query<{ id: string }>(
      `UPDATE applications a
          SET status = COALESCE($3, a.status),
              employer_note = COALESCE($4, a.employer_note),
              updated_at = now()
         FROM jobs j
         JOIN organisations o ON o.id = j.organisation_id
        WHERE a.id = $1 AND a.job_id = j.id AND o.owner_id = $2
        RETURNING a.id`,
      [id, user.id, nextStatus, nextNote],
    );
    if (!updated.rows[0]) {
      res.status(404).json({ error: "This application could not be found." });
      return;
    }

    const { rows } = await pool.query<EmployerApplicationRow>(
      `${SELECT_EMPLOYER_APPLICATIONS} WHERE a.id = $1`,
      [id],
    );
    res.json({ application: toEmployerApplication(rows[0]) });
  };
}

/** GET /api/employer/applications/:id/cv-file: view/download the original uploaded CV file submitted with an application. */
export function downloadApplicantCvFileHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This file could not be found." });
      return;
    }
    const { rows } = await pool.query<{ file_name: string; content_type: string; data: Buffer }>(
      `SELECT cf.file_name, cf.content_type, cf.data
         FROM applications a
         JOIN jobs j ON j.id = a.job_id
         JOIN organisations o ON o.id = j.organisation_id
         JOIN cv_files cf ON cf.cv_id = a.cv_id
        WHERE a.id = $1 AND o.owner_id = $2`,
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This file could not be found." });
      return;
    }
    res.setHeader("Content-Type", rows[0].content_type);
    const disposition = req.query.view === "1" ? "inline" : "attachment";
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename*=UTF-8''${encodeURIComponent(rows[0].file_name)}`,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(rows[0].data);
  };
}
