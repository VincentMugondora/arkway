import { inflateRawSync } from "node:zlib";
import type { Request, Response } from "express";
import type { Pool } from "pg";
import { emptyCvContent, parseCvContent, type CvContent } from "./cvs.js";
import type { CurrentUser } from "./session.js";

const TASKS = [
  "Improve writing",
  "Rewrite professionally",
  "Highlight relevant skills",
  "Tailor to a job",
] as const;

const SECTIONS = [
  "Personal details",
  "Professional summary",
  "Work experience",
  "Education",
  "Skills",
] as const;

type SuggestTask = (typeof TASKS)[number];
type SuggestSection = (typeof SECTIONS)[number];

const EXTERNAL_ID_OFFSET = 1_000_000_000;

interface JobContext {
  title: string;
  company: string;
  description: string;
  skills: string[];
}

function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return { apiKey, model, endpoint };
}

/** Extracts plain text from word/document.xml inside a DOCX (ZIP) buffer without external packages. */
function extractDocxText(zip: Buffer): string {
  // Locate End of Central Directory (signature 0x06054b50) scanning backwards.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return "";

  const totalEntries = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);

  for (let n = 0; n < totalEntries && offset + 46 <= zip.length; n++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) break;
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLen = zip.readUInt16LE(offset + 28);
    const extraLen = zip.readUInt16LE(offset + 30);
    const commentLen = zip.readUInt16LE(offset + 32);
    const localHeaderOffset = zip.readUInt32LE(offset + 42);
    const entryName = zip.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    offset += 46 + nameLen + extraLen + commentLen;

    if (entryName !== "word/document.xml") continue;
    if (localHeaderOffset + 30 > zip.length) return "";
    const localNameLen = zip.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zip.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = zip.subarray(dataStart, dataStart + compressedSize);
    const xmlBuf = method === 0 ? slice : method === 8 ? inflateRawSync(slice) : null;
    if (!xmlBuf) return "";
    return xmlBuf
      .toString("utf8")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:tab\/>/g, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  return "";
}

function clampString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Normalizes any parsed JSON from Gemini into a valid CvContent respecting server field limits. */
function sanitizeExtractedContent(raw: unknown): CvContent {
  const base = emptyCvContent();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  const personal =
    obj.personal && typeof obj.personal === "object" && !Array.isArray(obj.personal)
      ? (obj.personal as Record<string, unknown>)
      : {};

  const experience = Array.isArray(obj.experience)
    ? obj.experience
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .slice(0, 20)
        .map((item) => ({
          role: clampString(item.role, 120),
          employer: clampString(item.employer, 120),
          start: clampString(item.start, 20),
          end: clampString(item.end, 20),
          description: clampString(item.description, 2000),
        }))
        .filter((item) => item.role || item.employer || item.description)
    : [];

  const education = Array.isArray(obj.education)
    ? obj.education
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .slice(0, 10)
        .map((item) => ({
          qualification: clampString(item.qualification, 120),
          institution: clampString(item.institution, 120),
          year: clampString(item.year, 20),
        }))
        .filter((item) => item.qualification || item.institution)
    : [];

  const skills = Array.isArray(obj.skills)
    ? obj.skills
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 40)
    : [];

  const candidate: CvContent = {
    template: "Editorial clean",
    personal: {
      fullName: clampString(personal.fullName, 120),
      headline: clampString(personal.headline, 120),
      location: clampString(personal.location, 120),
      email: clampString(personal.email, 120),
      website: clampString(personal.website, 200),
    },
    summary: clampString(obj.summary, 2000),
    experience,
    education,
    skills,
  };
  return parseCvContent(candidate) ?? base;
}

/**
 * Extracts structured CV content from an uploaded PDF or DOCX file using Gemini.
 * Returns null if GEMINI_API_KEY is not configured or extraction fails.
 */
