# Arcway

Arcway helps professionals build polished profiles and CVs, discover tailored job opportunities, customise applications, and track their career progress in one place. It also includes an employer side for posting jobs, reviewing applications, shortlisting talent, and managing the organisation profile.

Arcway is a full-stack career platform backed by an Express API and PostgreSQL database. Professionals can register, complete onboarding, manage their profile and visibility, build/upload/export CVs with Gemini AI assistance, discover matched jobs, save opportunities, apply directly or externally, and message employers. Employers can publish and manage vacancies, review applications and submitted CVs, discover opted-in talent, manage shortlists with private notes, edit their organisation profile, and message candidates.

## Credits

- **Designed by** Munyaradzi Mamu
- **Developed by** Vincent Mugondora: [vincentmugondora.com](https://vincentmugondora.com)
- **Studio:** [Zimnovate](https://zimnovate.co.zw)

## Tech stack

- React 19 and React DOM 19
- TypeScript 5.7
- Vite 8 with `@vitejs/plugin-react`
- Tailwind CSS v4 through `@tailwindcss/vite`
- lucide-react for icons
- oxfmt for formatting

## Getting started

Requirements: Node.js 22, pnpm 10 (pinned in `.mise.toml`), and a PostgreSQL database (version 13 or newer).

```powershell
pnpm install
pnpm db:migrate
pnpm dev
```

`pnpm dev` starts both the website and the API in one terminal. The front end runs on port 8443 and forwards `/api` requests to the API on port 4000. Stopping `pnpm dev` (Ctrl+C) stops both. Database settings are read from `.env` (see below). `npm run dev` and `npm start` work the same way.

Environment variables:

| Variable       | Default                 | Purpose                                                                 |
| -------------- | ----------------------- | ----------------------------------------------------------------------- |
| `DATABASE_URL` | none (required)         | PostgreSQL connection string                                            |
| `DATABASE_SSL` | off                     | Set to `true` for hosted databases such as Supabase (certificates are verified) |
| `DATABASE_CA_FILE` | none                | Path to the provider's CA certificate, used with `DATABASE_SSL=true` when the default trust store does not accept the chain |
| `API_PORT`     | `4000`                  | Port for the API server                                                 |
| `APP_ORIGIN`   | `http://localhost:8443` | Front-end address used in links inside emails                           |
| `PORT`         | `8443`                  | Port for the Vite dev server                                            |
| `NODE_ENV`     | unset                   | Set to `production` to turn on secure cookies and disable the dev mailer |
| `GEMINI_API_KEY` | none                  | Google Gemini API key used by `POST /api/cvs/suggest` for CV writing suggestions |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Optional Gemini model override for CV writing suggestions |
| `RESEND_API_KEY` | none                  | Resend API key for real verification and password-reset emails (falls back to `outbound_emails` in dev) |
| `EMAIL_FROM`   | `Arcway <onboarding@resend.dev>` | Sender address used with Resend |
| `JOB_SYNC_INTERVAL_MINUTES` | unset      | Optional background external job feed sync interval in minutes (minimum 15) |

## Scripts

| Command             | What it does                                               |
| ------------------- | ---------------------------------------------------------- |
| `pnpm dev`          | Starts the website (hot reload) and the API (reload on change) together, via `scripts/dev.mjs` |
| `pnpm build`        | Production build to `dist/`                                |
| `pnpm preview`      | Serves the production build locally                        |
| `pnpm format`       | Formats the code with oxfmt                                |
| `pnpm api`          | Starts only the API server, with reload on change          |
| `pnpm start`        | Starts only the API server once, without reload (for running it without editing) |
| `pnpm db:migrate`   | Applies database migrations that have not run yet          |
| `pnpm test:api`     | Runs the API tests (needs `DATABASE_URL`; use a test database) |
| `pnpm jobs:sync`    | Imports listings from the job feeds; needs `DATABASE_URL`. Adzuna also needs `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` |
| `pnpm typecheck:api`| Type-checks the server code                                |

## Authentication (step 1)

- Registration asks for a name, email, password (at least 8 characters) and account type (professional or employer). It signs the user in and sends a verification email.
- Sign-in checks the password and the account type. Failed attempts are rate-limited per IP and email: 10 failures in 15 minutes.
- Sessions are random tokens stored as SHA-256 hashes in the database. They are sent in an `httpOnly`, `SameSite=Lax` cookie that lasts 7 days (`SESSION_TTL_DAYS` in `server/src/session.ts`).
- Passwords are stored with bcrypt (cost 12).
- Verification links expire after 24 hours. Password reset links expire after 1 hour and can be used once. A successful reset signs out every session for that account.
- Workspace routes are protected by role: a professional cannot open employer routes, and the reverse.
- Development email: the mailer writes messages to the `outbound_emails` table instead of sending them. In production it refuses to run until an email provider is connected.

## API

| Method | Path                            | Access        | Purpose                                      |
| ------ | ------------------------------- | ------------- | -------------------------------------------- |
| GET    | `/api/health`                   | Public        | Liveness check                               |
| POST   | `/api/auth/register`            | Public        | Create an account and sign in                |
| POST   | `/api/auth/login`               | Public        | Sign in (optional `role` must match)         |
| POST   | `/api/auth/logout`              | Public        | End the current session                      |
| GET    | `/api/auth/me`                  | Signed in     | Current user                                 |
| POST   | `/api/auth/verify-email`        | Public (token)| Confirm an email address                     |
| POST   | `/api/auth/resend-verification` | Signed in     | Send a new verification email                |
| POST   | `/api/auth/forgot-password`     | Public        | Send a reset link (same reply for every email) |
| POST   | `/api/auth/reset-password`      | Public (token)| Set a new password and sign out all sessions |
| GET    | `/api/settings`                 | Signed in     | Notification preferences (`emailAlerts`, `applicationReminders`, `vacancyChanges`) |
| PUT    | `/api/settings`                 | Signed in     | Save notification preferences |
| PATCH  | `/api/account`                  | Signed in     | Update the signed-in user's full name |
| POST   | `/api/auth/change-password`     | Signed in     | Verify current password, update password hash, and revoke other sessions |
| DELETE | `/api/account`                  | Signed in     | Permanently delete the signed-in user's account and clear the session cookie |
| GET    | `/api/onboarding`               | Professional  | Saved onboarding progress and account details |
| PUT    | `/api/onboarding`               | Professional  | Save answers for one step (`{ step, data }`) |
| POST   | `/api/onboarding/complete`      | Professional  | Finish onboarding; 400 lists missing required answers |
| GET    | `/api/profile`                  | Professional  | Structured profile details (experience, education, projects, certifications, links, languages, employer visibility) |
| PUT    | `/api/profile`                  | Professional  | Save structured profile details or toggle employer visibility |
| GET    | `/api/dashboard`                | Professional  | Profile completeness, open listing counts, the professional's application counts and CV count (with the latest CV), read from the database |
| GET    | `/api/cvs`                      | Professional  | The signed-in professional's CV versions, most recently updated first |
| POST   | `/api/cvs`                      | Professional  | Create a CV with a name, target role and content (pre-filled from account/profile when `content` is omitted) |
| POST   | `/api/cvs/suggest`              | Professional  | Generate a grounded Gemini AI writing suggestion for a CV section (optionally tailored to a job) |
| POST   | `/api/cvs/uploads`              | Professional  | Keep an uploaded PDF or DOCX (raw file body, up to 5 MB, name in `X-File-Name`) as a new CV |
| GET    | `/api/cvs/:id/file`             | Professional  | Download the original uploaded file of one of the professional's CVs |
| POST   | `/api/cvs/:id/extract`          | Professional  | Extract the original PDF or DOCX content of an uploaded CV into its editable sections |
| GET    | `/api/cvs/:id`                  | Professional  | One of the professional's CVs, with its content (404 for anyone else's) |
| PUT    | `/api/cvs/:id`                  | Professional  | Save changes to a CV's name, target role or content |
| DELETE | `/api/cvs/:id`                  | Professional  | Permanently delete one of the professional's CVs |
| GET    | `/api/saved-jobs`               | Professional  | List the signed-in professional's saved job ids, newest first |
| POST   | `/api/saved-jobs`               | Professional  | Save (bookmark) a job (`{ jobId }`) |
| DELETE | `/api/saved-jobs/:jobId`        | Professional  | Remove a saved job |
| GET    | `/api/applications`             | Professional  | The professional's applications, most recent first |
| POST   | `/api/applications`             | Professional  | Apply to an employer job with one of the professional's CVs, or record a referral to an imported listing (no CV) |
| PATCH  | `/api/applications/:id`         | Professional  | Change the note on an application, or the status of an external referral (the employer sets a direct application's status) |
| GET    | `/api/employer/organisation`    | Employer      | The employer's organisation profile (including description, culture note, and contact email) |
| PUT    | `/api/employer/organisation`    | Employer      | Update the employer's organisation profile details |
| GET    | `/api/jobs`                     | Public        | Active listings from employers and job sites, newest first. Imported listings have `external: true` and an `applyUrl` |
| GET    | `/api/jobs/:id`                 | Public        | One active listing (imported listings use ids above 1000000000) |
| GET    | `/api/employer/jobs`            | Employer      | The organisation's listings, all statuses    |
| POST   | `/api/employer/jobs`            | Employer      | Publish a listing for the organisation       |
| PATCH  | `/api/employer/jobs/:id`        | Employer      | Set a listing to Active, Paused or Closed    |
| GET    | `/api/employer/applications`    | Employer      | List direct applications submitted to the employer's listings, with applicant details and submitted CV |
| PATCH  | `/api/employer/applications/:id` | Employer     | Update an application's status and private internal recruiter note |
| GET    | `/api/employer/applications/:id/cv-file` | Employer | View or download the original uploaded CV file attached to an application |
| GET    | `/api/employer/talent`          | Employer      | List discoverable professionals who enabled Employer visibility (no private contact details) |
| GET    | `/api/employer/talent/:id`      | Employer      | Read one discoverable professional's public profile (or an applicant's profile) |
| GET    | `/api/employer/shortlist`       | Employer      | List the organisation's shortlisted professionals, list categories, and private notes |
| POST   | `/api/employer/shortlist`       | Employer      | Add a professional to the organisation's shortlist |
| PATCH  | `/api/employer/shortlist/:professionalId` | Employer | Update the list category or private note for a shortlisted professional |
| DELETE | `/api/employer/shortlist/:professionalId` | Employer | Remove a professional from the organisation's shortlist |
| GET    | `/api/messages/conversations`   | Signed in     | List the signed-in employer or professional's conversations with last message and unread count |
| POST   | `/api/messages/conversations`   | Employer      | Start or open a conversation with a discoverable or applicant professional (optional initial message) |
| GET    | `/api/messages/conversations/:id` | Signed in   | Read messages in an owned conversation and mark incoming messages read |
| POST   | `/api/messages/conversations/:id` | Signed in   | Send a message in an owned conversation |
| GET    | `/api/professional/status`      | Professional  | Role-gate check (placeholder for later steps)|
| GET    | `/api/employer/status`          | Employer      | Role-gate check (placeholder for later steps)|

Employer registration (`POST /api/auth/register` with `role: "employer"`) requires an `organisation` object: `name`, `industry`, `size`, `location`, `accountType` and an optional `website` (http or https). The organisation is saved unverified, in the same transaction as the account.

## Onboarding (step 2)

- Professionals work through five steps: account details, professional background, professional information (CV upload or manual), career preferences and a review.
- Each Continue saves that step's answers. "Save and continue later" saves and leaves; the next sign-in resumes at the saved step.
- Answers are checked on the server against a fixed list of fields and options. Unknown fields or values are rejected.
- Completion requires a profession, a location and an experience level. The server records the completion time, and sign-in reports `onboardingCompleted`. Professionals who have not finished go to onboarding when they sign in.
- An uploaded CV is kept as the original file, as one of the professional's CVs. Reading its contents is not built yet.

## Project structure

```
index.html               HTML shell with the #root element
public/
  favicon.png            Site icon
  robots.txt             Disallows search engine crawling
src/
  main.tsx               React entry point
  App.tsx                All pages, components, and app state
  index.css              Global styles, fonts, and reusable classes
  lib/api.ts             Browser helper for calling the API
  vite-env.d.ts          Vite type declarations
server/
  src/index.ts           API entry point (Express)
  src/app.ts             App setup: routes, role gates, error handling
  src/auth-routes.ts     Registration, sign-in, verification and password reset
  src/session.ts         Session cookies, auth and role middleware
  src/security.ts        Password hashing and token helpers
  src/mailer.ts          Email (development outbox)
  src/db.ts              Connection pool, transactions and migration runner
  src/migrate-cli.ts     Runs migrations from the command line
  migrations/            Numbered SQL migrations (001_auth.sql, ...)
  test/auth.test.ts      API tests for authentication and role access
vite.config.ts           Vite config (React, Tailwind, "@" alias, /api proxy)
AGENTS.md                Guide for AI coding agents working in this repo
```

## Application pages

Navigation is handled in `src/App.tsx` through a `Page` type, so there is no router library.

- **Public:** landing, sign-in and create account (`auth`), and onboarding
- **Candidate:** overview, jobs, saved jobs, job detail, profile, CVs, CV editor, applications, and settings
- **Employer:** employer overview, talent directory and talent profile, job listings, post a job, employer applications, shortlist, messages, organisation profile, and employer settings

## Styling

- Use Tailwind utility classes in JSX. Shared component styles live in `src/index.css`.
- Global element styles (resets and defaults for `body`, headings, `button`, `input`) go inside `@layer base { ... }`.
- Brand colours are CSS variables in `:root` in `src/index.css`.
- Home page design tokens (colours, type scale, radii, transitions) are defined in an `@theme` block in `src/index.css`, so they work as Tailwind utilities such as `bg-light-surface`, `text-display-xl` and `duration-state-change`.
- Material Symbols icons use the `material-symbols-outlined` class; the font is loaded in `src/index.css`.

## Roadmap

Current status against the Product Requirements Document (Phase 1: Core Marketplace MVP). The app is a clickable front-end prototype. Most screens exist, but data is mocked and nothing is saved on the server.

**Status key:** Built = screen and interaction exist. Partial = screen exists with real gaps. Missing = not in the code.

### Professional workspace

- [Built] Registration, sign-in, sign-out, email verification and password reset (step 1, backed by the API and PostgreSQL).
- [Built] Role selection and onboarding (5-step professional flow). Answers are saved on the server and resume at sign-in. CV upload is not read yet.
- [Partial] My profile: the name, email, role, location, profession, experience, education, career preferences and completion come from the database. Edit them through the onboarding screens (`Edit answers`). Summary, work experience, skills, projects, certifications, languages and portfolio links are shown as "Not added yet" because they are not stored yet.
- [Partial] CV upload: accepts PDF and DOCX (up to 5 MB), checks the file's contents, and keeps it with the professional's CVs for download. The file is not read or parsed, so its details are not added to the CV.
- [Partial] CV creation and editing: sections, rename, duplicate and delete; edits are not saved between visits.
- [Partial] CV preview and export: preview exists; export is disabled ("Export service not connected").
- [Partial] Profile privacy settings: the visibility toggle saves nothing.
- [Built] Job discovery, search, filters and job detail, from the database (active listings only).
- [Built] Jobs from other job sites: each has an apply button that opens the original advert in a new tab, and shows where it came from. Imported by `pnpm jobs:sync` from public job feeds: Remotive, Arbeitnow, RemoteOK, We Work Remotely, Jobicy and Himalayas (no keys needed), and Adzuna once its keys are set.
- [Built] Saved jobs (stored in browser storage only).
- [Missing] Match labels: hidden until the matching step calculates them from the profile.
- [Partial] Direct applications: the apply flow sends the application with one of the professional's CVs and saves it. The employer's review of it is not built yet.
- [Partial] External application redirects: the apply button opens the employer's site. Arcway does not record that referral yet, so the applications page shows only direct applications.
- [Built] Application tracking: the applications page lists the professional's applications from the database, with notes and, for external referrals, status updates.
- [Partial] Professional dashboard: the greeting, job list, profile strength, open listings, saved jobs and applications figures are real. The CV card shows the latest CV from the database.

### Employer workspace

- [Partial] Employer registration and organisation profile: the account and organisation are saved at sign-up (step 2). There is no screen yet to view or edit the organisation profile (step 7).
- [Partial] Employer verification: "Verification not completed" state only; no review process.
- [Built] Employer dashboard (mock data).
- [Partial] Discover Talent directory: cards, filters and sorting over mock profiles.
- [Built] Professional profile view for employers (mock data).
- [Partial] Save and shortlist talent: local state only.
- [Built] Job creation and publishing: the 4-step form saves the listing to the database.
- [Built] Job listing management: pause, reopen and close listings, saved in the database.
- [Partial] Application review and status updates: session only.
- [Partial] Messaging (beyond Phase 1): conversations in memory only; nothing is sent.
- [Partial] Notifications: panel and preferences exist; not connected to events.

### Platform

- [Built] Shared authentication and role-based permissions on the server (step 1). The workspace screens are not yet tied to role checks on their data.
- [Partial] Backend, database and API: Node.js, Express and PostgreSQL with authentication tables. Profiles, CVs, jobs and applications are on the server. Employer review of applications is not built yet.
- [Missing] Employer-side application review and status management.
- [Missing] CV parsing from PDF and DOCX, and PDF / DOCX export.
- [Missing] Matching calculated from the profile.
- [Missing] Secure document storage.
- [Missing] Administration, moderation, reporting and blocking.
- [Missing] Privacy enforcement: private contact details must never appear in search results.
- [Missing] Employer verification review workflow.
- [Missing] AI writing suggestions that the user must approve. The CV editor saves what the person writes, but the writing assistant was removed until real suggestions exist.
- [Partial] Responsive layouts: CSS exists; not tested on devices yet.
- [Missing] Data protection review against Zimbabwean law before launch.

### Next steps (PRD build order)

1. ~~Shared architecture and authentication.~~ Done: API, PostgreSQL, sign-up, sign-in, verification, password reset and role gates. Still to do: production email provider and rate limits in a shared store.
2. ~~Role selection and onboarding.~~ Done: professional onboarding is saved on the server with tests (34 API tests), and employer organisation details are stored at sign-up. Still to do: CV reading in the profile step (step 3).
3. Professional profile system.
4. CV management.
5. ~~Job listings and discovery.~~ Done: listings are stored in PostgreSQL, browsable by the public, and managed by employers. Match scores come with the matching step.
6. Saved jobs and applications.
7. Employer organisation profile and dashboard.
8. Discover Talent directory and shortlisting.
9. Job creation and management.
10. Application review and status management.
11. Essential notifications.
12. Administration and moderation.
13. Testing across devices and a controlled pilot.

### Open questions

- Product name: the PRD uses both "Arcway" and "Kwanisa". The app uses Arcway.

## Deploying to production

1. Set the required environment variables on your host (see `.env.example`):
   - `NODE_ENV=production`
   - `APP_ORIGIN=https://your-domain.com`
   - `DATABASE_URL` (Supabase Session pooler URL) and `DATABASE_SSL=true`
   - `GEMINI_API_KEY` (CV extraction and writing assistant)
   - `RESEND_API_KEY` and `EMAIL_FROM` (verification and password-reset emails on a verified domain)
   - Optional: `JOB_SYNC_INTERVAL_MINUTES=360`
2. Build command: `npm run build:prod` (or `pnpm build:prod`).
3. Start command: `npm run start:prod` (runs pending migrations, then starts Express on `PORT`, serving both `/api/*` and the built `dist/` SPA).
4. Health check URL: `GET /api/health` (returns `200 {"ok":true}`).
5. Admin CLI helpers:
   - Verify an employer organisation: `npm run org:verify -- <owner-email-or-org-name> verified`
   - Remove QA test accounts before launch: `npm run qa:cleanup -- --apply`

## Changelog

- **Uniform Home page scaling across laptops (`src/App.tsx`, `src/index.css`):** added `.landing-root` (`min-h-screen`) to the Home page and included it in the `@media (min-width: 1680px)` (`zoom: 1.14`) and `@media (min-width: 2200px)` (`zoom: 1.25`) scaling rules so the Home page renders at the same visual proportions on 1920x1080+ laptops as on 1440px laptops.

- **Consistent proportions across 1280px, 1440px, and 1920px laptops (`src/index.css`):**
  - Tightened `.auth-shell` height/padding and locked Auth heading sizes (`42px` / `32px`) so role selection and sign-up fit cleanly without vertical clipping on `1280x800` and `1440x900` screens.
  - Widened Onboarding to `700px` and raised Onboarding/modal input & label font sizes (`13px–15px`) so forms are never tiny on high-resolution screens.
  - Added `@media (min-width: 1680px)` scaling (`zoom: 1.14`) on `.onboarding`, `.auth-page`, and `.app-shell` so `1920x1080` 100%-DPI laptops match the visual density of `1440px` laptops (while keeping Landing untouched and `@media print` at `zoom: 1`).

- **Automatic job sync on Vercel Cron & deadline expiry (`server/src/jobs.ts`, `server/src/dashboard.ts`, `server/src/app.ts`, `vercel.json`):**
  - Filtered expired jobs (`deadline < CURRENT_DATE`) out of `GET /api/jobs`, `GET /api/jobs/:id`, and `GET /api/dashboard` so listings past their due date are never shown to job seekers.
  - Added `GET /api/cron/sync-jobs` (secured by `CRON_SECRET` when set) and scheduled it daily (`0 6 * * *`) in `vercel.json` to close expired employer jobs and sync fresh external job feeds automatically.

- **Graceful email fallback in production (`server/src/mailer.ts`):** when `RESEND_API_KEY` is not yet configured in production (e.g. initial Vercel deploy), `sendMail` now logs a warning and stores the email in `outbound_emails` instead of throwing a 500 error during sign-up.

- **Resilient `DATABASE_CA_FILE` fallback on Vercel (`server/src/db.ts`):** checked `existsSync(caFile)` before reading `DATABASE_CA_FILE` so a local Windows certificate path copied into Vercel environment variables does not crash with `ENOENT`, falling back cleanly on Vercel when `DATABASE_CA_CERT` is not set.

- **Uniform laptop dimensions (`src/index.css`):** locked `.app-page` to a consistent `max-width: 1200px` centered container with fixed `32px` desktop page headings, made `.app-area` a full-height flex column so workspace footers align evenly, and lowered the tablet sidebar-collapse breakpoint from `1050px` to `960px` so 13"/14" laptops at 125%–150% display scaling render the same desktop layout as wider laptops.

- **Vercel deployment support (`api/index.ts`, `vercel.json`, `server/src/db.ts`):** added a Vercel Serverless Function entrypoint (`api/index.ts`) and `vercel.json` rewrites so `/api/*` routes run through Express on Vercel alongside the static Vite frontend in `dist/`. Extended `server/src/db.ts` to support inline `DATABASE_CA_CERT` (or `DATABASE_SSL_REJECT_UNAUTHORIZED=false`) and small serverless pool sizing (`max: 3` on Vercel).

- **Final UI polish pass (`src/index.css`):** vertically centered `<select>` text across Onboarding and modals, added clean spacing for the My Profile Skills input and helper text, and constrained `.messages-layout` height with internal scrolling so the message composer stays above the fold on desktop screens.

- **Workspace credits footer, metadata, and Job Detail category fix:** added `CreditsFooter` (`Designed by Munyaradzi Mamu · Developed by Vincent Mugondora (vincentmugondora.com · zimnovate.co.zw)`) to both `AppShell` and `EmployerShell` in `src/App.tsx`, added author metadata and `index, follow` to `index.html`, and fixed the hardcoded `"Product & Design"` chip on `JobDetail` to render `job.category`.

- **Production Milestone 4 (Employer Verification Utility and Pre-Launch Cleanup):**
  - Added `server/src/verify-org-cli.ts` (`npm run org:verify`) to mark employer organisations as `verified` or `pending` safely from the CLI.
  - Added `server/src/cleanup-qa-cli.ts` (`npm run qa:cleanup`) to preview and remove `qa-emp-*` / `qa-pro-*` test accounts before launch, and cleaned up existing QA accounts from Supabase.
  - Added the **Deploying to production** guide to `README.md`.

- **Production Milestone 3 (Automated API Tests for New Routes):**
  - Added `server/test/profile-settings.test.ts` covering `/api/profile`, `/api/saved-jobs`, `/api/settings`, `/api/account`, and `/api/auth/change-password`.
  - Added `server/test/employer-workflow.test.ts` covering `/api/employer/applications`, `/api/employer/talent` (including privacy enforcement), `/api/employer/shortlist`, `/api/employer/organisation`, and `/api/messages/conversations` (including participant isolation).
  - Wired both suites into `test:api` in `package.json`.

- **Production Milestone 2 (Environment, Robots, and Deployment Scripts):**
  - Added production startup warnings in `server/src/index.ts` when `APP_ORIGIN`, `RESEND_API_KEY`, or `GEMINI_API_KEY` are missing in `NODE_ENV=production`.
  - Cleaned and expanded `.env.example` with all production variables (`NODE_ENV`, `PORT`, `APP_ORIGIN`, database SSL, Gemini, Resend, and scheduled job sync).
  - Added `build:prod` and `start:prod` scripts to `package.json` (running `migrate-cli.ts` safely before starting the server).
  - Updated `public/robots.txt` to allow crawling public pages while keeping `/api/` disallowed.

- **Production Milestone 1 (Server, Static Serving, and Security Hardening):**
  - Updated `server/src/app.ts` to enable `trust proxy` in production, set security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and production `Strict-Transport-Security`), raise JSON body limit to `256kb` for large CVs, return JSON `404` for unknown `/api/*` routes, and serve the built `dist/` SPA with an `index.html` fallback when `NODE_ENV=production`.
  - Updated `server/src/index.ts` to read `PORT ?? API_PORT ?? 4000` and handle graceful `SIGTERM` / `SIGINT` shutdown.

