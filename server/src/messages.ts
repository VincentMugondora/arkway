import type { Request, Response } from "express";
import type { Pool } from "pg";
import type { CurrentUser } from "./session.js";

export interface ConversationSummary {
  id: number;
  counterpartId: string;
  counterpartName: string;
  counterpartSubtitle: string;
  jobTitle: string | null;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

export interface ChatMessage {
  id: number;
  senderId: string;
  senderName: string;
  fromSelf: boolean;
  body: string;
  createdAt: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/messages/conversations: list conversations for the signed-in employer or professional. */
export function listConversationsHandler(pool: Pool) {
  return async (_req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;

    if (user.role === "employer") {
      const { rows } = await pool.query<{
        id: string;
        professional_id: string;
        professional_name: string;
        profession: string | null;
        job_title: string | null;
        last_message: string | null;
        last_message_at: Date;
        unread_count: string;
      }>(
        `SELECT c.id,
                c.professional_id,
                u.full_name AS professional_name,
                po.data->>'profession' AS profession,
                j.title AS job_title,
                (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
                COALESCE(
                  (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1),
                  c.updated_at
                ) AS last_message_at,
                (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread_count
           FROM conversations c
           JOIN organisations o ON o.id = c.organisation_id
           JOIN users u ON u.id = c.professional_id
           LEFT JOIN professional_onboarding po ON po.user_id = c.professional_id
           LEFT JOIN jobs j ON j.id = c.job_id
          WHERE o.owner_id = $1
          ORDER BY last_message_at DESC`,
        [user.id],
      );

      const conversations: ConversationSummary[] = rows.map((row) => ({
        id: Number(row.id),
        counterpartId: row.professional_id,
        counterpartName: row.professional_name,
        counterpartSubtitle: row.profession || "Professional",
        jobTitle: row.job_title ?? null,
        lastMessage: row.last_message ?? "Conversation started",
        lastMessageAt: row.last_message_at.toISOString(),
        unreadCount: Number(row.unread_count ?? 0),
      }));
      res.json({ conversations });
      return;
    }

    const { rows } = await pool.query<{
      id: string;
      organisation_id: string;
      organisation_name: string;
      industry: string;
      job_title: string | null;
      last_message: string | null;
      last_message_at: Date;
      unread_count: string;
    }>(
      `SELECT c.id,
              c.organisation_id,
              o.name AS organisation_name,
              o.industry,
              j.title AS job_title,
              (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
              COALESCE(
                (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1),
                c.updated_at
              ) AS last_message_at,
              (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread_count
         FROM conversations c
         JOIN organisations o ON o.id = c.organisation_id
         LEFT JOIN jobs j ON j.id = c.job_id
        WHERE c.professional_id = $1
        ORDER BY last_message_at DESC`,
      [user.id],
    );

    const conversations: ConversationSummary[] = rows.map((row) => ({
      id: Number(row.id),
      counterpartId: row.organisation_id,
      counterpartName: row.organisation_name,
      counterpartSubtitle: row.industry || "Employer",
      jobTitle: row.job_title ?? null,
      lastMessage: row.last_message ?? "Conversation started",
      lastMessageAt: row.last_message_at.toISOString(),
      unreadCount: Number(row.unread_count ?? 0),
    }));
    res.json({ conversations });
  };
}

/** POST /api/messages/conversations: employer starts or opens a conversation with a visible or applicant professional. */
export function createConversationHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    if (user.role !== "employer") {
      res.status(403).json({ error: "Only employers can initiate new conversations." });
      return;
    }

