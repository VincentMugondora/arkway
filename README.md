# Arcway

Arcway helps professionals build polished profiles and CVs, discover tailored job opportunities, customise applications, and track their career progress in one place. It also includes an employer side for posting jobs, reviewing applications, shortlisting talent, and managing the organisation profile.

The current build is a product prototype. Data is mocked in the front end and nothing is sent to a server.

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

Requirements: Node.js 22 and pnpm 10 (versions are pinned in `.mise.toml`).

```powershell
pnpm install
pnpm dev
```

The dev server runs on port 8443 by default. To use another port, set the `PORT` environment variable before starting it.

## Scripts

| Command        | What it does                              |
| -------------- | ----------------------------------------- |
| `pnpm dev`     | Starts the Vite dev server with hot reload |
| `pnpm build`   | Production build to `dist/`               |
| `pnpm preview` | Serves the production build locally        |
| `pnpm format`  | Formats the code with oxfmt               |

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
  vite-env.d.ts          Vite type declarations
vite.config.ts           Vite config (React, Tailwind, "@" alias for src)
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

## Roadmap

Current status against the Product Requirements Document (Phase 1: Core Marketplace MVP). The app is a clickable front-end prototype. Most screens exist, but data is mocked and nothing is saved on the server.

**Status key:** Built = screen and interaction exist. Partial = screen exists with real gaps. Missing = not in the code.

### Professional workspace

- [Partial] Registration and login: screens exist; no credentials are checked, and forgot-password and verify-email are UI only.
- [Built] Role selection and separate onboarding (5-step professional flow).
- [Partial] Profile creation and editing: static data, not saved.
- [Partial] CV upload: accepts PDF, DOC and DOCX, but the file is not read or parsed.
- [Partial] CV creation and editing: sections, rename, duplicate and delete; edits are not saved between visits.
- [Partial] CV preview and export: preview exists; export is disabled ("Export service not connected").
- [Partial] Profile privacy settings: the visibility toggle saves nothing.
- [Built] Job discovery, search, filters and job detail (mock jobs).
- [Built] Saved jobs (stored in browser storage only).
- [Partial] Job recommendations and match labels: fixed values, not calculated from the profile.
- [Partial] Direct applications: multi-step apply flow; nothing is stored or sent.
- [Partial] External application redirects: the "did you complete it?" step is present.
- [Partial] Application tracking: status filters over static data.
- [Built] Professional dashboard (mock data).

### Employer workspace

- [Partial] Employer registration and organisation profile: nothing is saved.
- [Partial] Employer verification: "Verification not completed" state only; no review process.
- [Built] Employer dashboard (mock data).
- [Partial] Discover Talent directory: cards, filters and sorting over mock profiles.
- [Built] Professional profile view for employers (mock data).
- [Partial] Save and shortlist talent: local state only.
- [Partial] Job creation and publishing: 4-step flow; new jobs last for the current session.
- [Partial] Job listing management: pause and republish, session only.
- [Partial] Application review and status updates: session only.
- [Partial] Messaging (beyond Phase 1): conversations in memory only; nothing is sent.
- [Partial] Notifications: panel and preferences exist; not connected to events.

### Platform

- [Missing] Shared authentication and role-based permissions: anyone can open either workspace.
- [Missing] Backend, database and API (PRD suggests Node.js and PostgreSQL).
- [Missing] Persistence for profiles, CVs, applications and jobs.
- [Missing] CV parsing from PDF and DOCX, and PDF / DOCX export.
- [Missing] Matching calculated from the profile.
- [Missing] Secure document storage.
- [Missing] Administration, moderation, reporting and blocking.
- [Missing] Privacy enforcement: private contact details must never appear in search results.
- [Missing] Employer verification review workflow.
- [Missing] AI suggestions that the user must approve (the editor's suggestion card is static).
- [Partial] Responsive layouts: CSS exists; not tested on devices yet.
- [Missing] Data protection review against Zimbabwean law before launch.

### Next steps (PRD build order)

1. Shared architecture and authentication.
2. Role selection and onboarding.
3. Professional profile system.
4. CV management.
5. Job listings and discovery.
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

## Changelog

- **Figma Make removed:** deleted the `.figma/` folder, the Figma-specific Vite plugins, the `figma:` placeholders in `index.html`, and the Figma CDN fonts. Vite config and project metadata are now plain.
- **Credits added:** designer and developer credits in the site footer.
- **README added:** this file.
- **Roadmap added:** gap list comparing the app with the Product Requirements Document (Phase 1), with next steps.
