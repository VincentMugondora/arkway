import { Router, type Request, type Response } from "express";
import type { Pool, PoolClient } from "pg";
import { inTransaction } from "./db.js";
import { sendMail } from "./mailer.js";
import {
  clearSessionCookie,
  createSession,
  findSessionUser,
  loadUserById,
  publicUser,
  readSessionToken,
  requireAuth,
  setSessionCookie,
  type CurrentUser,
  type Role,
} from "./session.js";
import { parseOrganisation } from "./organisation.js";
import { DUMMY_PASSWORD_HASH, hashPassword, hashToken, newToken, verifyPassword } from "./security.js";

export interface AuthDeps {
  pool: Pool;
  appOrigin: string;
  isProduction: boolean;
}

const VERIFY_TTL_HOURS = 24;
const RESET_TTL_HOURS = 1;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}

function parsePassword(value: unknown): string | null {
  return typeof value === "string" && value.length >= 8 && value.length <= 200 ? value : null;
}

function parseName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 2 && name.length <= 120 ? name : null;
}

function parseRole(value: unknown): Role | null {
  return value === "professional" || value === "employer" ? value : null;
}

function parseToken(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{20,200}$/.test(value) ? value : null;
}

function accountTypeLabel(role: Role): string {
  return role === "employer" ? "an employer" : "a professional";
}

/** Issues a single-use token, stores only its hash, and returns the raw token. */
async function issueAuthToken(
  client: PoolClient,
  userId: string,
  purpose: "verify_email" | "reset_password",
  ttlHours: number,
): Promise<string> {
  const token = newToken();
  await client.query(
    "INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, $3, now() + make_interval(hours => $4))",
    [hashToken(token), userId, purpose, ttlHours],
  );
  return token;
}

/** Failed sign-in attempts per IP and email. In memory, so it resets on restart. */
const failedLogins = new Map<string, { count: number; resetAt: number }>();

function loginKey(req: Request, email: string): string {
  return `${req.ip}|${email}`;
}

