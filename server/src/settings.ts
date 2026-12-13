import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Request, Response } from "express";
import type { Pool } from "pg";
import { clearSessionCookie, readSessionToken, type CurrentUser } from "./session.js";

export interface UserSettingsData {
  emailAlerts: boolean;
  applicationReminders: boolean;
  vacancyChanges: boolean;
}

const DEFAULT_SETTINGS: UserSettingsData = {
  emailAlerts: true,
  applicationReminders: true,
  vacancyChanges: true,
};

interface SettingsRow {
  email_alerts: boolean;
  application_reminders: boolean;
  vacancy_changes: boolean;
}

function toSettings(row: SettingsRow | undefined): UserSettingsData {
  if (!row) return { ...DEFAULT_SETTINGS };
  return {
    emailAlerts: Boolean(row.email_alerts),
    applicationReminders: Boolean(row.application_reminders),
    vacancyChanges: Boolean(row.vacancy_changes),
  };
}

/** GET /api/settings: return the signed-in user's notification preferences. */
export function getSettingsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const { rows } = await pool.query<SettingsRow>(
      "SELECT email_alerts, application_reminders, vacancy_changes FROM user_settings WHERE user_id = $1",
      [user.id],
    );
    res.json({ settings: toSettings(rows[0]) });
  };
}

/** PUT /api/settings: update notification preferences. */
export function updateSettingsHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { rows: existing } = await pool.query<SettingsRow>(
      "SELECT email_alerts, application_reminders, vacancy_changes FROM user_settings WHERE user_id = $1",
      [user.id],
    );
    const current = toSettings(existing[0]);

    const emailAlerts = body.emailAlerts === undefined ? current.emailAlerts : body.emailAlerts;
    const applicationReminders =
      body.applicationReminders === undefined ? current.applicationReminders : body.applicationReminders;
    const vacancyChanges = body.vacancyChanges === undefined ? current.vacancyChanges : body.vacancyChanges;

    if (
      typeof emailAlerts !== "boolean" ||
      typeof applicationReminders !== "boolean" ||
      typeof vacancyChanges !== "boolean"
    ) {
      res.status(400).json({ error: "Settings values must be true or false." });
      return;
    }

    const { rows } = await pool.query<SettingsRow>(
      `INSERT INTO user_settings (user_id, email_alerts, application_reminders, vacancy_changes, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (user_id) DO UPDATE SET
         email_alerts = EXCLUDED.email_alerts,
         application_reminders = EXCLUDED.application_reminders,
         vacancy_changes = EXCLUDED.vacancy_changes,
         updated_at = now()
       RETURNING email_alerts, application_reminders, vacancy_changes`,
      [user.id, emailAlerts, applicationReminders, vacancyChanges],
    );
    res.json({ settings: toSettings(rows[0]) });
  };
}

/** PATCH /api/account: update the signed-in user's full name. */
export function updateAccountHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
    if (!fullName || fullName.length > 120) {
      res.status(400).json({ error: "Enter a full name (up to 120 characters)." });
      return;
    }
    await pool.query("UPDATE users SET full_name = $2, updated_at = now() WHERE id = $1", [
      user.id,
      fullName,
    ]);
    res.json({ fullName });
  };
}

/** POST /api/auth/change-password: verify current password, set a new one, and revoke other sessions. */
export function changePasswordHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!currentPassword || newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: "Enter your current password and a new password of at least 8 characters." });
      return;
    }

    const { rows } = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [user.id],
    );
    if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      res.status(400).json({ error: "Your current password is incorrect." });
      return;
    }

    const nextHash = await bcrypt.hash(newPassword, 12);
    await pool.query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1", [
      user.id,
      nextHash,
    ]);

    const currentToken = readSessionToken(req);
    if (currentToken) {
      const currentHash = createHash("sha256").update(currentToken).digest("hex");
      await pool.query("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2", [
        user.id,
        currentHash,
      ]);
    }

    res.json({ message: "Your password has been updated." });
  };
}

/** DELETE /api/account: permanently delete the signed-in user's account and clear the session cookie. */
export function deleteAccountHandler(pool: Pool, isProduction: boolean) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    await pool.query("DELETE FROM users WHERE id = $1", [user.id]);
    clearSessionCookie(res, isProduction);
    res.json({ ok: true });
  };
}
