import type { Pool } from "pg";

export interface MatchReason {
  label: string;
  detail: string;
}

export interface JobMatchResult {
  match: number;
  matchReasons: MatchReason[];
  matchGaps: string[];
}

export interface CandidateMatchProfile {
  skills: string[];
  profession: string;
  desiredTitles: string;
  experienceLevel: string;
  location: string;
  preferredLocations: string;
  workPreferences: string[];
}

interface ScoreableJob {
  title: string;
  category: string;
  description: string;
  skills: string[];
  level: string;
  location: string;
  mode: string;
  type: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter((w) => w.length >= 2);
}

/** Loads a professional's profile and CV skills for job matching. Returns null if they have no profile data yet. */
export async function loadCandidateMatchProfile(
  pool: Pool,
  userId: string,
): Promise<CandidateMatchProfile | null> {
  const [onboardingRes, cvRes] = await Promise.all([
    pool.query<{ data: Record<string, unknown> }>(
      "SELECT data FROM professional_onboarding WHERE user_id = $1",
      [userId],
    ),
    pool.query<{ content: Record<string, unknown> }>(
      "SELECT content FROM cvs WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1",
      [userId],
    ),
  ]);

  const data = onboardingRes.rows[0]?.data ?? {};
  const str = (key: string) => (typeof data[key] === "string" ? data[key].trim() : "");
  const list = (key: string) =>
    Array.isArray(data[key]) ? data[key].filter((x): x is string => typeof x === "string") : [];

  const profileSkills = str("skills")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const cvContent = cvRes.rows[0]?.content;
  const cvSkills =
    cvContent && Array.isArray(cvContent.skills)
      ? cvContent.skills.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];

  const seen = new Set<string>();
  const skills: string[] = [];
  for (const s of [...profileSkills, ...cvSkills]) {
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      skills.push(s);
    }
  }

  const profession = str("profession");
  const desiredTitles = str("desiredTitles");
  const experienceLevel = str("experienceLevel");
  const location = str("location");
  const preferredLocations = str("preferredLocations");
  const workPreferences = list("workPreferences");

  if (!profession && !desiredTitles && skills.length === 0 && !location) {
    return null;
  }

  return {
    skills,
    profession,
    desiredTitles,
    experienceLevel,
    location,
    preferredLocations,
    workPreferences,
  };
}

/** Computes an explainable 0-100 match score between a job listing and a professional's profile. */
export function scoreJobForCandidate(
  job: ScoreableJob,
  candidate: CandidateMatchProfile,
): JobMatchResult {
  const matchReasons: MatchReason[] = [];
  const matchGaps: string[] = [];

  const jobBlob = `${job.title} ${job.category} ${job.description} ${job.skills.join(" ")}`.toLowerCase();
  let score = 20; // Baseline for an active listing in the directory.

  // 1. Skills overlap (up to 40 points)
  const matchedSkills: string[] = [];
  const missingJobSkills: string[] = [];
  const candidateSkillSet = candidate.skills.map((s) => s.toLowerCase());

  if (job.skills.length > 0) {
    for (const js of job.skills) {
      const lower = js.toLowerCase();
      const hit = candidateSkillSet.some((cs) => cs === lower || cs.includes(lower) || lower.includes(cs));
      if (hit) matchedSkills.push(js);
      else missingJobSkills.push(js);
    }
    const ratio = matchedSkills.length / job.skills.length;
    score += Math.round(ratio * 40);
  } else if (candidate.skills.length > 0) {
    for (const cs of candidate.skills) {
      if (jobBlob.includes(cs.toLowerCase())) matchedSkills.push(cs);
    }
    score += Math.min(40, matchedSkills.length * 10);
  }

  if (matchedSkills.length > 0) {
    matchReasons.push({
      label: "Relevant skills",
      detail: matchedSkills.slice(0, 4).join(", "),
    });
  } else if (missingJobSkills.length > 0) {
    matchGaps.push(`Skills listed for this role (${missingJobSkills.slice(0, 3).join(", ")}) are not on your profile yet.`);
  }

  // 2. Role / profession alignment (up to 20 points)
  const roleTerms = [...tokenize(candidate.profession), ...tokenize(candidate.desiredTitles)];
  const titleLower = `${job.title} ${job.category}`.toLowerCase();
  const roleHits = [...new Set(roleTerms)].filter((t) => titleLower.includes(t));
  if (roleHits.length > 0) {
    score += Math.min(20, 10 + roleHits.length * 5);
    matchReasons.push({
      label: "Role alignment",
      detail: `Matches your ${candidate.profession || candidate.desiredTitles} focus`,
    });
  } else if (candidate.profession) {
    matchGaps.push(`Title differs from your stated profession (${candidate.profession}).`);
  }

  // 3. Experience level alignment (up to 10 points)
  if (candidate.experienceLevel && job.level && job.level !== "Not stated") {
    if (job.level.toLowerCase() === candidate.experienceLevel.toLowerCase()) {
      score += 10;
      matchReasons.push({
        label: "Experience level",
        detail: `${job.level} matches your profile`,
      });
    } else {
      score += 4;
    }
  } else {
    score += 5;
  }

  // 4. Location & work mode alignment (up to 10 points)
  const prefModes = candidate.workPreferences.map((p) => p.toLowerCase());
  const modeMatch = prefModes.includes(job.mode.toLowerCase()) || prefModes.includes(job.type.toLowerCase());
  const locTokens = tokenize(`${candidate.location} ${candidate.preferredLocations}`);
  const jobLocLower = job.location.toLowerCase();
  const locMatch =
    job.mode.toLowerCase() === "remote" ||
    jobLocLower.includes("remote") ||
    locTokens.some((t) => jobLocLower.includes(t));

  if (modeMatch && locMatch) {
    score += 10;
    matchReasons.push({
      label: "Preference alignment",
      detail: `${job.location} · ${job.mode}`,
    });
  } else if (modeMatch || locMatch) {
    score += 6;
    matchReasons.push({
      label: "Location & arrangement",
      detail: `${job.location} · ${job.mode}`,
    });
  }

  if (missingJobSkills.length > 0 && matchedSkills.length > 0) {
    matchGaps.push(`${missingJobSkills.slice(0, 2).join(", ")} not yet listed on your profile.`);
  }

  return {
    match: Math.max(15, Math.min(98, score)),
    matchReasons,
    matchGaps,
  };
}
