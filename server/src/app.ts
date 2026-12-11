import express, { type NextFunction, type Request, type Response } from "express";
import type { Pool } from "pg";
import { createAuthRouter } from "./auth-routes.js";
import { requireAuth, requireRole } from "./session.js";

export interface AppDeps {
  pool: Pool;
  appOrigin: string;
  isProduction: boolean;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "10kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/auth", createAuthRouter(deps));

  // Role-gate examples. Replaced by the real workspace APIs in later steps.
  app.get(
    "/api/professional/status",
    requireAuth(deps.pool),
    requireRole("professional"),
    (_req, res) => {
      res.json({ ok: true, workspace: "professional" });
    },
  );
  app.get("/api/employer/status", requireAuth(deps.pool), requireRole("employer"), (_req, res) => {
    res.json({ ok: true, workspace: "employer" });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (error as { status?: number }).status;
    if (status && status >= 400 && status < 500) {
      res.status(status).json({ error: "The request could not be read." });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });

  return app;
}
