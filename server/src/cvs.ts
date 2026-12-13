import type { Request, Response } from "express";
import type { Pool } from "pg";
import { inTransaction } from "./db.js";
import { extractCvFromFile } from "./cv-ai.js";
import type { CurrentUser } from "./session.js";

export const CV_TEMPLATES = ["Editorial clean", "Modern minimal"] as const;
const MAX_EXPERIENCE = 20;
const MAX_EDUCATION = 10;
const MAX_SKILLS = 40;

/** What a CV says. Every field may be empty while the CV is a draft. */
export interface CvContent {
  template: (typeof CV_TEMPLATES)[number];
  personal: { fullName: string; headline: string; location: string; email: string; website: string };
  summary: string;
  experience: { role: string; employer: string; start: string; end: string; description: string }[];
  education: { qualification: string; institution: string; year: string }[];
  skills: string[];
}

/** The CV list the CVs page shows. */
export interface CvSummary {
  id: number;
  name: string;
  target: string;
  kind: string;
  status: string;
  version: number;
  updated: string;
  /** The name of the uploaded file this CV came from, or null if it was written in Arcway. */
  fileName: string | null;
}

/** A CV with its content, as the editor loads it. */
export interface CvDetail extends CvSummary {
  content: CvContent;
}

export function emptyCvContent(): CvContent {
  return {
    template: "Editorial clean",
    personal: { fullName: "", headline: "", location: "", email: "", website: "" },
    summary: "",
    experience: [],
    education: [],
    skills: [],
  };
}

/** Reads a text value that may be empty, within a length limit. Returns null if the value is not valid. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : null;
}

/** Checks the CV content sent by the editor. Returns the cleaned content, or null if anything is invalid. */
export function parseCvContent(input: unknown): CvContent | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;

  const template = CV_TEMPLATES.find((item) => item === raw.template);
  if (!template) return null;

  const personalRaw = raw.personal as Record<string, unknown> | undefined;
  if (!personalRaw || typeof personalRaw !== "object") return null;
  const personal = {
    fullName: text(personalRaw.fullName, 120),
    headline: text(personalRaw.headline, 120),
    location: text(personalRaw.location, 120),
    email: text(personalRaw.email, 120),
    website: text(personalRaw.website, 200),
  };
  if (Object.values(personal).some((value) => value === null)) return null;

  const summary = text(raw.summary, 2000);
  if (summary === null) return null;

  if (!Array.isArray(raw.experience) || raw.experience.length > MAX_EXPERIENCE) return null;
  const experience = [];
  for (const item of raw.experience as Record<string, unknown>[]) {
    const role = text(item?.role, 120);
    const employer = text(item?.employer, 120);
    const start = text(item?.start, 20);
    const end = text(item?.end, 20);
    const description = text(item?.description, 2000);
    if ([role, employer, start, end, description].some((value) => value === null)) return null;
    experience.push({ role: role!, employer: employer!, start: start!, end: end!, description: description! });
  }

  if (!Array.isArray(raw.education) || raw.education.length > MAX_EDUCATION) return null;
  const education = [];
  for (const item of raw.education as Record<string, unknown>[]) {
    const qualification = text(item?.qualification, 120);
    const institution = text(item?.institution, 120);
    const year = text(item?.year, 20);
    if ([qualification, institution, year].some((value) => value === null)) return null;
    education.push({ qualification: qualification!, institution: institution!, year: year! });
  }

  if (!Array.isArray(raw.skills) || raw.skills.length > MAX_SKILLS) return null;
  const skills: string[] = [];
  for (const item of raw.skills) {
    const skill = text(item, 40);
    if (skill === null) return null;
    if (skill) skills.push(skill);
  }

  return {
    template,
    personal: personal as CvContent["personal"],
    summary: summary!,
    experience,
    education,
    skills,
  };
}

/** Checks the CV name and target role. The name is required; the target role may be empty. */
function parseCvHeader(input: Record<string, unknown>, requireName: boolean) {
  const name = input.name === undefined ? undefined : text(input.name, 120);
  const target = input.target === undefined ? undefined : text(input.target, 120);
  if (name === null || target === null) return null;
  // A name must be present when creating, and may not be blank when changing.
  if (name === undefined ? requireName : name === "") return null;
  return { name, target };
}