- **Employer Milestone 5 (End-to-End Browser QA and Polish):**
  - Ran a full live browser QA pass covering Employer sign-up, Post Job, My Job Listings, Organisation Profile, Employer Settings, Professional onboarding + visibility + CV creation + direct application, Employer Applications review + CV preview + status sync, Discover Talent + Shortlist + private notes, and two-way Messaging.
  - Fixed stale client-side auth state on Sign out (`handleSignOut` clears all session and workspace state immediately), optimistic Shortlist button toggling on Talent Profile, hardcoded `"ND"` avatar and mock notifications/recent activity on `EmployerShell` and `EmployerOverview`, added `"Shortlisted"` tab to Professional Applications, added `role="dialog"` to Employer review/CV modals, and tightened form label stacking on Employer Settings.
  - Updated the top overview in `README.md` to reflect the completed full-stack platform.

- **Employer Milestone 4 (Employer and Professional Messaging):**
  - Added migration `017_messages.sql` (`conversations` and `messages` tables) and `server/src/messages.ts` (`GET/POST /api/messages/conversations`, `GET/POST /api/messages/conversations/:id`) with strict participant access checks.
  - Replaced static prototype messages with the shared `MessagesInbox` component in `src/App.tsx`, wired **Message professional**, **Invite to apply**, and **Contact applicant** to create/open live conversations, and added a **Messages** inbox tab to the Professional sidebar so professionals can reply directly.

