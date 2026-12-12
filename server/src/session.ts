import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";
import { hashToken, newToken } from "./security.js";

export const SESSION_COOKIE = "arcway_session";
/** How long a sign-in lasts. The cookie and the server-side session both use this. */
export const SESSION_TTL_DAYS = 7;

export type Role = "professional" | "employer";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  onboardingStep: number;
  organisation: { name: string; verificationStatus: string } | null;
}

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  email_verified_at: Date | null;
  onboarding_completed: boolean;
  onboarding_step: number;
  organisation_name: string | null;
  organisation_verification_status: string | null;
}

const USER_SELECT = `
  SELECT u.id, u.email, u.full_name, u.role, u.email_verified_at,
         (po.completed_at IS NOT NULL) AS onboarding_completed,
         COALESCE(po.step, 1) AS onboarding_step,
         o.name AS organisation_name,
         o.verification_status AS organisation_verification_status
    FROM users u
    LEFT JOIN professional_onboarding po ON po.user_id = u.id
    LEFT JOIN organisations o ON o.owner_id = u.id`;

function toCurrentUser(row: UserRow): CurrentUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    emailVerified: row.email_verified_at !== null,
    onboardingCompleted: row.onboarding_completed,
    onboardingStep: row.onboarding_step,
    organisation:
      row.organisation_name && row.organisation_verification_status
        ? { name: row.organisation_name, verificationStatus: row.organisation_verification_status }
        : null,
  };
}

/** The user shape sent to the browser. Never includes password hashes or tokens. */
export function publicUser(user: CurrentUser) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    emailVerified: user.emailVerified,
    onboardingCompleted: user.onboardingCompleted,
    onboardingStep: user.onboardingStep,
    organisation: user.organisation,
  };
}

export async function loadUserById(pool: Pool, userId: string): Promise<CurrentUser | null> {
  const { rows } = await pool.query<UserRow>(`${USER_SELECT} WHERE u.id = $1`, [userId]);
  return rows[0] ? toCurrentUser(rows[0]) : null;
}

/** Creates a session row and returns the raw token to put in the cookie. */
export async function createSession(pool: Pool, userId: string): Promise<string> {
  const token = newToken();
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), userId, SESSION_TTL_DAYS],
  );
  return token;
}

export function setSessionCookie(res: Response, token: string, isProduction: boolean): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response, isProduction: boolean): void {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: "lax", secure: isProduction, path: "/" });
}

export function readSessionToken(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === SESSION_COOKIE) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return undefined;
}

export async function findSessionUser(pool: Pool, token: string): Promise<CurrentUser | null> {
  const { rows } = await pool.query<UserRow>(
    `${USER_SELECT}
     WHERE u.id = (
       SELECT s.user_id FROM sessions s
        WHERE s.token_hash = $1 AND s.expires_at > now()
     )`,
    [hashToken(token)],
  );
  return rows[0] ? toCurrentUser(rows[0]) : null;
}

/** Rejects requests without a valid session. Sets `res.locals.user` otherwise. */
export function requireAuth(pool: Pool) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const token = readSessionToken(req);
    const user = token ? await findSessionUser(pool, token) : null;
    if (!user) {
      res.status(401).json({ error: "Please sign in to continue." });
      return;
    }
    res.locals.user = user;
    next();
  };
}

/** Must run after `requireAuth`. Rejects users whose account role does not match. */
export function requireRole(role: Role) {
  return (_req: Request, res: Response, next: NextFunction) => {
    const user = res.locals.user as CurrentUser | undefined;
    if (!user || user.role !== role) {
      res.status(403).json({ error: "This area is not available for your account type." });
      return;
    }
    next();
  };
}