export async function extractCvFromFile(bytes: Buffer, contentType: string): Promise<CvContent | null> {
  const { apiKey, endpoint } = geminiConfig();
  if (!apiKey) return null;

  const instruction = [
    "Extract EVERY piece of content from this original CV into structured JSON so the user can edit and improve it.",
    "STRICT RULES:",
    "1. Copy ONLY information present in the document. Never invent missing fields; use empty strings or empty arrays.",
    "2. Personal details: extract fullName, headline (current role/title), location (city/country), email, and website (portfolio, LinkedIn, GitHub, or phone/website if shown).",
    "3. Summary: extract the profile/about/objective paragraph completely. If there is no explicit summary section, write a concise 2-sentence factual summary based strictly on the CV's actual roles and skills.",
    "4. Experience: extract EVERY job, internship, freelance, or project role in reverse chronological order with role, employer, start, end, and the full description/achievements.",
    "5. Education: extract EVERY degree, diploma, certificate, or school with qualification, institution, and year.",
    "6. Skills: extract ALL skills mentioned anywhere in the CV (dedicated Skills section, sidebars, tools, programming languages, design tools, frameworks, soft skills, languages) as individual short items (up to 40 items).",
    "7. Return valid JSON with exact keys:",
    '   { "personal": { "fullName": "", "headline": "", "location": "", "email": "", "website": "" }, "summary": "", "experience": [{ "role": "", "employer": "", "start": "", "end": "", "description": "" }], "education": [{ "qualification": "", "institution": "", "year": "" }], "skills": [""] }',
  ].join("\n");

  const parts: Record<string, unknown>[] = [{ text: instruction }];
  if (contentType === "application/pdf") {
    parts.push({
      inlineData: {
        mimeType: "application/pdf",
        data: bytes.toString("base64"),
      },
    });
  } else {
    const docxText = extractDocxText(bytes);
    if (!docxText) return null;
    parts.push({ text: `CV DOCUMENT TEXT:\n${docxText.slice(0, 25000)}` });
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("Gemini CV extraction error:", response.status, errText.slice(0, 400));
      return null;
    }
    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    if (!rawText) return null;
    return sanitizeExtractedContent(JSON.parse(rawText));
  } catch (err) {
    console.error("CV extraction failed:", err);
    return null;
  }
}

async function loadJobContext(pool: Pool, jobId: number): Promise<JobContext | null> {
  if (!Number.isInteger(jobId) || jobId <= 0) return null;
  if (jobId > EXTERNAL_ID_OFFSET) {
    const { rows } = await pool.query<JobContext>(
      `SELECT title, company, description, skills
         FROM external_jobs
        WHERE id = $1 AND status = 'Active'`,
      [jobId - EXTERNAL_ID_OFFSET],
    );
    return rows[0] ?? null;
  }
  const { rows } = await pool.query<JobContext>(
    `SELECT j.title, o.name AS company, j.description, j.skills
       FROM jobs j
       JOIN organisations o ON o.id = j.organisation_id
      WHERE j.id = $1 AND j.status = 'Active'`,
    [jobId],
  );
  return rows[0] ?? null;
}

function buildPrompt(params: {
  task: SuggestTask;
  section: SuggestSection;
  cv: CvContent;
  target: string;
  roleIndex: number;
  profile: Record<string, unknown>;
  job: JobContext | null;
}): string {
  const { task, section, cv, target, roleIndex, profile, job } = params;
  const activeRole = section === "Work experience" ? cv.experience[roleIndex] ?? cv.experience[0] ?? null : null;

  const lines: string[] = [
    "You are Arcway's CV writing assistant.",
    "STRICT RULES:",
    "1. NEVER invent jobs, employers, dates, degrees, certifications, metrics, numbers, or skills that are not present in the user's CV or profile below.",
    "2. Use clear, direct, ATS-friendly wording. Avoid clichés and AI buzzwords (no 'leverage', 'delve', 'elevate', 'streamline', 'testament', 'multifaceted', 'pivotal', 'landscape'). Do not use em dashes.",
    "3. Return valid JSON ONLY with keys: headline (string, 3-6 words), rationale (string, 1 sentence explaining the improvement), suggestedText (string, ready-to-use text for the active section), suggestedSkills (array of strings, only when section is 'Skills', otherwise []).",
    "",
    `Requested action: ${task}`,
    `Active CV section: ${section}`,
    target ? `Target role: ${target}` : "",
    "",
    "User's current CV JSON:",
    JSON.stringify(cv),
    "",
    "User's verified profile answers:",
    JSON.stringify(profile),
  ];

  if (activeRole) {
    lines.push("", "Focused work experience entry to improve:", JSON.stringify(activeRole));
  }

  if (job) {
    lines.push(
      "",
      "Target job to align with:",
      `Title: ${job.title}`,
      job.company ? `Company: ${job.company}` : "",
      job.skills.length ? `Required skills: ${job.skills.join(", ")}` : "",
      job.description ? `Description: ${job.description.slice(0, 1500)}` : "",
    );
  }

  if (section === "Personal details") {
    lines.push("", "Output `suggestedText` as a concise, strong professional headline (under 100 characters).");
  } else if (section === "Professional summary") {
    lines.push(
      "",
      "Output `suggestedText` as a 2 to 4 sentence professional summary (under 500 characters) grounded strictly in the user's CV and profile.",
    );
  } else if (section === "Work experience") {
    lines.push(
      "",
      activeRole
        ? "Output `suggestedText` as a concise, impact-focused description for the focused work experience entry (2 to 4 short lines, no invented metrics)."
        : "The user has not added a role description yet. Output `suggestedText` as a concise, grounded role summary based only on their existing CV/profile profession and skills (no invented employers or metrics).",
    );
  } else if (section === "Skills") {
    lines.push(
      "",
      "Output `suggestedSkills` as a prioritized list of skills drawn strictly from the user's CV and profile (reordered for relevance to the target role or job, with clean naming), and `suggestedText` as the same skills joined with ', '.",
    );
  } else {
    lines.push(
      "",
      "Output `suggestedText` as a clean, polished qualification title for the user's primary Education entry (under 110 characters), grounded strictly in their existing education details.",
    );
  }

  return lines.filter(Boolean).join("\n");
}

