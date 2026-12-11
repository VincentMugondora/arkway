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

## Changelog

- **Figma Make removed:** deleted the `.figma/` folder, the Figma-specific Vite plugins, the `figma:` placeholders in `index.html`, and the Figma CDN fonts. Vite config and project metadata are now plain.
- **Credits added:** designer and developer credits in the site footer.
- **README added:** this file.
