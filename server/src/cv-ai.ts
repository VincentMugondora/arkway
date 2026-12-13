import type { Request, Response } from "express";
import type { Pool } from "pg";
import { parseCvContent, type CvContent } from "./cvs.js";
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
      "Output `suggestedText` as a concise, impact-focused description for the focused work experience entry (2 to 4 short lines, no invented metrics).",
    );
  } else if (section === "Skills") {
    lines.push(
      "",
      "Output `suggestedSkills` as a prioritized list of skills drawn strictly from the user's CV and profile (reordered for relevance to the target role or job, with clean naming), and `suggestedText` as the same skills joined with ', '.",
    );
  } else {
    lines.push(
      "",
      "Output `suggestedText` as a short, practical suggestion for improving the Education section based only on the user's existing details.",
    );
  }

  return lines.filter(Boolean).join("\n");
}

/** POST /api/cvs/suggest: generate a grounded AI writing suggestion for a CV section using Gemini. */
export function suggestCvHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const apiKey = process.env.GEMINI_API_KEY?.trim();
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
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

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
        headline,
        rationale,
        suggestedText: suggestedText || suggestedSkills.join(", "),
        suggestedSkills,
      },
    });
  };
}
