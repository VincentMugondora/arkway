import type { PoolClient } from "pg";

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Development mailer: writes the email to the `outbound_emails` table instead of
 * sending it. In production it refuses to run, so a launch never silently drops
 * verification or reset emails. Connect a real provider here before launch.
 */
export async function sendMail(
  client: PoolClient,
  message: OutgoingEmail,
  isProduction: boolean,
): Promise<void> {
  if (isProduction) {
    throw new Error("No email provider is configured. Connect one before launch.");
  }
  await client.query("INSERT INTO outbound_emails (to_address, subject, body) VALUES ($1, $2, $3)", [
    message.to,
    message.subject,
    message.text,
  ]);
  console.info(`[dev email] to=${message.to} subject="${message.subject}" (stored in outbound_emails)`);
}