    const orgRes = await pool.query<{ id: string }>(
      `SELECT id FROM organisations WHERE owner_id = $1 LIMIT 1`,
      [user.id],
    );
    const orgId = orgRes.rows[0]?.id;
    if (!orgId) {
      res.status(400).json({ error: "No organisation is linked to this employer account." });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const professionalId = typeof body.professionalId === "string" ? body.professionalId.trim() : "";
    if (!UUID_RE.test(professionalId)) {
      res.status(400).json({ error: "Choose a valid professional to message." });
      return;
    }

    const jobId =
      typeof body.jobId === "number" && Number.isInteger(body.jobId) && body.jobId > 0
        ? body.jobId
        : null;
    const initialMessage =
      typeof body.initialMessage === "string" ? body.initialMessage.trim() : "";
    if (initialMessage.length > 2000) {
      res.status(400).json({ error: "Message must be under 2,000 characters." });
      return;
    }

    const allowed = await pool.query<{ id: string }>(
      `SELECT u.id
         FROM users u
         LEFT JOIN professional_profiles pp ON pp.user_id = u.id
        WHERE u.id = $1 AND u.role = 'professional'
          AND (
            COALESCE(pp.visible_to_employers, false) = true
            OR EXISTS (
              SELECT 1 FROM applications a JOIN jobs j ON j.id = a.job_id
               WHERE a.user_id = u.id AND j.organisation_id = $2
            )
          )
        LIMIT 1`,
      [professionalId, orgId],
    );
    if (!allowed.rows[0]) {
      res.status(404).json({ error: "This professional cannot be contacted right now." });
      return;
    }

    let validJobId: number | null = null;
    if (jobId) {
      const jobCheck = await pool.query<{ id: string }>(
        `SELECT id FROM jobs WHERE id = $1 AND organisation_id = $2 LIMIT 1`,
        [jobId, orgId],
      );
      if (jobCheck.rows[0]) validJobId = jobId;
    }

    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO conversations (organisation_id, professional_id, job_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (organisation_id, professional_id)
       DO UPDATE SET updated_at = now(),
                     job_id = COALESCE(EXCLUDED.job_id, conversations.job_id)
       RETURNING id`,
      [orgId, professionalId, validJobId],
    );
    const conversationId = Number(rows[0].id);

    if (initialMessage) {
      await pool.query(
        `INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)`,
        [conversationId, user.id, initialMessage],
      );
    }

    res.status(201).json({ conversationId });
  };
}

async function verifyParticipant(
  pool: Pool,
  conversationId: number,
  user: CurrentUser,
): Promise<{
  id: number;
  counterpartId: string;
  counterpartName: string;
  counterpartSubtitle: string;
  jobTitle: string | null;
} | null> {
  const { rows } = await pool.query<{
    id: string;
    owner_id: string;
    professional_id: string;
    organisation_id: string;
    organisation_name: string;
    industry: string;
    professional_name: string;
    profession: string | null;
    job_title: string | null;
  }>(
    `SELECT c.id, o.owner_id, c.professional_id, c.organisation_id,
            o.name AS organisation_name, o.industry,
            u.full_name AS professional_name,
            po.data->>'profession' AS profession,
            j.title AS job_title
       FROM conversations c
       JOIN organisations o ON o.id = c.organisation_id
       JOIN users u ON u.id = c.professional_id
       LEFT JOIN professional_onboarding po ON po.user_id = c.professional_id
       LEFT JOIN jobs j ON j.id = c.job_id
      WHERE c.id = $1`,
    [conversationId],
  );
  const row = rows[0];
  if (!row) return null;
  if (user.role === "employer" && row.owner_id === user.id) {
    return {
      id: Number(row.id),
      counterpartId: row.professional_id,
      counterpartName: row.professional_name,
      counterpartSubtitle: row.profession || "Professional",
      jobTitle: row.job_title ?? null,
    };
  }
  if (user.role === "professional" && row.professional_id === user.id) {
    return {
      id: Number(row.id),
      counterpartId: row.organisation_id,
      counterpartName: row.organisation_name,
      counterpartSubtitle: row.industry || "Employer",
      jobTitle: row.job_title ?? null,
    };
  }
  return null;
}

/** GET /api/messages/conversations/:id: fetch messages in a conversation and mark incoming messages read. */
export function getConversationHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    const conversation = await verifyParticipant(pool, id, user);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    await pool.query(
      `UPDATE messages
          SET read_at = now()
        WHERE conversation_id = $1 AND sender_id <> $2 AND read_at IS NULL`,
      [id, user.id],
    );

    const { rows } = await pool.query<{
      id: string;
      sender_id: string;
      sender_name: string;
      body: string;
      created_at: Date;
    }>(
      `SELECT m.id, m.sender_id, u.full_name AS sender_name, m.body, m.created_at
         FROM messages m
         JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = $1
        ORDER BY m.created_at ASC`,
      [id],
    );

    const messages: ChatMessage[] = rows.map((row) => ({
      id: Number(row.id),
      senderId: row.sender_id,
      senderName: row.sender_name,
      fromSelf: row.sender_id === user.id,
      body: row.body,
      createdAt: row.created_at.toISOString(),
    }));

    res.json({ conversation, messages });
  };
}

/** POST /api/messages/conversations/:id: send a message in an existing conversation. */
export function sendMessageHandler(pool: Pool) {
  return async (req: Request, res: Response) => {
    const user = res.locals.user as CurrentUser;
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    const conversation = await verifyParticipant(pool, id, user);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    const raw = (req.body ?? {}) as Record<string, unknown>;
    const body = typeof raw.body === "string" ? raw.body.trim() : "";
    if (!body || body.length > 2000) {
      res.status(400).json({ error: "Write a message between 1 and 2,000 characters." });
      return;
    }

    const { rows } = await pool.query<{ id: string; created_at: Date }>(
      `INSERT INTO messages (conversation_id, sender_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, created_at`,
      [id, user.id, body],
    );
    await pool.query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [id]);

    const message: ChatMessage = {
      id: Number(rows[0].id),
      senderId: user.id,
      senderName: user.fullName,
      fromSelf: true,
      body,
      createdAt: rows[0].created_at.toISOString(),
    };
    res.status(201).json({ message });
  };
}