- **Employer Milestone 3 (Organisation Profile and Employer Settings):**
  - Added migration `016_organisation_profile.sql` (`description`, `culture_note`, `contact_email` on `organisations`) and `PUT /api/employer/organisation` in `server/src/organisation.ts` and `server/src/app.ts`.
  - Wired `OrganisationProfile` in `src/App.tsx` to `GET/PUT /api/employer/organisation` (replacing hardcoded `"Northstar Digital"` values) and refreshed the signed-in sidebar organisation name on save.
  - Wired `EmployerSettings` in `src/App.tsx` to the real `/api/account`, `/api/auth/change-password`, `/api/settings`, and `DELETE /api/account` endpoints.

- **Employer Milestone 2 (Discover Talent Directory and Shortlist):**
  - Added migration `015_employer_shortlist.sql` (`employer_shortlist` table) and `server/src/employer-talent.ts` (`GET /api/employer/talent`, `GET /api/employer/talent/:id`, `GET/POST/PATCH/DELETE /api/employer/shortlist`).
  - Enforced privacy so Discover Talent only returns professionals with `visible_to_employers = true` and never exposes private email addresses or contact credentials.
  - Wired `EmployerOverview`, `TalentDirectory`, `EmployerTalentProfile`, and `ShortlistedTalent` in `src/App.tsx` to live API data with persistent shortlisting, list filtering, and private recruiter notes.