interface CvRow {
  id: string;
  name: string;
  target: string;
  kind: string;
  status: string;
  version: number;
  updated_at: Date;
  content: CvContent;
  file_name: string | null;
}

function toDetail(row: CvRow): CvDetail {
  return {
    id: Number(row.id),
    name: row.name,
    target: row.target,
    kind: row.kind,
    status: row.status,
    version: row.version,
    updated: row.updated_at.toISOString(),
    fileName: row.file_name ?? null,
    content: row.content,
  };
}

const CV_COLUMNS =
  "id, name, target, kind, status, version, updated_at, content, (SELECT file_name FROM cv_files WHERE cv_id = cvs.id) AS file_name";

/** GET /api/cvs: the signed-in professional's CVs, most recently updated first. */
export function cvListHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows } = await pool.query<CvRow>(
      `SELECT ${CV_COLUMNS} FROM cvs WHERE user_id = $1 ORDER BY updated_at DESC`,
      [user.id],
    );
    const cvs: CvSummary[] = rows.map((row) => {
      const { content: _content, ...summary } = toDetail(row);
      return summary;
    });
    res.json({ cvs });
  };
}

function hasExtractedContent(content: CvContent): boolean {
  return (
    content.summary.length > 0 ||
    content.experience.length > 0 ||
    content.education.length > 0 ||
    content.skills.length > 0
  );
}

/**
 * Loads the user's latest uploaded CV content (extracting it from the stored PDF/DOCX if it has
 * not been extracted yet and saving the result back to that uploaded CV).
 */
async function latestUploadedCvContent(pool: Pool, userId: string): Promise<CvContent | null> {
  const { rows } = await pool.query<{
    cv_id: string;
    content: unknown;
    content_type: string;
    data: Buffer;
  }>(
    `SELECT c.id AS cv_id, c.content, f.content_type, f.data
       FROM cvs c
       JOIN cv_files f ON f.cv_id = c.id
      WHERE c.user_id = $1
      ORDER BY c.updated_at DESC
      LIMIT 1`,
    [userId],
  );
  const latest = rows[0];
  if (!latest) return null;

  const existing = parseCvContent(latest.content);
  if (existing && hasExtractedContent(existing)) return existing;

  const extracted = await extractCvFromFile(latest.data, latest.content_type);
  if (!extracted) return existing;

  await pool.query(
    `UPDATE cvs
        SET content = $2::jsonb,
            target = CASE WHEN target = '' THEN $3 ELSE target END,
            updated_at = now()
      WHERE id = $1`,
    [latest.cv_id, JSON.stringify(extracted), extracted.personal.headline || ""],
  );
  return extracted;
}

/**
 * Loads stable account details, onboarding profile answers, AND all extracted content
 * (summary, experience, education, skills, website) from the user's latest uploaded CV
 * so every new CV starts complete and ready to improve.
 */
async function profileCvDefaults(
  pool: Pool,
  user: CurrentUser,
): Promise<{ content: CvContent; profession: string }> {
  const [{ rows }, uploaded] = await Promise.all([
    pool.query<{ data: Record<string, unknown> }>(
      "SELECT data FROM professional_onboarding WHERE user_id = $1",
      [user.id],
    ),
    latestUploadedCvContent(pool, user.id),
  ]);
  const data = rows[0]?.data ?? {};
  const str = (key: string, max: number) =>
    typeof data[key] === "string" ? data[key].trim().slice(0, max) : "";

  const profession = str("profession", 120) || uploaded?.personal.headline || "";
  const location = str("location", 120) || uploaded?.personal.location || "";
  const summary = uploaded?.summary || str("summary", 2000);
  const educationLevel = str("educationLevel", 120);
  const rawSkills = str("skills", 500);
  const profileSkills = rawSkills
    ? rawSkills
        .split(",")
        .map((s) => s.trim().slice(0, 40))
        .filter(Boolean)
    : [];

  // Merge uploaded CV skills and profile skills, preserving order and removing case-insensitive duplicates.
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const item of [...(uploaded?.skills ?? []), ...profileSkills]) {
    const key = item.toLowerCase();
    if (!seen.has(key) && skills.length < MAX_SKILLS) {
      seen.add(key);
      skills.push(item);
    }
  }

  const education =
    uploaded && uploaded.education.length > 0
      ? uploaded.education
      : educationLevel
        ? [{ qualification: educationLevel, institution: "", year: "" }]
        : [];

  return {
    profession,
    content: {
      template: "Editorial clean",
      personal: {
        fullName: uploaded?.personal.fullName || user.fullName.trim().slice(0, 120),
        headline: uploaded?.personal.headline || profession,
        location: uploaded?.personal.location || location,
        email: uploaded?.personal.email || user.email.trim().slice(0, 120),
        website: uploaded?.personal.website || "",
      },
      summary,
      experience: uploaded?.experience ?? [],
      education,
      skills,
    },
  };
}

