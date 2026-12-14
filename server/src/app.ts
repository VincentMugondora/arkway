import { existsSync } from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import type { Pool } from "pg";
import { createAuthRouter } from "./auth-routes.js";
import { organisationHandler, updateOrganisationHandler } from "./organisation.js";
import { onboardingHandlers } from "./onboarding.js";
import { dashboardHandler } from "./dashboard.js";
import {
  createApplicationHandler,
  listApplicationsHandler,
  updateApplicationHandler,
} from "./applications.js";
import {
  downloadApplicantCvFileHandler,
  listEmployerApplicationsHandler,
  updateEmployerApplicationHandler,
} from "./employer-applications.js";
import {
  addShortlistHandler,
  getEmployerTalentHandler,
  listEmployerTalentHandler,
  listShortlistHandler,
  removeShortlistHandler,
  updateShortlistHandler,
} from "./employer-talent.js";
import {
  createConversationHandler,
  getConversationHandler,
  listConversationsHandler,
  sendMessageHandler,
} from "./messages.js";
import {
  listSavedJobsHandler,
  removeSavedJobHandler,
  saveJobHandler,
} from "./saved-jobs.js";
import { getProfileHandler, updateProfileHandler } from "./profile.js";
import {
  changePasswordHandler,
  deleteAccountHandler,
  getSettingsHandler,
  updateAccountHandler,
  updateSettingsHandler,
} from "./settings.js";
import {
  CV_UPLOAD_LIMIT_BYTES,
  CV_UPLOAD_TYPES,
  createCvHandler,
  cvListHandler,
  deleteCvHandler,
  downloadCvFileHandler,
  extractUploadedCvHandler,
  getCvHandler,
  updateCvHandler,
  uploadCvHandler,
} from "./cvs.js";
import { suggestCvHandler } from "./cv-ai.js";
import { requireAuth, requireRole } from "./session.js";
import {
  closeExpiredJobs,
  createJobHandler,
  employerJobsHandler,
  jobDetailHandler,
  listJobsHandler,
  updateJobStatusHandler,
} from "./jobs.js";
import { syncExternalJobs } from "./external-jobs.js";