- **Employer Milestone 1 (Employer Applications Review and Status Sync):**
  - Added migration `014_employer_application_notes.sql` (`applications.employer_note`) and `server/src/employer-applications.ts` (`GET /api/employer/applications`, `PATCH /api/employer/applications/:id`, `GET /api/employer/applications/:id/cv-file`).
  - Updated `GET /api/employer/jobs` (`server/src/jobs.ts`) to return real `applicants` counts per job listing.
  - Wired `EmployerOverview` and `EmployerApplications` in `src/App.tsx` to live API data, allowing employers to filter applicants by vacancy or status, preview submitted structured CVs or uploaded files, and save status changes and private internal notes that sync to the professional's Applications screen.

- **New Arcway brand logo:** replaced the placeholder 3-bar icon with the new Arcway geometric "A" mark with rising path in `Brand`, `ArcwayMark` (`src/App.tsx`), and `public/favicon.svg` (`index.html`).
- **Tightened Discover Jobs cards to match reference:** removed the extra `Apply on ...` button from `JobRow` cards (keeping it on Job Detail and Saved Jobs), capped card skill chips at 4 per card, prevented title overflow with `min-width: 0` on `.job-main`, and aligned the category filter `<select>` vertically.
- **Browser QA bug fixes:**
  - Reload job listings with fresh match scores when a signed-in professional navigates to Overview, Discover jobs, or Saved jobs (so match badges appear immediately after finishing Onboarding or editing My Profile without needing a page reload).
  - Kept the CV editor's right-hand Writing assistant panel visible at laptop widths (`190px 1fr 260px`) instead of hiding it via `display: none`.
  - Auto-closed the notifications popover when navigating between sidebar pages.
  - Replaced hardcoded `"Saved 16 Jun"` text on Saved jobs, hid the green checkmark when CV edits are unsaved, and tightened `<select>` alignment.
