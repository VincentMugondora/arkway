# arcway

React + Vite + Tailwind CSS project. Designed by Munyaradzi Mamu and developed by Vincent Mugondora (vincentmugondora.com), Zimnovate (zimnovate.co.zw).

## Development Server

A Vite development server is **already running** on `$PORT` (default 8443). You don't need to start it manually.

- Preview URL: The user can access the running app through the preview panel
- Hot reload: Changes to source files are reflected immediately
- The API (`pnpm api`, port 4000) is separate and needs `DATABASE_URL` set. Vite forwards `/api` to it. If the API is not running, auth screens show a connection error.

## Project Structure

This is the canonical project structure. Start with task-relevant files below. Only follow imports or inspect other files when required, when a documented path is missing, or when the repository contradicts this guide.

- `src/main.tsx` - React entrypoint; imports `src/index.css` and mounts `src/App.tsx` into the `#root` element
- `src/App.tsx` - Primary application component and the usual starting point for UI work
- `src/index.css` - Global CSS entrypoint and Tailwind CSS v4 import
- `index.html` - Vite HTML shell containing the `#root` element and loading `src/main.tsx`
- `package.json` - Project dependencies and the Vite build, development, preview, and formatting scripts
- `scripts/dev.mjs` - Starts the Vite website and the API together for `npm run dev`; stopping one stops the other
- `vite.config.ts` - Vite configuration with React and Tailwind CSS v4 plugins plus the `@` alias for `src`
- `public/robots.txt` - Disallows search engine crawling
- `src/lib/api.ts` - Browser helper for calling the API (`apiRequest`)
- `server/src/` - Express API: `app.ts` (routes and role gates), `auth-routes.ts` (sign-up, sign-in, verification, reset), `session.ts` (cookies and middleware), `onboarding.ts` (professional onboarding answers and completion), `organisation.ts` (employer organisation details), `jobs.ts` (job listings: validation, public browsing, employer posting and status changes), `external-jobs.ts` (feed adapters and sync for jobs from other job sites), `dashboard.ts` (professional dashboard figures), `cvs.ts` (a professional's CVs), `applications.ts` (a professional's applications to jobs), `sync-external-jobs.ts` (the `pnpm jobs:sync` command), `db.ts` (pool, transactions, migrations)
- `server/migrations/` - Numbered SQL migrations; add a new file for each schema change, never edit one that has run
- `server/test/auth.test.ts`, `server/test/onboarding.test.ts`, `server/test/jobs.test.ts` and `server/test/external-jobs.test.ts` and `server/test/external-feeds.test.ts` and `server/test/dashboard.test.ts` and `server/test/cvs.test.ts` and `server/test/applications.test.ts` - API tests (run with `pnpm test:api` against a disposable database)
- `.mise.toml` - Toolchain versions for Node.js and pnpm

## Dependencies

- Runtime: React 19 and React DOM 19
- Styling: Tailwind CSS v4 with the `@tailwindcss/vite` plugin
- Build tooling: Vite 8, TypeScript 5.7, and `@vitejs/plugin-react`
- Formatting: oxfmt

## Styling

This project uses **Tailwind CSS v4** through the `@tailwindcss/vite` plugin configured in `vite.config.ts`. `src/index.css` imports Tailwind with `@import 'tailwindcss';`. Use Tailwind utility classes directly in JSX and put global CSS or Tailwind v4 theme customization in `src/index.css`. This scaffold does not need a Tailwind config file or PostCSS config.

`src/main.tsx` imports `src/index.css`, so global font wiring belongs in `src/index.css`. Keep CSS `@import` statements first, then add any `@font-face` rules and font-family defaults there.

Tailwind emits utility classes in `@layer utilities`, and CSS outside any cascade layer overrides every layer regardless of specificity. Put global element styles, such as resets and defaults for `body`, headings, `button`, or `input`, inside `@layer base { ... }` so utility classes on those elements still apply. Tailwind's Preflight already applies `box-sizing: border-box`, removes default margins, and sets `font: inherit` on form controls, so do not repeat those rules.

## README

`README.md` is the project's living documentation. Every time code is added, removed, or changed (new pages or components, dependency or script changes, config changes, styling or structure changes), update `README.md` in the same change: the relevant section, the project structure, and a new entry in the Changelog section.

## Code quality

- Use double quotes for strings containing apostrophes (`"We're here to help"`), or escape them in single-quoted strings. An unescaped apostrophe in a single-quoted string breaks the build.
- Ensure JSX tags are closed and braces are balanced.
- Export components as default exports.