function isLoginLocked(key: string): boolean {
  const entry = failedLogins.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failedLogins.delete(key);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

function recordLoginFailure(key: string): void {
  const now = Date.now();
  const entry = failedLogins.get(key);
  if (!entry || now > entry.resetAt) {
    failedLogins.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function createAuthRouter({ pool, appOrigin, isProduction }: AuthDeps): Router {
  const router = Router();

  router.post("/register", async (req: Request, res: Response) => {
    const email = parseEmail(req.body?.email);
    const password = parsePassword(req.body?.password);
    const fullName = parseName(req.body?.fullName);
    const role = parseRole(req.body?.role);
    if (!email || !password || !fullName || !role) {
      res.status(400).json({
        error: "Check your name, email, password (at least 8 characters) and account type.",
      });
      return;
    }
    const organisation = role === "employer" ? parseOrganisation(req.body?.organisation) : null;
    if (role === "employer" && !organisation) {
      res.status(400).json({ error: "Check the organisation name, industry, size, location and account type." });
      return;
    }

    const passwordHash = await hashPassword(password);
    try {
      const user = await inTransaction(pool, async (client) => {
        const { rows } = await client.query<{ id: string }>(
          "INSERT INTO users (email, password_hash, full_name, role) VALUES ($1, $2, $3, $4) RETURNING id",
          [email, passwordHash, fullName, role],
        );
        const userId = rows[0].id;
        if (organisation) {
          await client.query(
            `INSERT INTO organisations (owner_id, name, industry, size, location, website, account_type)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              userId,
              organisation.name,
              organisation.industry,
              organisation.size,
              organisation.location,
              organisation.website,
              organisation.accountType,
            ],
          );
        }
        const token = await issueAuthToken(client, userId, "verify_email", VERIFY_TTL_HOURS);
        await sendMail(
          client,
          {
            to: email,
            subject: "Verify your Arcway email",
            text: `Welcome to Arcway, ${fullName}.\n\nVerify your email: ${appOrigin}/?verify=${token}\n\nThis link expires in ${VERIFY_TTL_HOURS} hours.`,
          },
          isProduction,
        );
        return userId;
      });

      const token = await createSession(pool, user);
      setSessionCookie(res, token, isProduction);
      const current = await loadUserById(pool, user);
      res.status(201).json({ user: current ? publicUser(current) : null });
    } catch (error) {
      if ((error as { code?: string }).code === "23505") {
        res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
        return;
      }
      throw error;
    }
  });

  router.post("/login", async (req: Request, res: Response) => {
    const email = parseEmail(req.body?.email);
    const password = typeof req.body?.password === "string" ? req.body.password : null;
    const requestedRole = req.body?.role === undefined ? null : parseRole(req.body.role);
    if (!email || !password) {
      res.status(400).json({ error: "Enter your email and password." });
      return;
    }

    const key = loginKey(req, email);
    if (isLoginLocked(key)) {
      res.status(429).json({ error: "Too many failed attempts. Try again in 15 minutes." });
      return;
    }

    const { rows } = await pool.query<{
      id: string;
      email: string;
      full_name: string;
      role: Role;
      password_hash: string;
      email_verified_at: Date | null;
    }>(
      "SELECT id, email, full_name, role, password_hash, email_verified_at FROM users WHERE lower(email) = $1",
      [email],
    );
    const user = rows[0];
    const passwordOk = await verifyPassword(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (!user || !passwordOk) {
      recordLoginFailure(key);
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    if (requestedRole && requestedRole !== user.role) {
      res.status(403).json({
        error: `This account is registered as ${accountTypeLabel(user.role)}. Choose that account type to sign in.`,
      });
      return;
    }

    failedLogins.delete(key);
    const token = await createSession(pool, user.id);
    setSessionCookie(res, token, isProduction);
    const current = await loadUserById(pool, user.id);
    res.json({ user: current ? publicUser(current) : null });
  });

  router.post("/logout", async (req: Request, res: Response) => {
    const token = readSessionToken(req);
    if (token) {
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
    }
    clearSessionCookie(res, isProduction);
    res.json({ ok: true });
  });

  router.get("/me", async (req: Request, res: Response) => {
    const token = readSessionToken(req);
    const user = token ? await findSessionUser(pool, token) : null;
    if (!user) {
      res.status(401).json({ error: "Please sign in to continue." });
      return;
    }
    res.json({ user: publicUser(user) });
  });

  router.post("/verify-email", async (req: Request, res: Response) => {
    const token = parseToken(req.body?.token);
    if (!token) {
      res.status(400).json({ error: "This verification link is invalid or has expired." });
      return;
    }
    const verified = await inTransaction(pool, async (client) => {
      const { rows } = await client.query<{ user_id: string }>(
        `UPDATE auth_tokens SET used_at = now()
          WHERE token_hash = $1 AND purpose = 'verify_email' AND used_at IS NULL AND expires_at > now()
          RETURNING user_id`,
        [hashToken(token)],
      );
      if (!rows[0]) return false;
      await client.query("UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1", [
        rows[0].user_id,
      ]);
      return true;
    });
    if (!verified) {
      res.status(400).json({ error: "This verification link is invalid or has expired." });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/resend-verification", requireAuth(pool), async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    if (user.emailVerified) {
      res.json({ ok: true, message: "Your email is already verified." });
      return;
    }
    await inTransaction(pool, async (client) => {
      const token = await issueAuthToken(client, user.id, "verify_email", VERIFY_TTL_HOURS);
      await sendMail(
        client,
        {
          to: user.email,
          subject: "Verify your Arcway email",
          text: `Verify your email: ${appOrigin}/?verify=${token}\n\nThis link expires in ${VERIFY_TTL_HOURS} hours.`,
        },
        isProduction,
      );
    });
    res.json({ ok: true, message: "A new verification email is on its way." });
  });

  const forgotMessage = "If an account exists for that email, we've sent reset instructions.";

  router.post("/forgot-password", async (req: Request, res: Response) => {
    const email = parseEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    const { rows } = await pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM users WHERE lower(email) = $1",
      [email],
    );
    const user = rows[0];
    if (user) {
      try {
        await inTransaction(pool, async (client) => {
          const token = await issueAuthToken(client, user.id, "reset_password", RESET_TTL_HOURS);
          await sendMail(
            client,
            {
              to: user.email,
              subject: "Reset your Arcway password",
              text: `Reset your password: ${appOrigin}/?reset=${token}\n\nThis link expires in ${RESET_TTL_HOURS} hour. If you did not ask for this, you can ignore this email.`,
            },
            isProduction,
          );
        });
      } catch (error) {
        // Same response either way, so a mail failure does not reveal the account.
        console.error("Could not send password reset email:", error);
      }
    }
    res.json({ ok: true, message: forgotMessage });
  });

  router.post("/reset-password", async (req: Request, res: Response) => {
    const token = parseToken(req.body?.token);
    const password = parsePassword(req.body?.password);
    if (!token || !password) {
      res.status(400).json({ error: "Choose a password of at least 8 characters, using a valid reset link." });
      return;
    }
    const passwordHash = await hashPassword(password);
    const reset = await inTransaction(pool, async (client) => {
      const { rows } = await client.query<{ user_id: string }>(
        `UPDATE auth_tokens SET used_at = now()
          WHERE token_hash = $1 AND purpose = 'reset_password' AND used_at IS NULL AND expires_at > now()
          RETURNING user_id`,
        [hashToken(token)],
      );
      if (!rows[0]) return false;
      const userId = rows[0].user_id;
      // Clicking a reset link proves control of the inbox.
      await client.query(
        "UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1",
        [userId, passwordHash],
      );
      // Sign out every existing session for this account.
      await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
      return true;
    });
    if (!reset) {
      res.status(400).json({ error: "This reset link is invalid or has expired." });
      return;
    }
    clearSessionCookie(res, isProduction);
    res.json({ ok: true, message: "Your password has been reset. Sign in with your new password." });
  });

  return router;
}