- **Milestone 8 (Custom CV sections, role reordering, and live notifications):**
  - Added optional `customSections` support to `CvContent` in `server/src/cvs.ts` and enabled **Add section** in the CV editor (e.g. Projects, Certifications, Languages, References) with inline editing, preview, and PDF export.
  - Added **Move up** / **Move down** role reordering in the CV editor's Work experience section.
  - Replaced the hardcoded prototype notifications and `82%` sidebar progress in `AppShell` with live profile completion and real notifications derived from the user's dashboard and saved jobs.
- **Milestone 7 (Real Email Delivery and Scheduled Job Sync):**
  - Updated `server/src/mailer.ts` to send real verification and password-reset emails via the Resend REST API when `RESEND_API_KEY` (and optional `EMAIL_FROM`) are set, while keeping the `outbound_emails` fallback in local dev/tests.
  - Updated `server/src/index.ts` to support optional background job feed syncing via `JOB_SYNC_INTERVAL_MINUTES` (minimum 15 minutes).
- **Milestone 6 (Job Match Scores and "Why It Fits" breakdown):** added `server/src/matching.ts` and enriched `GET /api/jobs` and `GET /api/jobs/:id` with real, explainable `match` scores (0 to 100), `matchReasons`, and `matchGaps` whenever a professional is signed in (computed from profile/CV skills, profession, experience level, location, and work preferences). Updated `JobDetail` to display the real job description, skills, and match breakdown instead of placeholder copy.
- **Milestone 5 (Persist Settings: Account, Security, Visibility, Notifications):** new migration `013_user_settings.sql` adds `user_settings`, and `server/src/settings.ts` adds `GET/PUT /api/settings`, `PATCH /api/account`, `POST /api/auth/change-password`, and `DELETE /api/account`. All four tabs on **Settings** now load and persist real data to PostgreSQL (replacing the hardcoded prototype values).
- **Milestone 4 (Full Profile persistence and Employer visibility toggle):** new migration `012_profile_details.sql` adds `professional_profiles`, and `server/src/profile.ts` adds `GET /api/profile` and `PUT /api/profile`. Every section on **My Profile** (Work experience, Education, Projects, Certifications, Portfolio & links, Languages) plus the **Employer visibility** toggle now saves to PostgreSQL, and new CVs automatically pull profile experience, education, and portfolio links as well.
- **Milestone 3 (Persist Saved Jobs in PostgreSQL):** new migration `011_saved_jobs.sql` adds the `saved_jobs` table, and `server/src/saved-jobs.ts` adds `GET /api/saved-jobs`, `POST /api/saved-jobs`, and `DELETE /api/saved-jobs/:jobId`. Saved jobs now load from and sync with the database on professional sign-in instead of living only in browser `localStorage`.
- **Milestone 2 (Direct "Tailor my CV" from job listings):** clicking **Tailor my CV** on any job detail page opens your latest CV (or creates one pre-filled from your profile and uploaded CV if you have none) directly in the CV editor with that job pre-selected in the Writing assistant's **Match to a job** picker.
- **Milestone 1 (CV PDF Export, Delete CV, and real templates):**
  - Added `DELETE /api/cvs/:id` (`server/src/cvs.ts`, `server/src/app.ts`) and `"DELETE"` support in `src/lib/api.ts`; enabled the delete button on CV cards with confirmation.
  - Enabled the **Export** button in the CV editor with print-ready `@media print` CSS (`src/index.css`) that outputs an ATS-friendly, selectable-text A4 PDF of only `.cv-paper` with clean read-only rendering.
  - Added distinct `.template-modern` styling for `Modern minimal` (accent top border, pill section labels, left-bordered experience timeline) alongside `Editorial clean` in both the CV editor and preview modal.
