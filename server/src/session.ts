import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";
import { hashToken, newToken } from "./security.js";

export const SESSION_COOKIE = "arcway_session";
export const SESSION_TTL_DAYS = 30;

export type Role = "professional" | "employer";

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  emailVerified: boolean;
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
  const { rows } = await pool.query<{
    id: string;
    email: string;
    full_name: string;
    role: Role;
    email_verified_at: Date | null;
  }>(
    `SELECT u.id, u.email, u.full_name, u.role, u.email_verified_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    emailVerified: row.email_verified_at !== null,
  };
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