export interface AppDeps {
  pool: Pool;
  appOrigin: string;
  isProduction: boolean;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  if (deps.isProduction) {
    app.set("trust proxy", 1);
  }
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (deps.isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Scheduled job feed sync & expired-deadline cleanup (invoked by Vercel Cron or an authorized trigger).
  app.get("/api/cron/sync-jobs", async (req, res) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      const auth = req.headers.authorization;
      if (auth !== `Bearer ${cronSecret}`) {
        res.status(401).json({ error: "Unauthorized." });
        return;
      }
    }
    const expiredClosed = await closeExpiredJobs(deps.pool);
    const reports = await syncExternalJobs(deps.pool);
    const imported = reports.reduce((sum, r) => sum + (r.ok ? r.imported : 0), 0);
    const externalClosed = reports.reduce((sum, r) => sum + (r.ok ? r.closed : 0), 0);
    res.json({ ok: true, expiredClosed, imported, externalClosed, reports });
  });

  app.use("/api/auth", createAuthRouter(deps));

  // Account & notification settings (any signed-in user).
  const signedIn = [requireAuth(deps.pool)];
  app.get("/api/settings", ...signedIn, getSettingsHandler(deps.pool));
  app.put("/api/settings", ...signedIn, updateSettingsHandler(deps.pool));
  app.patch("/api/account", ...signedIn, updateAccountHandler(deps.pool));
  app.post("/api/auth/change-password", ...signedIn, changePasswordHandler(deps.pool));
  app.delete("/api/account", ...signedIn, deleteAccountHandler(deps.pool, deps.isProduction));

  // Professional onboarding: progress is saved after every step.
  const onboarding = onboardingHandlers(deps.pool);
  const professionalOnly = [requireAuth(deps.pool), requireRole("professional")];
  app.get("/api/onboarding", ...professionalOnly, onboarding.get);
  app.put("/api/onboarding", ...professionalOnly, onboarding.save);
  app.post("/api/onboarding/complete", ...professionalOnly, onboarding.complete);

  // Professional structured profile and employer visibility.
  app.get("/api/profile", ...professionalOnly, getProfileHandler(deps.pool));
  app.put("/api/profile", ...professionalOnly, updateProfileHandler(deps.pool));

  // Professional dashboard figures, read from the database.
  app.get("/api/dashboard", ...professionalOnly, dashboardHandler(deps.pool));

  // The professional's CV versions.
  app.get("/api/cvs", ...professionalOnly, cvListHandler(deps.pool));
  app.post("/api/cvs", ...professionalOnly, createCvHandler(deps.pool));
  app.post("/api/cvs/suggest", ...professionalOnly, suggestCvHandler(deps.pool));
  app.get("/api/cvs/:id", ...professionalOnly, getCvHandler(deps.pool));
  app.put("/api/cvs/:id", ...professionalOnly, updateCvHandler(deps.pool));
  app.delete("/api/cvs/:id", ...professionalOnly, deleteCvHandler(deps.pool));
  // An uploaded PDF or DOCX is sent as the raw file body, so only this route accepts those types.
  app.post(
    "/api/cvs/uploads",
    ...professionalOnly,
    express.raw({ type: [...CV_UPLOAD_TYPES], limit: CV_UPLOAD_LIMIT_BYTES }),
    uploadCvHandler(deps.pool),
  );
  app.get("/api/cvs/:id/file", ...professionalOnly, downloadCvFileHandler(deps.pool));
  app.post("/api/cvs/:id/extract", ...professionalOnly, extractUploadedCvHandler(deps.pool));

  // The professional's saved (bookmarked) jobs.
  app.get("/api/saved-jobs", ...professionalOnly, listSavedJobsHandler(deps.pool));
  app.post("/api/saved-jobs", ...professionalOnly, saveJobHandler(deps.pool));
  app.delete("/api/saved-jobs/:jobId", ...professionalOnly, removeSavedJobHandler(deps.pool));

  // The professional's applications to jobs.
  app.get("/api/applications", ...professionalOnly, listApplicationsHandler(deps.pool));
  app.post("/api/applications", ...professionalOnly, createApplicationHandler(deps.pool));
  app.patch("/api/applications/:id", ...professionalOnly, updateApplicationHandler(deps.pool));

  // Employer organisation, created at sign-up.
  const employerOnly = [requireAuth(deps.pool), requireRole("employer")];
  app.get("/api/employer/organisation", ...employerOnly, organisationHandler(deps.pool));
  app.put("/api/employer/organisation", ...employerOnly, updateOrganisationHandler(deps.pool));
  app.get("/api/employer/applications", ...employerOnly, listEmployerApplicationsHandler(deps.pool));
  app.patch("/api/employer/applications/:id", ...employerOnly, updateEmployerApplicationHandler(deps.pool));
  app.get(
    "/api/employer/applications/:id/cv-file",
    ...employerOnly,
    downloadApplicantCvFileHandler(deps.pool),
  );
  app.get("/api/employer/talent", ...employerOnly, listEmployerTalentHandler(deps.pool));
  app.get("/api/employer/talent/:id", ...employerOnly, getEmployerTalentHandler(deps.pool));
  app.get("/api/employer/shortlist", ...employerOnly, listShortlistHandler(deps.pool));
  app.post("/api/employer/shortlist", ...employerOnly, addShortlistHandler(deps.pool));
  app.patch(
    "/api/employer/shortlist/:professionalId",
    ...employerOnly,
    updateShortlistHandler(deps.pool),
  );
  app.delete(
    "/api/employer/shortlist/:professionalId",
    ...employerOnly,
    removeShortlistHandler(deps.pool),
  );

  // Job listings. Browsing is public; only active listings are shown.
  app.get("/api/jobs", listJobsHandler(deps.pool));
  app.get("/api/jobs/:id", jobDetailHandler(deps.pool));
  app.get("/api/employer/jobs", ...employerOnly, employerJobsHandler(deps.pool));
  app.post("/api/employer/jobs", ...employerOnly, createJobHandler(deps.pool));
  app.patch("/api/employer/jobs/:id", ...employerOnly, updateJobStatusHandler(deps.pool));

  // Messaging between employers and professionals (strictly scoped to participants).
  app.get("/api/messages/conversations", requireAuth(deps.pool), listConversationsHandler(deps.pool));
  app.post("/api/messages/conversations", requireAuth(deps.pool), createConversationHandler(deps.pool));
  app.get("/api/messages/conversations/:id", requireAuth(deps.pool), getConversationHandler(deps.pool));
  app.post("/api/messages/conversations/:id", requireAuth(deps.pool), sendMessageHandler(deps.pool));

  // Role-gate examples. Replaced by the real workspace APIs in later steps.
  app.get("/api/professional/status", ...professionalOnly, (_req, res) => {
    res.json({ ok: true, workspace: "professional" });
  });
  app.get("/api/employer/status", ...employerOnly, (_req, res) => {
    res.json({ ok: true, workspace: "employer" });
  });

  // Unmatched API routes always return JSON 404 rather than falling through to the SPA.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  // In production, serve the built Vite frontend from dist/ with a SPA fallback.
  if (deps.isProduction) {
    const distDir = path.resolve(process.cwd(), "dist");
    const indexHtml = path.join(distDir, "index.html");
    if (existsSync(indexHtml)) {
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: "7d",
        }),
      );
      app.get(/.*/, (_req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(indexHtml);
      });
    }
  }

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