- **Record "Clicked Apply" on external job clicks:** new migration `010_clicked_apply_status.sql` adds `'Clicked Apply'` to `applications.status`. Clicking **Apply on ...** on any external job (Discover jobs, Saved jobs, or Job detail) opens the original advert and immediately saves the job to **My Applications** with status `Clicked Apply` (also selectable in the tabs and editable from the application detail modal).
- **My Applications empty state matches reference:** matched the exact empty-state markup and copy from `code.zip` (`No <tab> applications` / `Applications with this status will appear here.`, without the extra `Browse jobs` button) while keeping the live `/api/applications` backend intact.
- **Uploaded CV content extraction & AI improvements for every section:**
  - **Read original PDF/DOCX CVs:** uploading a PDF or DOCX via `POST /api/cvs/uploads` now extracts the original CV's full structured content (`personal`, `summary`, `experience`, `education`, and all `skills`) using Gemini's native PDF reader and built-in Node ZIP/XML parsing for DOCX (zero extra packages). Clicking **Create CV** (`POST /api/cvs`) automatically pulls and merges everything from your latest uploaded CV (extracting it on the fly if it was uploaded earlier) together with your account and profile details. Added `POST /api/cvs/:id/extract` and a **"Load original content into editor"** button in the CV editor as well.
  - **Whole-CV AI review in one click:** `POST /api/cvs/suggest` now reviews the entire CV at once and returns grounded suggestions across every section (`Personal details` headline, `Professional summary`, each `Work experience` entry, `Education`, and `Skills`). In the CV editor's right-hand panel, each section suggestion can be applied or dismissed individually, or all applied together with **Apply all**.
- **Auto-filled CV personal details & Gemini AI writing assistant:**
  - **Auto-fill from account & profile:** `POST /api/cvs` now automatically pre-fills `fullName`, `email`, `location`, `headline`, `summary`, `education`, and `skills` from the signed-in user's account and onboarding profile when `content` is omitted. Opening an existing CV in the editor also fills any blank stable personal fields (`fullName`, `email`, `location`, `headline`) automatically.
  - **Gemini AI CV writing assistant:** added `POST /api/cvs/suggest` (`server/src/cv-ai.ts`) using `GEMINI_API_KEY` (default model `gemini-3.5-flash-lite`). Wired all four quick actions (`Improve writing`, `Rewrite professionally`, `Highlight relevant skills`, `Tailor to a job`) in the CV editor's right-hand panel, with an optional job selector (active Arcway listings or a custom job title) and explicit `Use suggestion` / `Dismiss` approval.
- **Primary colour updated to home page dark navy (`#172033`):** set `--indigo` and `--blue` in `src/index.css` to `#172033` (hover `#0f172a`), with matching dark navy focus outlines, shadows, and `.auth-brand-panel` gradient. Home page tokens are unchanged.
- **Visual parity pass on non-home pages (API preserved):** matched the remaining UI details from the Figma export (`code.zip`) while keeping the home page, indigo primary colour (`#3730a3`), and all backend API connections intact:
  - **CV editor:** moved all section editing directly onto the CV paper (`Personal details`, `Professional summary`, `Work experience`, `Education`, `Skills`) so the paper always renders the full editorial layout and defaults to `Professional summary` (`activeSection = 1`), leaving the right-hand collapsible `Writing assistant` panel clean and matching the export. Real autosave and `PUT /api/cvs/:id` persistence stay intact.
  - **My Profile:** restored per-section `Edit` and `Add ...` buttons matching the reference (`PROFESSIONAL SUMMARY` and `SKILLS` open inline editing; `EXPERIENCE LEVEL`, `EDUCATION`, and `CAREER PREFERENCES` open onboarding; unbacked sections stay disabled with "coming soon").
  - **Post Job:** restored the `Save as draft` button (disabled until drafts exist in the API) alongside `Publish job` on the review step.
  - **CSS (`src/index.css`):** fixed `.verification-state > button:not(.button)` so the primary button on the email verification screen keeps its full-width indigo button styling instead of being overridden by the small link rule; excluded `.auth-error` and `.auth-notice` from `.auth-form-panel form > p` and `.verification-state > p` so error and notice banners render with their own colors and spacing; styled the CV card download icon link (`.cv-card-copy > div > a:not(.button)`) to match the bordered 34x34 icon buttons, and added `.form-error` styling for inline form errors.
