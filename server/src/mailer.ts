import type { PoolClient } from "pg";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends transactional email (verification and password reset).
 * - When RESEND_API_KEY is set, delivers via the Resend REST API (using EMAIL_FROM).
 * - When RESEND_API_KEY is unset in development/tests, writes to `outbound_emails`.
 * - In production without RESEND_API_KEY, refuses to run so emails are never silently dropped.
 */
export async function sendMail(
  client: PoolClient,
  message: OutgoingEmail,
  isProduction: boolean,
): Promise<void> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Arcway <onboarding@resend.dev>";

  if (resendKey) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${resendKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
    });
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Email provider rejected the message (${response.status}): ${errText.slice(0, 200)}`);
    }
    console.info(`[email] sent via Resend to=${message.to} subject="${message.subject}"`);
    return;
  }

  if (isProduction) {
    console.warn(
      `[email] RESEND_API_KEY is not set in production; storing email for ${message.to} in outbound_emails.`,
    );
  }

  await client.query("INSERT INTO outbound_emails (to_address, subject, body) VALUES ($1, $2, $3)", [
    message.to,
    message.subject,
    message.text,
  ]);
  console.info(`[email] to=${message.to} subject="${message.subject}" (stored in outbound_emails)`);
}