/** POST /api/cvs/suggest: generate a grounded AI writing suggestion for a CV section using Gemini. */
export function suggestCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { apiKey, endpoint } = geminiConfig();
    if (!apiKey) {
      res.status(503).json({
        error: "AI writing assistant is not configured yet. Add GEMINI_API_KEY to .env and restart the server.",
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const task = TASKS.find((item) => item === body.task);
    const section = SECTIONS.find((item) => item === body.section);
    const cv = parseCvContent(body.content);

    if (!task || !section || !cv) {
      res.status(400).json({ error: "Check the CV suggestion request and try again." });
      return;
    }

    const target = typeof body.target === "string" ? body.target.trim().slice(0, 120) : "";
    const roleIndex = typeof body.roleIndex === "number" && body.roleIndex >= 0 ? Math.floor(body.roleIndex) : 0;

    let job: JobContext | null = null;
    if (typeof body.jobId === "number") {
      job = await loadJobContext(pool, body.jobId);
    } else if (typeof body.jobTitle === "string" && body.jobTitle.trim()) {
      job = {
        title: body.jobTitle.trim().slice(0, 150),
        company: "",
        description: typeof body.jobDescription === "string" ? body.jobDescription.trim().slice(0, 2000) : "",
        skills: [],
      };
    }

    const { rows } = await pool.query<{ data: Record<string, unknown> }>(
      "SELECT data FROM professional_onboarding WHERE user_id = $1",
      [user.id],
    );
    const profile = rows[0]?.data ?? {};

    const prompt = buildPrompt({ task, section, cv, target, roleIndex, profile, job });

    let response: globalThis.Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
      });
    } catch {
      res.status(502).json({ error: "Could not reach the Gemini API. Check your internet connection and try again." });
      return;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("Gemini API error:", response.status, errText.slice(0, 400));
      res.status(502).json({ error: "The writing assistant could not generate a suggestion right now." });
      return;
    }

    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    let parsed: {
      headline?: unknown;
      rationale?: unknown;
      suggestedText?: unknown;
      suggestedSkills?: unknown;
    };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      res.status(502).json({ error: "The writing assistant returned an unexpected response. Try again." });
      return;
    }

    const headline = typeof parsed.headline === "string" && parsed.headline.trim() ? parsed.headline.trim() : task;
    const rationale = typeof parsed.rationale === "string" ? parsed.rationale.trim() : "";
    const suggestedText = typeof parsed.suggestedText === "string" ? parsed.suggestedText.trim() : "";
    const suggestedSkills = Array.isArray(parsed.suggestedSkills)
      ? parsed.suggestedSkills
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 40))
          .slice(0, 40)
      : [];

    if (!suggestedText && suggestedSkills.length === 0) {
      res.status(502).json({ error: "No suggestion could be generated for this section yet. Add a few details first." });
      return;
    }

    res.json({
      suggestion: {
        task,
        section,
        roleIndex,
        headline,
        rationale,
        suggestedText: suggestedText || suggestedSkills.join(", "),
        suggestedSkills,
      },
    });
  };
}