- **Email verification links match the reference:** "Resend verification email" and "Edit registration details" use the reference's small link style, one under the other under the main button. The paragraph keeps the real sentence about the email sent to the person's address.
- **CV editor laid out as the reference:** the editor has the reference's autosave label, a disabled "Add section" button, and a writing-assistant panel (header, "Working on", suggestion card and quick actions). The assistant is not connected: its buttons are disabled and it does not write text. Saving, the section form and the preview still use your saved CV.
- **Post Job details saved:** new migration `009_job_details.sql` adds salary minimum and maximum, number of positions, responsibilities, qualifications and additional instructions to job listings. The form has these fields, and the review step shows salary and positions. Application method ("Direct" or "External") is not built yet, because an external listing needs a website address and changes how applications work.
- **Profile summary and skills are editable:** "Edit profile" on the profile page turns the summary and skills into editors, saved through the onboarding answers API (`summary` up to 1,000 characters, `skills` up to 500 characters, comma-separated). These answers do not count toward profile completion. Work experience is not editable yet, because there is no table for it.
- **Editor page preview has zoom:** the CV preview has a zoom control (50% to 150%, starting at 90%) matching the export. It only changes the on-screen size, not the saved CV.
- **Remaining screens compared with the Figma export:** Overview, Profile, Post Job, Onboarding and Job details already use the export's layout, steps and controls. The differences that remain are data or features the backend does not have yet: sample figures and names, the Profile inline editor, the Post Job salary, positions and responsibilities fields, the Job details "Apply now" link to the editor, and the Editor writing assistant (not built, so not shown).
- **Screens compared with the Figma export (`code.zip`):** the stylesheet and app shell already matched, and the CVs and Applications screens already used the export's layout. Changed: the Applications tabs include Draft, and the top-bar avatar shows the signed-in person's initials instead of "FM". Left as they are on purpose, because the export shows sample content or features that have no backend yet: sample CV names and extracted-upload wording, the Applications "Important date" field, the Delete CV button (disabled until a delete API exists), and the Landing page (kept as it is at your request).
- **Email verification screen matches the reference:** "Resend verification email" and "Edit registration details" now sit on their own lines as small links under the main button, as in the reference layout. The layout itself already matched.
- **Tests cannot wipe your real database:** the API tests delete every user and listing in the database they connect to. `pnpm test:api` now first runs `scripts/check-test-db.mjs`, which refuses any database whose name does not end in `_test`. Keep your real accounts in a database with another name (for example `arcway`), and use `arcway_test` only for tests.
- **Signed-in people skip the sign-in screens:** while a session is active, the header's Sign in and the sign-up buttons open the dashboard instead of the sign-in or sign-up forms. Email verification and password reset links still open their screen. Sessions last 7 days (cookie and server record), and a valid session restores the last screen on refresh.
- **One command runs the whole app:** `pnpm dev` (or `npm run dev`) starts the website and the API together, from `scripts/dev.mjs`. If either one stops, the other is stopped too. `pnpm start` runs only the API once, without reload. Both programs are started with Node directly, not through a shell, so Ctrl+C stops them fully on Windows. The script exits if port 8443 or 4000 is already in use, which means a server from an earlier run is still going; stop that one first.
- **Database settings come from a `.env` file:** `pnpm api`, `pnpm db:migrate` and `pnpm jobs:sync` read `DATABASE_URL`, `DATABASE_SSL` and `DATABASE_CA_FILE` from `.env` in the project folder. Copy `.env.example` to `.env` and fill it in. `.env` is ignored by git, and `.env.example` is committed. Values already set in the PowerShell window take precedence over the file, so close the window if an old value is still set. `pnpm test:api` does not read `.env`, so the tests keep using the database named in the window (they clear it).
- **Uploaded CVs can be opened from the editor:** an uploaded CV's editor shows a notice explaining that its sections start empty, with a "View original" link that opens the file in a new tab (`GET /api/cvs/:id/file?view=1`). Reading the uploaded file into the sections is not built yet. 1 more CV test (94 API tests in total).
- **Sign-in opens at sign-in, and lasts 7 days:** the header's Sign in button opens the sign-in form instead of the sign-up choice (the other buttons still open sign-up). Sessions last 7 days, down from 30, for both the cookie and the server record. Sessions already issued keep their old expiry until the person signs in again.
- **Database certificate file is read by the app:** `DATABASE_CA_FILE` names the CA certificate for `DATABASE_SSL=true`, so the migration and API no longer depend on `NODE_EXTRA_CA_CERTS` being set in the same shell. Certificate checks stay on.
- **Uploaded CVs are kept and shown:** the onboarding upload and the My CVs "Upload CV" button now send the PDF or DOCX to the server (`POST /api/cvs/uploads`). Each upload becomes one of the professional's CVs, named after the file, and appears on My CVs with a "Download original" link (`GET /api/cvs/:id/file`). Migration `008_cv_files.sql` stores the file. Files are checked for type (PDF or DOCX, by their contents) and size (5 MB). Onboarding no longer shows a fake "Information extracted" result: it says the file is saved, and that reading it isn't available yet. Files chosen before this change were never sent, so they have to be uploaded again. 6 new API tests in `server/test/cvs.test.ts`.
- **My CVs page matches the reference design:** the page always shows the grid. With no CVs yet, the dashed "Create a new CV" card appears on its own, instead of a text empty state. The header has an Upload CV button next to Create CV. The card copy now reads "Start from a clean template". (Upload was later enabled; see the CV upload entry.)
- **Dashboard matches the reference design:** the overview's CV panel now shows the latest CV as a document preview, with its status and last update, as in the reference (`code.zip`). The application panel shows a three-stage pipeline (Submitted, Review, Interview) from real counts; `GET /api/dashboard` returns those counts in `applications.pipeline`. Layout, classes and stylesheet already matched the reference; the colours and fonts are unchanged, because the home page colour was set as the site primary.
- **Dashboard applications are real:** `GET /api/dashboard` now returns the professional's application total and how many were sent in the last 7 days. The Applications figure and the application panel on the overview show those counts (the panel says "No applications yet" only when there are none). 1 new test in `server/test/dashboard.test.ts`, and the existing dashboard checks now include the new field.
- **Dashboard CV card is real:** `GET /api/dashboard` also returns the CV count and the most recently updated CV. The overview's CV card shows that CV's name and when it was last updated, with "Open my CVs"; it shows "No CV yet" only when there are none. 1 more dashboard test.
- **Applications are saved and read from the database:** new `applications` table (migration `007_applications.sql`) and `GET`, `POST` and `PATCH /api/applications` (`server/src/applications.ts`). Applying from a job now sends the chosen CV (loaded from `GET /api/cvs`) and saves the application; applying twice to the same job is refused. The applications page lists the professional's own applications, with notes and, for external referrals, status updates. The page's sample applications, the fake CV list in the apply dialog, and the fake "Submitted" confirmation were removed. An application keeps a copy of the job title, company and CV name, so it still reads correctly if the job closes or the CV is renamed. The apply dialog's external branch is unchanged and still not reachable from the job page. 10 new API tests in `server/test/applications.test.ts`. The employer side still shows no applicants.
- **CV writing saves to the database:** the CV editor loads the chosen CV and saves it through `PUT /api/cvs/:id`. It edits the CV name, target role, personal details, summary, work experience, education, skills and template, and autosaves about a second after the last change. The preview is drawn from what is saved. Migration `006_cv_content.sql` adds the `content` column, and `server/src/cvs.ts` checks every field's length and type on the server (for example at most 40 skills, 20 roles and 10 qualifications). The writing-assistant panel was removed: its suggestions were fixed sample text, not written from the CV. Export is still not available.
- **My CVs reads from the backend:** new `cvs` table (migration `005_cvs.sql`) and `GET /api/cvs` (`server/src/cvs.ts`), which returns only the signed-in professional's CVs. The CVs page loads that list and shows an empty state until a CV is saved. Its sample CVs, the fake upload that claimed a successful extraction, the preview with a made-up résumé, and the rename, duplicate and delete buttons (which changed only the page, not the database) were removed. 9 API tests in `server/test/cvs.test.ts` (list, create, read, update, validation and ownership).
- **My profile reads from the backend:** the profile page loads the signed-in professional's answers from `GET /api/onboarding` and the completion figures from `GET /api/dashboard`. It shows the real name, initials, profession, location, experience level, industry, education, career preferences and completion percentage. The "Edit profile" button now opens the onboarding screens, which save through the API. The sample summary, experience, skills, projects, certifications, languages and portfolio links were removed, and those sections say "Not added yet" until tables exist for them. The employer-visibility toggle is still not saved.
- **Dashboard shows real data:** the overview no longer shows sample figures. A new `GET /api/dashboard` (`server/src/dashboard.ts`) returns the professional's profile completeness (filled answers out of 11, required answers still missing, and whether onboarding is complete) and the open and new-this-week listing counts from the `jobs` and `external_jobs` tables. The overview uses these for its stat cards, its next steps and its profile panel, and shows the real greeting, date and saved-job count. Match scores stay hidden until the matching step exists. There are no CV or application tables yet, so those panels show empty states, and the application count is a fixed 0 until those tables exist. 5 new API tests in `server/test/dashboard.test.ts`.
- **Home page blue as the primary colour:** the app's blue accent (`--blue` in `src/index.css`) is now the home page's primary blue, `#3730a3`, which was previously a brighter `#2563eb`. Links, highlights and accents across the app use it, and so do the shadows and focus outlines that were hard-coded in the same blue. Primary buttons already used `#3730a3`. The home page's dark navy (`#172033`) remains the secondary colour for dark sections and dark buttons.
- **Stay signed in across refreshes:** the session cookie already lasts 30 days on the server. On page load the app now checks it with `GET /api/auth/me`, shows a short "Loading Arcway…" screen meanwhile, and returns the person to the screen they were on (job, professional profile and so on). The current screen is kept in the browser under `arcway-view`. A person from the other role lands on their own dashboard, and a signed-out visitor sees the landing page. Signing out clears the session on the server as before.
- **Figma Make removed:** deleted the `.figma/` folder, the Figma-specific Vite plugins, the `figma:` placeholders in `index.html`, and the Figma CDN fonts. Vite config and project metadata are now plain.
- **Credits added:** designer and developer credits in the site footer.
- **README added:** this file.
- **Roadmap added:** gap list comparing the app with the Product Requirements Document (Phase 1), with next steps.
- **Step 1, shared architecture and authentication:**
  - Added the API in `server/` (Express, TypeScript, PostgreSQL) with migrations and a test suite (20 tests).
  - Sign-up, sign-in, sign-out, email verification, password reset, rate limiting and role gates.
  - The sign-in, sign-up, verification, forgot-password and reset screens now call the API. Sign-out is in both sidebars.
  - Vite now forwards `/api` to the API server. Added the `Button` `disabled` prop.
  - Added the scripts `api`, `db:migrate`, `test:api` and `typecheck:api`. The API tests empty the authentication tables, so point them at a disposable database.