/** POST /api/cvs: save a new CV for the signed-in professional. */
export function createCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const header = parseCvHeader(req.body ?? {}, true);
    if (!header) {
      res.status(400).json({ error: "Check the CV details and try again." });
      return;
    }

    let content: CvContent | null;
    let name = header.name;
    let target = header.target ?? "";

    if (req.body?.content === undefined) {
      const defaults = await profileCvDefaults(pool, user);
      content = defaults.content;
      if (!target && defaults.profession) target = defaults.profession;
      if (name === "Untitled CV" && defaults.profession) {
        name = `${defaults.profession} CV`.slice(0, 120);
      }
    } else {
      content = parseCvContent(req.body.content);
    }

    if (!content) {
      res.status(400).json({ error: "Check the CV details and try again." });
      return;
    }
    const { rows } = await pool.query<CvRow>(
      `INSERT INTO cvs (user_id, name, target, content)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING ${CV_COLUMNS}`,
      [user.id, name, target, JSON.stringify(content)],
    );
    res.status(201).json({ cv: toDetail(rows[0]) });
  };
}

/** GET /api/cvs/:id: one of the signed-in professional's CVs, with its content. */
export function getCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const { rows } = await pool.query<CvRow>(
      `SELECT ${CV_COLUMNS} FROM cvs WHERE id = $1 AND user_id = $2`,
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    res.json({ cv: toDetail(rows[0]) });
  };
}

/** DELETE /api/cvs/:id: permanently delete one of the signed-in professional's CVs. */
export function deleteCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const { rows } = await pool.query<{ id: string }>(
      "DELETE FROM cvs WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    res.json({ ok: true });
  };
}

/** PUT /api/cvs/:id: save changes to one of the signed-in professional's CVs. */
export function updateCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const header = parseCvHeader(req.body ?? {}, false);
    const content = req.body?.content === undefined ? undefined : parseCvContent(req.body.content);
    if (!header || content === null) {
      res.status(400).json({ error: "Check the CV details and try again." });
      return;
    }
    const { rows } = await pool.query<CvRow>(
      `UPDATE cvs
          SET name = COALESCE($3, name),
              target = COALESCE($4, target),
              content = COALESCE($5::jsonb, content),
              updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING ${CV_COLUMNS}`,
      [
        id,
        user.id,
        header.name ?? null,
        header.target ?? null,
        content === undefined ? null : JSON.stringify(content),
      ],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    res.json({ cv: toDetail(rows[0]) });
  };
}

/** DELETE /api/cvs/:id: permanently delete one of the signed-in professional's CVs. */
export function deleteCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const { rows } = await pool.query<{ id: string }>(
      "DELETE FROM cvs WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    res.json({ ok: true });
  };
}

/** The file types an upload may have. */
export const CV_UPLOAD_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

/** The largest upload accepted, in bytes (5 MB). */
export const CV_UPLOAD_LIMIT_BYTES = 5 * 1024 * 1024;

