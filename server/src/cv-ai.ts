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

export interface SectionSuggestion {
  id: string;
  task: SuggestTask;
  section: SuggestSection;
  roleIndex: number;
  label: string;
  headline: string;
  rationale: string;
  suggestedText: string;
  suggestedSkills: string[];
}

function geminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  return { apiKey, model, endpoint };
}

/** Strips optional markdown code fences before parsing JSON returned by an LLM. */
function parseJsonLoose(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned);
}

/** Extracts plain text from word/document.xml inside a DOCX (ZIP) buffer without external packages. */
function extractDocxText(zip: Buffer): string {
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
    "7. Return valid JSON ONLY with exact keys:",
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
    return sanitizeExtractedContent(parseJsonLoose(rawText));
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

function buildWholeCvPrompt(params: {
  task: SuggestTask;
  cv: CvContent;
  target: string;
  profile: Record<string, unknown>;
  job: JobContext | null;
}): string {
  const { task, cv, target, profile, job } = params;

  const lines: string[] = [
    "You are Arcway's CV writing assistant. Review the ENTIRE CV and suggest grounded improvements across ALL sections, not just the summary.",
    "STRICT RULES:",
    "1. NEVER invent jobs, employers, dates, degrees, certifications, metrics, numbers, or skills that are not present in the user's CV or profile below.",
    "2. Use clear, direct, ATS-friendly wording. Avoid clichés and AI buzzwords (no 'leverage', 'delve', 'elevate', 'streamline', 'testament', 'multifaceted', 'pivotal', 'landscape'). Do not use em dashes.",
    "3. Return valid JSON ONLY with a single top-level key `suggestions`: an array of objects covering EVERY section of the CV:",
    "   - One item with section: 'Personal details' (suggestedText = improved concise headline under 100 chars)",
    "   - One item with section: 'Professional summary' (suggestedText = improved 2-4 sentence summary under 500 chars)",
    cv.experience.length > 0
      ? `   - One item for EACH work experience entry (indices 0 to ${Math.min(cv.experience.length, 5) - 1}) with section: 'Work experience', roleIndex: <index>, label: '<Role> · <Employer>', suggestedText: <improved 2-4 line impact-focused description with no invented metrics>`
      : "   - One item with section: 'Work experience', roleIndex: 0, label: 'Work experience', suggestedText: <concise grounded experience summary based only on their existing profile/profession>",
    "   - One item with section: 'Education' (suggestedText = polished qualification title under 110 chars based strictly on their existing education)",
    "   - One item with section: 'Skills' (suggestedSkills = prioritized array of skills drawn strictly from their CV/profile, suggestedText = same skills joined with ', ')",
    "4. Each item in `suggestions` MUST have exact keys: section, roleIndex (number, 0 unless Work experience), label (string), headline (3-6 words), rationale (1 short sentence), suggestedText (string), suggestedSkills (string array, empty unless Skills).",
    "",
    `Requested action: ${task}`,
    target ? `Target role: ${target}` : "",
    "",
    "User's current CV JSON:",
    JSON.stringify(cv),
    "",
    "User's verified profile answers:",
    JSON.stringify(profile),
  ];

  if (job) {
    lines.push(
      "",
      "Target job to align the entire CV with:",
      `Title: ${job.title}`,
      job.company ? `Company: ${job.company}` : "",
      job.skills.length ? `Required skills: ${job.skills.join(", ")}` : "",
      job.description ? `Description: ${job.description.slice(0, 1500)}` : "",
    );
  }

  return lines.filter(Boolean).join("\n");
}

/** POST /api/cvs/suggest: generate grounded AI writing suggestions across ALL sections of a CV using Gemini. */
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
    const cv = parseCvContent(body.content);

    if (!task || !cv) {
      res.status(400).json({ error: "Check the CV suggestion request and try again." });
      return;
    }

    const target = typeof body.target === "string" ? body.target.trim().slice(0, 120) : "";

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

    const prompt = buildWholeCvPrompt({ task, cv, target, profile, job });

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
      res.status(502).json({ error: "The writing assistant could not generate suggestions right now." });
      return;
    }

    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    let parsed: { suggestions?: unknown };
    try {
      parsed = parseJsonLoose(rawText) as { suggestions?: unknown };
    } catch {
      res.status(502).json({ error: "The writing assistant returned an unexpected response. Try again." });
      return;
    }

    const rawList = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
    const suggestions: SectionSuggestion[] = [];

    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const section = SECTIONS.find((s) => s === obj.section);
      if (!section) continue;
      const roleIndex =
        typeof obj.roleIndex === "number" && Number.isFinite(obj.roleIndex) && obj.roleIndex >= 0
          ? Math.floor(obj.roleIndex)
          : 0;
      const suggestedSkills = Array.isArray(obj.suggestedSkills)
        ? obj.suggestedSkills
            .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 40))
            .slice(0, 40)
        : [];
      const suggestedText =
        typeof obj.suggestedText === "string" && obj.suggestedText.trim()
          ? obj.suggestedText.trim()
          : suggestedSkills.join(", ");
      if (!suggestedText && suggestedSkills.length === 0) continue;

      const label =
        typeof obj.label === "string" && obj.label.trim() ? obj.label.trim() : section;
      const headline =
        typeof obj.headline === "string" && obj.headline.trim() ? obj.headline.trim() : task;
      const rationale = typeof obj.rationale === "string" ? obj.rationale.trim() : "";

      suggestions.push({
        id: `${section}-${roleIndex}-${i}`,
        task,
        section,
        roleIndex,
        label,
        headline,
        rationale,
        suggestedText,
        suggestedSkills,
      });
    }

    if (suggestions.length === 0) {
      res.status(502).json({ error: "No suggestions could be generated yet. Add a few CV details first." });
      return;
    }

    res.json({ suggestions });
  };
}