- **Step 2, role selection and onboarding:**
  - Migration `002_onboarding.sql` adds `professional_onboarding` (step, saved answers, completion time) and `organisations`.
  - New endpoints: `GET` and `PUT /api/onboarding`, `POST /api/onboarding/complete`, `GET /api/employer/organisation`. Employer sign-up now requires organisation details, and sign-in reports onboarding status.
  - The onboarding screens load and save answers through the API, and the review shows the saved answers. Professionals go to onboarding after sign-in until it is finished.
  - The employer sign-up form sends the organisation details. Added `apiRequest` method support for PUT.
  - `test:api` now runs `server/test/onboarding.test.ts` as well (34 tests in total).
- **Home page redesign:** the public home page now follows the new design (hero with product preview, value band, "one professional home" section, how it works, FAQ with native `details` elements, closing call to action, footer). The design tokens moved into an `@theme` block in `src/index.css`. The footer no longer uses global `footer` styles, and the global `button` rules sit in `@layer base` so utility classes apply to buttons. The footer keeps the designer and developer credits.
- **Jobs from other job sites:** new `external_jobs` table (migration `004_external_jobs.sql`) filled by `server/src/external-jobs.ts`, which reads six public job feeds (Remotive, Arbeitnow, RemoteOK, We Work Remotely, Jobicy and Himalayas; no keys needed), plus Adzuna for South Africa, Kenya and Nigeria once `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` are set. Feeds that are not set up are skipped and do not count as failures. Each listing keeps its title, company, location, a plain-text description of up to 2000 characters, and a link to the original advert. Only listings in Arcway's four categories are kept, and only https links are accepted. A feed that cannot be read, or returns nothing, leaves its existing listings in place. Listings that a feed no longer returns are closed. `GET /api/jobs` lists these next to employer jobs. On the job cards, the detail page and the saved-jobs list, the apply button opens the original advert in a new tab, and Arcway does not record that application. Run `pnpm jobs:sync` to refresh (for example on a schedule). 17 new API tests in `server/test/external-jobs.test.ts` and `server/test/external-feeds.test.ts` (60 tests in total).
- **Job listings from the database:** new `jobs` table (migration `003_jobs.sql`), routes for browsing, employer posting and status changes, and 9 API tests in `server/test/jobs.test.ts` (43 tests in total). The discovery, saved-job, detail, dashboard and employer listing screens read from the API. Sample jobs and sample applicants are removed. Saved jobs are kept in the browser under a new key, `arcway-saved-jobs-v2`.
- **Real account in the app:** after sign-in the app loads `GET /api/auth/me` (and `GET /api/onboarding` for professionals). The sidebars, avatar initials, dashboard greeting and employer workspace show the real name, profession and organisation. Jobs, CVs, applications, talent and messages still use sample data until their tables are added.
- **Footer simplified:** one row with the logo and three links (Explore jobs, For employers, Privacy), then a small line with the copyright and credits.
- **Supabase connection support:** the database pool reads `DATABASE_SSL=true` and verifies the server certificate, so hosted PostgreSQL such as Supabase can be used through `DATABASE_URL`.