/** Checks that the bytes really are the type the request claims: a PDF header, or a DOCX (a zip archive). */
function looksLikeUpload(bytes: Buffer, type: string): boolean {
  if (type === "application/pdf") return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * POST /api/cvs/uploads: keep an uploaded PDF or DOCX as one of the signed-in professional's CVs.
 * The body is the file itself; its name is sent in the X-File-Name header (URL-encoded).
 */
export function uploadCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const bytes = req.body;
    const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
      res.status(400).json({ error: "Choose a PDF or DOCX file to upload." });
      return;
    }
    if (!(CV_UPLOAD_TYPES as readonly string[]).includes(type) || !looksLikeUpload(bytes, type)) {
      res.status(400).json({ error: "Upload a PDF or DOCX file." });
      return;
    }
    let fileName = "";
    try {
      fileName = decodeURIComponent(String(req.headers["x-file-name"] ?? "")).trim();
    } catch {
      fileName = "";
    }
    if (!fileName || fileName.length > 255) {
      res.status(400).json({ error: "Choose a PDF or DOCX file to upload." });
      return;
    }
    const name = fileName.replace(/\.(pdf|docx)$/i, "").trim().slice(0, 120) || "Uploaded CV";
    const extracted = await extractCvFromFile(bytes, type);
    const initialContent = extracted ?? emptyCvContent();
    const initialTarget = initialContent.personal.headline || "";

    const row = await inTransaction(pool, async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO cvs (user_id, name, target, content)
         VALUES ($1, $2, $3, $4::jsonb)
         RETURNING id`,
        [user.id, name, initialTarget, JSON.stringify(initialContent)],
      );
      await client.query(
        `INSERT INTO cv_files (cv_id, file_name, content_type, size_bytes, data)
         VALUES ($1, $2, $3, $4, $5)`,
        [inserted.rows[0].id, fileName, type, bytes.length, bytes],
      );
      // Read the CV back after its file is stored, so the response includes the file name.
      const { rows } = await client.query<CvRow>(`SELECT ${CV_COLUMNS} FROM cvs WHERE id = $1`, [inserted.rows[0].id]);
      return rows[0];
    });
    res.status(201).json({ cv: toDetail(row) });
  };
}

/** POST /api/cvs/:id/extract: read the stored PDF or DOCX of an uploaded CV into its editable sections. */
export function extractUploadedCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const { rows: fileRows } = await pool.query<{ content_type: string; data: Buffer }>(
      `SELECT f.content_type, f.data
         FROM cv_files f JOIN cvs c ON c.id = f.cv_id
        WHERE f.cv_id = $1 AND c.user_id = $2`,
      [id, user.id],
    );
    if (!fileRows[0]) {
      res.status(404).json({ error: "No uploaded file is attached to this CV." });
      return;
    }
    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({ error: "Add GEMINI_API_KEY to .env and restart the server to read uploaded CVs." });
      return;
    }
    const extracted = await extractCvFromFile(fileRows[0].data, fileRows[0].content_type);
    if (!extracted) {
      res.status(502).json({ error: "Could not read content from the uploaded file. Try again or fill in manually." });
      return;
    }
    const { rows } = await pool.query<CvRow>(
      `UPDATE cvs
          SET content = $3::jsonb,
              target = CASE WHEN target = '' THEN $4 ELSE target END,
              updated_at = now()
        WHERE id = $1 AND user_id = $2
        RETURNING ${CV_COLUMNS}`,
      [id, user.id, JSON.stringify(extracted), extracted.personal.headline || ""],
    );
    res.json({ cv: toDetail(rows[0]) });
  };
}

/** DELETE /api/cvs/:id: permanently delete one of the signed-in professional's CVs. */
export function deleteCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    const { rows } = await pool.query<{ id: string }>(
      "DELETE FROM cvs WHERE id = $1 AND user_id = $2 RETURNING id",
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This CV could not be found." });
      return;
    }
    res.json({ ok: true });
  };
}

/** GET /api/cvs/:id/file: download the original file of one of the signed-in professional's CVs. */
export function downloadCvFileHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "This file could not be found." });
      return;
    }
    const { rows } = await pool.query<{ file_name: string; content_type: string; data: Buffer }>(
      `SELECT f.file_name, f.content_type, f.data
         FROM cv_files f JOIN cvs c ON c.id = f.cv_id
        WHERE f.cv_id = $1 AND c.user_id = $2`,
      [id, user.id],
    );
    if (!rows[0]) {
      res.status(404).json({ error: "This file could not be found." });
      return;
    }
    res.setHeader("Content-Type", rows[0].content_type);
    // Shown in the browser when ?view=1 (for the editor's "View original" link), otherwise downloaded.
    const disposition = req.query.view === "1" ? "inline" : "attachment";
    res.setHeader("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(rows[0].file_name)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(rows[0].data);
  };
}
