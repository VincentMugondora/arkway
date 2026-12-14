import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ApiError, apiRequest, errorMessage } from "./lib/api";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleUserRound,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  FilePenLine,
  FileText,
  Gauge,
  LayoutDashboard,
  Lightbulb,
  ListFilter,
  LockKeyhole,
  MapPin,
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  UserRound,
  WandSparkles,
  X,
  type LucideIcon,
} from "lucide-react";

type Page =
  | "landing"
  | "auth"
  | "onboarding"
  | "overview"
  | "jobs"
  | "saved"
  | "job"
  | "profile"
  | "cvs"
  | "editor"
  | "applications"
  | "pro-messages"
  | "settings"
  | "employer-overview"
  | "talent"
  | "talent-profile"
  | "employer-jobs"
  | "post-job"
  | "employer-applications"
  | "shortlist"
  | "messages"
  | "organisation"
  | "employer-settings";

type Job = {
  id: number;
  title: string;
  company: string;
  initials: string;
  location: string;
  type: string;
  mode: string;
  /** Match score, out of 100. Null when signed out or before profile data is added. */
  match: number | null;
  matchReasons: { label: string; detail: string }[];
  matchGaps: string[];
  description: string;
  posted: string;
  deadline: string;
  skills: string[];
  /** "Arcway employer" or the name of the job site the listing came from. */
  source: string;
  /** True for listings from other job sites. Applying happens on their page at applyUrl. */
  external?: boolean;
  applyUrl?: string;
  color: string;
  category: string;
  level: string;
  status: "Active" | "Unconfirmed" | "Expired";
  lastChecked: string;
};

type Professional = {
  id: number;
  name: string;
  initials: string;
  headline: string;
  profession: string;
  industry: string;
  summary: string;
  skills: string[];
  experience: number;
  location: string;
  education: string;
  availability: string;
  arrangement: string;
  completeness: number;
  portfolio: boolean;
  color: string;
};

type EmployerJob = {
  id: number;
  title: string;
  profession: string;
  published: string;
  deadline: string;
  applicants: number;
  status: "Draft" | "Active" | "Paused" | "Closed";
};

type TalentProfile = {
  id: string;
  name: string;
  headline: string;
  profession: string;
  industry: string;
  summary: string;
  skills: string[];
  experienceLevel: string;
  location: string;
  educationSummary: string;
  availability: string;
  arrangement: string;
  employmentTypes: string[];
  experience: { role: string; employer: string; start: string; end: string; description: string }[];
  education: { qualification: string; institution: string; year: string }[];
  projects: { title: string; summary: string }[];
  certifications: { name: string; issuer: string; year: string }[];
  portfolioLinks: string;
  languages: string;
  completeness: number;
  updatedAt: string;
};

type ShortlistEntry = {
  professionalId: string;
  listName: string;
  note: string;
  savedAt: string;
  updatedAt: string;
  profile: TalentProfile;
};

function avatarColorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return jobColors[hash % jobColors.length];
}

type EmployerApplicationStatus =
  | "Submitted"
  | "Under Review"
  | "Shortlisted"
  | "Interview"
  | "Successful"
  | "Unsuccessful";

type EmployerApplicant = {
  id: number;
  jobId: number;
  jobTitle: string;
  applicantId: string;
  applicantName: string;
  headline: string;
  location: string;
  experienceLevel: string;
  skills: string[];
  cvLabel: string;
  cvContent: CvContentData | null;
  cvFileName: string | null;
  status: EmployerApplicationStatus;
  employerNote: string;
  applied: string;
  updated: string;
};


const professionals: Professional[] = [
  {
    id: 1,
    name: "Farai Moyo",
    initials: "FM",
    headline: "Product Designer creating trusted financial experiences",
    profession: "Product Design",
    industry: "Financial technology",
    summary:
      "Product designer with five years of experience turning complex services into clear, inclusive digital products.",
    skills: ["Product design", "UX research", "Figma", "Design systems"],
    experience: 5,
    location: "Harare, Zimbabwe",
    education: "BSc Information Systems",
    availability: "Open to opportunities",
    arrangement: "Hybrid or remote",
    completeness: 92,
    portfolio: true,
    color: "#DFE1FF",
  },
  {
    id: 2,
    name: "Tariro Ndlovu",
    initials: "TN",
    headline: "Senior Software Engineer · React, Node.js and cloud platforms",
    profession: "Software Development",
    industry: "Technology",
    summary:
      "Full-stack engineer focused on reliable customer platforms and practical engineering leadership.",
    skills: ["React", "TypeScript", "Node.js", "AWS"],
    experience: 7,
    location: "Bulawayo, Zimbabwe",
    education: "BSc Computer Science",
    availability: "Available in 2 weeks",
    arrangement: "Remote",
    completeness: 88,
    portfolio: true,
    color: "#DDF7ED",
  },
  {
    id: 3,
    name: "Rudo Chikore",
    initials: "RC",
    headline: "Digital Marketing Strategist growing mission-led brands",
    profession: "Digital Marketing",
    industry: "Consumer services",
    summary:
      "Marketing strategist with experience across content, performance campaigns and customer acquisition.",
    skills: ["Content strategy", "SEO", "Analytics", "Paid media"],
    experience: 4,
    location: "Harare, Zimbabwe",
    education: "BA Marketing",
    availability: "Open to opportunities",
    arrangement: "Hybrid",
    completeness: 84,
    portfolio: true,
    color: "#FFF0D9",
  },
  {
    id: 4,
    name: "Kudzai Dube",
    initials: "KD",
    headline: "Finance Analyst supporting better commercial decisions",
    profession: "Finance and Accounting",
    industry: "Financial services",
    summary:
      "Analyst experienced in reporting, forecasting and translating financial data into actionable insight.",
    skills: ["Financial modelling", "Excel", "Power BI", "Forecasting"],
    experience: 3,
    location: "Mutare, Zimbabwe",
    education: "BCom Accounting",
    availability: "Actively looking",
    arrangement: "On-site or hybrid",
    completeness: 79,
    portfolio: false,
    color: "#E5EEFF",
  },
  {
    id: 5,
    name: "Nyasha Zhou",
    initials: "NZ",
    headline: "People Operations Specialist building healthier teams",
    profession: "Human Resources",
    industry: "Professional services",
    summary:
      "People operations practitioner experienced in recruitment, employee experience and HR systems.",
    skills: ["Recruitment", "HR operations", "Onboarding", "Policy"],
    experience: 6,
    location: "Harare, Zimbabwe",
    education: "BSc Human Resources",
    availability: "Open to conversations",
    arrangement: "Hybrid",
    completeness: 90,
    portfolio: false,
    color: "#F0E7FF",
  },
  {
    id: 6,
    name: "Anesu Maposa",
    initials: "AM",
    headline: "UI/UX Designer focused on accessible mobile products",
    profession: "UI/UX Design",
    industry: "Technology",
    summary:
      "Interface designer combining user research, prototyping and accessible visual systems.",
    skills: ["UI design", "Prototyping", "Accessibility", "User research"],
    experience: 3,
    location: "Gweru, Zimbabwe",
    education: "Diploma in Digital Design",
    availability: "Available now",
    arrangement: "Remote or hybrid",
    completeness: 86,
    portfolio: true,
    color: "#FFE8EC",
  },
];

/** A job as the API returns it (see server/src/jobs.ts). */
type ApiJob = {
  id: number;
  title: string;
  company: string;
  location: string;
  type: string;
  mode: string;
  category: string;
  level: string;
  skills: string[];
  description: string;
  deadline: string | null;
  posted: string;
  status: "Active" | "Paused" | "Closed";
  source: string;
  external: boolean;
  applyUrl: string | null;
  applicants?: number;
  match?: number | null;
  matchReasons?: { label: string; detail: string }[];
  matchGaps?: string[];
};

const jobColors = ["#EBE9FF", "#E2F7F0", "#E8F0FF", "#FFF4DE", "#DFE1FF", "#DDF7ED", "#FFF0D9", "#E5EEFF"];

/** Formats an ISO date such as "2026-06-16" or a timestamp as "16 Jun 2026". */
function displayDate(value: string | null): string {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Maps an active listing from the API to the shape the job screens use. */
function toJob(job: ApiJob): Job {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    initials: initialsOf(job.company),
    location: job.location,
    type: job.type,
    mode: job.mode,
    match: job.match ?? null,
    matchReasons: job.matchReasons ?? [],
    matchGaps: job.matchGaps ?? [],
    description: job.description,
    posted: displayDate(job.posted),
    deadline: displayDate(job.deadline),
    skills: job.skills,
    source: job.source,
    external: job.external,
    applyUrl: job.applyUrl ?? undefined,
    color: jobColors[job.id % jobColors.length],
    category: job.category,
    level: job.level,
    status: "Active",
    lastChecked: displayDate(job.posted),
  };
}

/** Maps a listing from the employer's own list, including real applicant counts from the API. */
function toEmployerJob(job: ApiJob): EmployerJob {
  return {
    id: job.id,
    title: job.title,
    profession: job.category,
    published: displayDate(job.posted),
    deadline: displayDate(job.deadline),
    applicants: job.applicants ?? 0,
    status: job.status,
  };
}

const nav: { page: Page; label: string; icon: LucideIcon }[] = [
  { page: "overview", label: "Overview", icon: LayoutDashboard },
  { page: "jobs", label: "Discover jobs", icon: Search },
  { page: "profile", label: "My profile", icon: UserRound },
  { page: "cvs", label: "My CVs", icon: FileText },
  { page: "saved", label: "Saved jobs", icon: BookOpen },
  { page: "applications", label: "Applications", icon: BriefcaseBusiness },
  { page: "pro-messages", label: "Messages", icon: MessageSquareText },
];

const employerNav: { page: Page; label: string; icon: LucideIcon }[] = [
  { page: "employer-overview", label: "Overview", icon: LayoutDashboard },
  { page: "talent", label: "Discover talent", icon: Search },
  { page: "employer-jobs", label: "My job listings", icon: BriefcaseBusiness },
  { page: "employer-applications", label: "Applications", icon: FileText },
  { page: "shortlist", label: "Shortlisted talent", icon: BookOpen },
  { page: "messages", label: "Messages", icon: MessageSquareText },
  { page: "organisation", label: "Organisation profile", icon: CircleUserRound },
];

const Button = ({
  children,
  variant = "primary",
  onClick,
  className = "",
  type = "button",
  disabled = false,
  title,
}: {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "quiet" | "dark";
  onClick?: () => void;
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  title?: string;
}) => (
  <button
    type={type}
    className={`button button-${variant} ${className}`}
    onClick={onClick}
    disabled={disabled}
    title={title}
  >
    {children}
  </button>
);

/** The signed-in account as returned by GET /api/auth/me. */
type AccountUser = {
  fullName: string;
  email: string;
  role: "professional" | "employer";
  onboardingCompleted: boolean;
  organisation: { name: string; verificationStatus: string } | null;
};

/** Two-letter initials for avatars, e.g. "Farai Moyo" becomes "FM". */
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function ArcwayLogoSvg({
  size = 28,
  color = "#3730A3",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        fill={color}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M14.5 48.5L24.8 14.2C26.3 9.2 29 7 32 7C35 7 37.7 9.2 39.2 14.2L47.8 36.2C38.6 42.4 27.6 46.6 14.5 48.5ZM32 21.5L26.8 36.5H37.2L32 21.5Z"
      />
      <path
        fill={color}
        d="M10.5 57L13.2 50.8C27.2 49.4 39.2 45.2 49.4 39.8L54 57H42.6L39.8 49H24.2L21.4 57H10.5Z"
      />
    </svg>
  );
}

function Brand({ light = false, onClick }: { light?: boolean; onClick?: () => void }) {
  return (
    <button
      className={`brand ${light ? "brand-light" : ""}`}
      aria-label="Go to home"
      onClick={onClick}
    >
      <ArcwayLogoSvg size={28} color={light ? "#FFFFFF" : "#3730A3"} />
      <span>Arcway</span>
    </button>
  );
}

function MaterialIcon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <span className={`material-symbols-outlined ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}

function ArcwayMark({ small = false, light = false }: { small?: boolean; light?: boolean }) {
  return (
    <span className="inline-flex items-center justify-center" aria-hidden="true">
      <ArcwayLogoSvg size={small ? 24 : 30} color={light ? "#FFFFFF" : "#3730A3"} />
    </span>
  );
}

const navLinkClass =
  "font-body text-body-sm font-medium text-light-on-surface-muted transition-colors duration-state-change ease-state-change hover:text-light-on-surface";
const headerButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded bg-light-secondary px-4 py-2 text-body-sm font-semibold text-light-on-secondary transition-colors duration-state-change ease-state-change hover:opacity-90";
const heroPrimaryClass =
  "inline-flex items-center justify-center gap-2 rounded bg-light-secondary px-5 py-3 text-label-md text-light-on-secondary transition-colors duration-state-change ease-state-change hover:opacity-90";
const heroSecondaryClass =
  "inline-flex items-center justify-center gap-2 rounded border border-light-outline bg-light-surface px-5 py-3 text-label-md text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low";

const promiseBand = [
  ["01", "Know where you stand", "See what strengthens your profile and what to improve next."],
  ["02", "Understand every match", "Clear reasons explain why each opportunity is relevant."],
  ["03", "Stay in control", "You review every suggestion before it changes your CV."],
];

const journeySteps = [
  ["01", "Create your profile", "Tell us about your experience, skills and goals, or start with an existing CV."],
  ["02", "Prepare your story", "Create a strong CV and adapt it for specific roles without changing your source profile."],
  ["03", "Find the right fit", "Explore personalised opportunities and understand what makes each one relevant."],
  ["04", "Move with confidence", "Apply through verified routes and keep every application organised."],
];

const faqItems = [
  [
    "Does Arcway change my CV automatically?",
    "No. Suggestions are always presented for your review, and nothing is added without your approval.",
  ],
  [
    "Are my profile and CVs private?",
    "Yes. Your profile and CVs are private by default, and you stay in control of what you share.",
  ],
  [
    "Can I explore roles outside my profession?",
    "Yes. Explore opportunities across industries and see how your existing skills transfer.",
  ],
];

function Landing({ go, goSignIn }: { go: (page: Page) => void; goSignIn: () => void }) {
  return (
    <div className="landing-root flex min-h-screen w-full flex-col overflow-x-hidden bg-light-surface font-body text-light-on-surface antialiased selection:bg-light-primary-container selection:text-light-primary">
      <div className="relative overflow-hidden bg-light-surface">
        {/* Subtle top-right ambient circle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-[620px] w-[620px] rounded-full bg-hero-blob opacity-90 blur-2xl"
        />

        <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-6 md:px-10">
          <a href="#" className="inline-flex items-center gap-2.5 text-light-on-surface">
            <ArcwayMark />
            <span className="font-title text-title-md text-light-on-surface">Arcway</span>
          </a>

          <nav aria-label="Primary navigation" className="hidden items-center gap-8 md:flex">
            <button type="button" className={navLinkClass} onClick={() => go("jobs")}>
              Explore jobs
            </button>
            <a href="#how-it-works" className={navLinkClass}>
              How it works
            </a>
            <a href="#cv-builder" className={navLinkClass}>
              CV builder
            </a>
            <button type="button" className={navLinkClass} onClick={() => go("auth")}>
              For employers
            </button>
          </nav>

          <div className="flex items-center gap-5">
            <button
              type="button"
              className="font-body text-body-sm font-medium text-light-on-surface transition-colors duration-state-change ease-state-change hover:text-light-primary"
              onClick={goSignIn}
            >
              Sign in
            </button>
            <button type="button" className={headerButtonClass} onClick={() => go("auth")}>
              <span>Get started</span>
              <MaterialIcon name="arrow_forward" className="text-body-md" />
            </button>
          </div>
        </header>

        <main>
          <section className="relative z-10 mx-auto max-w-4xl px-6 pt-12 pb-16 text-center">
            <div className="mb-5 inline-flex items-center justify-center gap-1.5">
              <MaterialIcon name="auto_awesome" className="text-body-md text-light-primary" />
              <span className="font-label text-label-sm uppercase text-light-primary">
                Your career, clearly connected
              </span>
            </div>

            <h1 className="mx-auto font-headline text-display-xl-mobile text-light-on-surface text-balance md:text-display-xl">
              <span className="block">Your skills deserve the</span>
              <span className="block text-light-primary">right opportunities.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl font-body text-body-lg text-light-on-surface-muted text-pretty">
              Build your professional profile, create standout CVs and discover career opportunities
              that match your abilities. Everything you need to move forward.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button type="button" className={heroPrimaryClass} onClick={() => go("auth")}>
                <span>Create your profile</span>
                <MaterialIcon name="arrow_forward" className="text-body-md" />
              </button>
              <button type="button" className={heroSecondaryClass} onClick={() => go("jobs")}>
                <span>Explore opportunities</span>
              </button>
            </div>

            <div className="mt-5 flex items-center justify-center gap-2 text-body-sm text-light-on-surface-muted">
              <MaterialIcon name="verified_user" className="text-body-md text-light-on-surface-mint-badge" />
              <span>Private by default</span>
              <span aria-hidden="true">·</span>
              <span>You approve every AI suggestion</span>
            </div>

            {/* Product preview card */}
            <div
              aria-label="Product dashboard preview"
              className="relative mx-auto mt-12 max-w-4xl overflow-hidden rounded-xl border border-light-outline-subtle bg-light-surface-container-low p-6 text-left shadow-xl md:p-8"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 -right-16 h-56 w-56 rounded-full bg-hero-blob opacity-70 blur-2xl"
              />

              <div className="relative z-10 mb-6 flex items-center justify-between">
                <div>
                  <p className="font-body text-body-sm text-light-on-surface-muted">Good morning,</p>
                  <p className="font-title text-title-lg font-semibold text-light-on-surface">Farai.</p>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-light-primary-container text-light-on-primary-container">
                  <span className="font-body text-body-sm font-semibold">FM</span>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-1 items-stretch gap-4 md:grid-cols-12">
                <div className="flex flex-col items-center justify-between rounded-lg border border-light-outline-subtle bg-light-surface p-6 text-center md:col-span-5">
                  <span className="font-label text-label-sm uppercase text-light-on-surface-muted">
                    PROFILE STRENGTH
                  </span>
                  <div className="my-5 flex h-24 w-24 flex-col items-center justify-center rounded-full border-[6px] border-light-primary-container">
                    <span className="font-title text-title-lg leading-none font-bold text-light-primary tabular-nums">
                      82
                    </span>
                    <span className="mt-0.5 font-body text-body-sm text-light-primary">%</span>
                  </div>
                  <div>
                    <p className="font-title text-title-md text-light-on-surface">Looking strong</p>
                    <p className="mt-1 font-body text-body-sm text-light-on-surface-muted">
                      Add two recent projects to stand out.
                    </p>
                  </div>
                  <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-light-outline-subtle">
                    <div className="h-full w-4/5 rounded-full bg-light-tertiary" />
                  </div>
                </div>

                <div className="flex flex-col gap-4 md:col-span-7">
                  <div className="rounded-lg border border-light-outline-subtle bg-light-surface p-5">
                    <div className="mb-4 flex items-center justify-between">
                      <span className="font-body text-body-md font-semibold text-light-on-surface">
                        Top matches
                      </span>
                      <button
                        type="button"
                        className="font-body text-body-sm font-medium text-light-primary"
                        onClick={() => go("jobs")}
                      >
                        View all
                      </button>
                    </div>

                    <div className="divide-y divide-light-outline-subtle">
                      <div className="flex items-center justify-between gap-3 pb-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-light-surface-container text-light-on-surface">
                            <span className="font-body text-body-sm font-semibold">MK</span>
                          </div>
                          <div>
                            <p className="font-body text-body-md leading-snug font-semibold text-light-on-surface">
                              Senior Product Designer
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-muted">Mukuru · Hybrid</p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-light-surface-mint-badge px-2.5 py-1 font-body text-body-sm font-semibold tabular-nums text-light-on-surface-mint-badge">
                          94%
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-light-surface-mint-badge text-light-on-surface">
                            <span className="font-body text-body-sm font-semibold">CT</span>
                          </div>
                          <div>
                            <p className="font-body text-body-md leading-snug font-semibold text-light-on-surface">
                              UX / UI Designer
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-muted">
                              Cassava Technologies · On-site
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-light-surface-mint-badge px-2.5 py-1 font-body text-body-sm font-semibold tabular-nums text-light-on-surface-mint-badge">
                          89%
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-light-outline-subtle bg-light-surface p-5">
                    <MaterialIcon name="description" className="mt-0.5 text-title-lg text-light-primary" />
                    <div>
                      <span className="block font-label text-label-sm uppercase text-light-on-surface-muted">
                        RECENT CV
                      </span>
                      <p className="mt-0.5 font-body text-body-md font-semibold text-light-on-surface">
                        Product Designer
                      </p>
                      <p className="mt-1 font-body text-body-sm text-light-on-surface-muted">Updated today</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Dark value-prop band */}
      <section className="bg-dark-surface py-12 text-dark-on-surface">
        <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y divide-dark-outline px-6 md:grid-cols-3 md:divide-x md:divide-y-0 md:px-10">
          {promiseBand.map(([number, title, text], index) => (
            <div
              key={number}
              className={`flex items-start gap-3 py-4 md:py-2 ${
                index === 0 ? "md:pr-8" : index === 1 ? "md:px-8" : "md:pl-8"
              }`}
            >
              <span className="mt-1 font-body text-body-sm font-semibold tabular-nums text-dark-primary">
                {number}
              </span>
              <div>
                <h2 className="font-headline text-headline-md text-dark-on-surface">{title}</h2>
                <p className="mt-1.5 font-body text-body-md text-dark-on-surface-muted">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* One professional home */}
      <section id="cv-builder" className="bg-light-surface py-20 md:py-24">
        <div className="mx-auto max-w-5xl px-6 md:px-10">
          <span className="block font-label text-label-sm uppercase text-light-primary">ONE PROFESSIONAL HOME</span>
          <h2 className="mt-2 font-headline text-display-lg-mobile text-light-on-surface text-balance md:text-display-lg">
            <span className="block">Everything works better</span>
            <span className="block">
              when it works <span className="text-light-primary">together.</span>
            </span>
          </h2>
          <p className="mt-3 max-w-xl font-body text-body-lg text-light-on-surface-muted text-pretty">
            Your profile becomes the trusted source behind every CV, recommendation and application.
          </p>

          <div className="mt-12 grid grid-cols-1 items-stretch gap-6 md:grid-cols-12">
            <article className="flex flex-col justify-between rounded-xl border border-light-outline-subtle bg-light-surface-container-low p-8 md:col-span-7">
              <div>
                <div className="mb-6 flex h-10 w-10 items-center justify-center rounded bg-light-primary-container text-light-on-primary-container">
                  <MaterialIcon name="person" className="text-title-lg" />
                </div>
                <h3 className="font-headline text-headline-md text-light-on-surface">
                  Build your professional identity
                </h3>
                <p className="mt-2 max-w-sm font-body text-body-md text-light-on-surface-muted">
                  Capture your experience, strengths and ambitions once. Keep it current as your career grows.
                </p>
              </div>

              <div className="mt-10 flex items-center justify-between gap-4 rounded-lg border border-light-outline-subtle bg-light-surface p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-primary-container text-light-on-primary-container">
                    <span className="font-body text-body-sm font-semibold">FM</span>
                  </div>
                  <div>
                    <p className="font-body text-body-md font-semibold text-light-on-surface">Farai Moyo</p>
                    <p className="font-body text-body-sm text-light-on-surface-muted">Product Designer · Harare</p>
                  </div>
                </div>
                <div className="inline-flex shrink-0 items-center gap-1 text-light-on-surface-mint-badge">
                  <MaterialIcon name="check" className="text-body-md" />
                  <span className="font-body text-body-sm font-semibold tabular-nums">82%</span>
                </div>
              </div>
            </article>

            <article className="flex flex-col justify-between overflow-hidden rounded-xl border border-light-outline-subtle bg-light-surface-container p-8 pb-0 md:col-span-5">
              <div>
                <div className="mb-6 flex h-10 w-10 items-center justify-center rounded bg-light-primary-container text-light-on-primary-container">
                  <MaterialIcon name="auto_fix_high" className="text-title-lg" />
                </div>
                <h3 className="font-headline text-headline-md text-light-on-surface">Create CVs with clarity</h3>
                <p className="mt-2 font-body text-body-md text-light-on-surface-muted">
                  Turn verified profile information into polished CVs, with writing guidance you control.
                </p>
              </div>

              <div className="relative mt-10 flex h-44 items-end justify-center">
                <div
                  aria-hidden="true"
                  className="absolute bottom-0 left-1/2 h-36 w-36 -translate-x-24 -rotate-6 rounded-t border border-light-outline bg-light-surface opacity-80"
                />
                <div
                  aria-hidden="true"
                  className="absolute bottom-0 left-1/2 h-36 w-36 -translate-x-8 rotate-6 rounded-t border border-light-outline bg-light-surface opacity-80"
                />
                <div className="relative z-10 h-40 w-44 rounded-t border border-light-outline bg-light-surface p-4 shadow-sm">
                  <div className="mb-3 h-1 w-6 rounded-full bg-light-primary" />
                  <p className="font-label text-label-sm text-light-on-surface">FARAI MOYO</p>
                  <p className="mt-0.5 font-body text-body-sm text-light-primary">PRODUCT DESIGNER</p>
                  <div className="mt-4 flex flex-col gap-2">
                    <div className="h-1.5 w-full rounded-full bg-light-outline-subtle" />
                    <div className="h-1.5 w-5/6 rounded-full bg-light-outline-subtle" />
                    <div className="h-1.5 w-4/5 rounded-full bg-light-outline-subtle" />
                  </div>
                </div>
              </div>
            </article>

            <article className="flex flex-col justify-between gap-8 rounded-xl border border-light-outline-subtle bg-light-surface-mint p-8 md:col-span-12 md:flex-row md:items-center">
              <div className="max-w-md">
                <div className="mb-6 flex h-10 w-10 items-center justify-center rounded bg-light-primary-container text-light-on-primary-container">
                  <MaterialIcon name="ads_click" className="text-title-lg" />
                </div>
                <h3 className="font-headline text-headline-md text-light-on-surface">Discover work that fits</h3>
                <p className="mt-2 font-body text-body-md text-light-on-surface-muted">
                  See why an opportunity matches your skills, experience and preferences.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6 md:pr-6">
                <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full border-8 border-mint-ring bg-light-surface-mint">
                  <span className="font-body text-headline-lg leading-none font-bold tabular-nums text-light-on-surface-mint-badge">
                    94
                  </span>
                  <span className="mt-1 font-label text-label-sm uppercase text-light-on-surface-mint-badge">
                    % MATCH
                  </span>
                </div>

                <div className="flex min-w-[160px] flex-col gap-2">
                  {["Figma", "UX research", "4+ years"].map((skill) => (
                    <div
                      key={skill}
                      className="flex items-center gap-2 rounded border border-light-outline bg-light-surface px-3.5 py-2 text-light-on-surface-mint-badge"
                    >
                      <MaterialIcon name="check" className="text-body-md" />
                      <span className="font-body text-body-sm font-medium">{skill}</span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="bg-dark-surface py-20 text-dark-on-surface md:py-24">
        <div className="mx-auto max-w-5xl px-6 md:px-10">
          <span className="block font-label text-label-sm uppercase text-dark-primary">HOW IT WORKS</span>
          <h2 className="mt-2 font-headline text-display-lg-mobile text-dark-on-surface text-balance md:text-display-lg">
            <span className="block">From who you are to</span>
            <span className="block">where you're going.</span>
          </h2>
          <p className="mt-3 max-w-2xl font-body text-body-lg text-dark-on-surface-muted">
            A connected journey designed to make every next step feel more intentional.
          </p>

          <div className="mt-12 grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {journeySteps.map(([number, title, text]) => (
              <div key={number} className="flex flex-col rounded-lg border border-dark-outline bg-dark-surface p-6">
                <span className="mb-5 font-body text-body-sm font-semibold tabular-nums text-dark-primary">
                  {number}
                </span>
                <h3 className="font-title text-title-md text-dark-on-surface">{title}</h3>
                <p className="mt-2 font-body text-body-sm text-dark-on-surface-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-light-surface py-20 md:py-24">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-12 px-6 md:px-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="block font-label text-label-sm uppercase text-light-primary">QUESTIONS, ANSWERED</span>
            <h2 className="mt-2 font-headline text-display-lg-mobile text-light-on-surface text-balance md:text-display-lg">
              Built for your next move.
            </h2>
            <p className="mt-3 font-body text-body-lg text-light-on-surface-muted text-pretty">
              Arcway is currently a product prototype. Connected services will be introduced transparently.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="divide-y divide-light-outline border-t border-b border-light-outline">
              {faqItems.map(([question, answer], index) => (
                <details key={question} className="group py-5" open={index === 0}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                    <span className="font-title text-title-md text-light-on-surface">{question}</span>
                    <MaterialIcon name="add" className="text-body-lg text-light-on-surface-muted group-open:hidden" />
                    <MaterialIcon
                      name="close"
                      className="hidden text-body-lg text-light-on-surface-muted group-open:inline-block"
                    />
                  </summary>
                  <div className="pt-3 pr-8">
                    <p className="font-body text-body-md text-light-on-surface-muted">{answer}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="bg-dark-surface py-20 text-center text-dark-on-surface md:py-24">
        <div className="mx-auto max-w-2xl px-6">
          <span className="block font-label text-label-sm uppercase text-dark-primary">YOUR NEXT CHAPTER</span>
          <h2 className="mt-3 font-headline text-display-lg-mobile text-dark-on-surface text-balance md:text-display-lg">
            <span className="block">Put your professional</span>
            <span className="block">story to work.</span>
          </h2>
          <p className="mt-4 font-body text-body-md text-dark-primary">
            Start with your profile. Build with confidence. Discover what comes next.
          </p>
          <div className="mt-8">
            <button
              type="button"
              className="inline-flex items-center justify-center gap-2 rounded bg-light-surface px-6 py-3 text-label-md text-light-on-surface transition-opacity duration-state-change ease-state-change hover:opacity-90"
              onClick={() => go("auth")}
            >
              <span>Create your profile</span>
              <MaterialIcon name="arrow_forward" className="text-body-md" />
            </button>
          </div>
        </div>
      </section>

      <footer className="border-t border-light-outline-subtle bg-light-surface">
        <div className="mx-auto max-w-5xl px-6 py-10 md:px-10">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <a href="#" className="inline-flex items-center gap-2 text-light-on-surface">
              <ArcwayMark small />
              <span className="font-title text-title-md text-light-on-surface">Arcway</span>
            </a>

            <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-6">
              <button type="button" className={navLinkClass} onClick={() => go("jobs")}>
                Explore jobs
              </button>
              <button type="button" className={navLinkClass} onClick={() => go("auth")}>
                For employers
              </button>
              <a href="#privacy" className={navLinkClass}>
                Privacy
              </a>
            </nav>
          </div>

          <div className="mt-8 flex flex-col gap-2 border-t border-light-outline-subtle pt-6 font-body text-body-sm text-light-on-surface-muted sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Arcway</p>
            <p>
              Designed by Munyaradzi Mamu · Developed by Vincent Mugondora ·{" "}
              <a
                href="https://vincentmugondora.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-light-on-surface"
              >
                vincentmugondora.com
              </a>{" "}
              ·{" "}
              <a
                href="https://zimnovate.co.zw"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-light-on-surface"
              >
                zimnovate.co.zw
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

type AuthView = "role" | "register" | "login" | "forgot" | "verify" | "reset" | "link-verify";

/** Reads the one-time token from an email link (?verify=… or ?reset=…). */
function readAuthLinkToken(): { verify: string | null; reset: string | null } {
  const params = new URLSearchParams(window.location.search);
  return { verify: params.get("verify"), reset: params.get("reset") };
}

function initialAuthView(
  link: { verify: string | null; reset: string | null },
  start: "role" | "login",
): AuthView {
  if (link.reset) return "reset";
  if (link.verify) return "link-verify";
  return start;
}

/** Reads the organisation fields from the employer sign-up form. */
function organisationFromForm(data: FormData) {
  return {
    name: String(data.get("orgName") ?? ""),
    industry: String(data.get("orgIndustry") ?? ""),
    size: String(data.get("orgSize") ?? ""),
    location: String(data.get("orgLocation") ?? ""),
    website: String(data.get("orgWebsite") ?? ""),
    accountType: String(data.get("orgAccountType") ?? ""),
  };
}

/** True when the page was opened from an email link, so the auth screen should show. */
function hasAuthLink(): boolean {
  const link = readAuthLinkToken();
  return Boolean(link.verify || link.reset);
}

function Auth({
  go,
  setAccountRole,
  startView,
}: {
  go: (page: Page) => void;
  setAccountRole: (role: "professional" | "employer") => void;
  /** "login" opens the sign-in form; "role" opens the account-type choice for sign-up. */
  startView: "role" | "login";
}) {
  const [linkToken] = useState(readAuthLinkToken);
  const [view, setView] = useState<AuthView>(() => initialAuthView(linkToken, startView));
  const [role, setRole] = useState<"professional" | "employer">("professional");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [linkStatus, setLinkStatus] = useState<"checking" | "done" | "failed">("checking");
  const verifyStarted = useRef(false);

  // Email links carry a one-time token in the URL. Use it once, then remove it from the address bar.
  useEffect(() => {
    if (view === "link-verify" && !verifyStarted.current) {
      verifyStarted.current = true;
      apiRequest("/api/auth/verify-email", { token: linkToken.verify })
        .then(() => setLinkStatus("done"))
        .catch(() => setLinkStatus("failed"));
    }
    if (linkToken.verify || linkToken.reset) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    // Runs once on mount. The token was captured when the component first rendered.
  }, []);

  const chooseRole = (nextRole: "professional" | "employer") => {
    setRole(nextRole);
    setError(null);
    setView("register");
  };
  const enterWorkspace = () => {
    setAccountRole(role);
    go(role === "professional" ? "onboarding" : "employer-overview");
  };

  const submitAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "");
    const password = String(data.get("password") ?? "");
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (view === "register") {
        await apiRequest("/api/auth/register", {
          fullName: String(data.get("fullName") ?? ""),
          email,
          password,
          role,
          organisation: role === "employer" ? organisationFromForm(data) : undefined,
        });
        setRegisteredEmail(email);
        setView("verify");
      } else {
        const { user } = await apiRequest<{
          user: { role: "professional" | "employer"; onboardingCompleted: boolean };
        }>("/api/auth/login", { email, password, role });
        setAccountRole(user.role);
        if (user.role === "employer") go("employer-overview");
        else go(user.onboardingCompleted ? "overview" : "onboarding");
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>("/api/auth/forgot-password", {
        email: String(data.get("email") ?? ""),
      });
      setNotice(result.message);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>("/api/auth/reset-password", {
        token: linkToken.reset,
        password: String(data.get("password") ?? ""),
      });
      setView("login");
      setNotice(result.message);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const resendVerification = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>("/api/auth/resend-verification", {});
      setNotice(result.message);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-page">
      <header className="auth-topbar">
        <Brand onClick={() => go("landing")} />
        <button className="close-auth" onClick={() => go("landing")}>
          <X size={20} />
          <span>Back to home</span>
        </button>
      </header>

      <section className="auth-shell">
        <aside className="auth-brand-panel">
          <div className="auth-story-copy">
            <span className="auth-story-kicker">
              <Sparkles size={14} />
              ONE PLATFORM · TWO PATHS
            </span>
            <h1>
              Find opportunities.
              <br />
              Discover <em>talent.</em>
            </h1>
            <p>
              A professional platform connecting people with opportunities and employers with the
              talent they need.
            </p>
          </div>

          <div className="auth-journey" aria-hidden="true">
            <div className="auth-journey-step complete">
              <span>
                <Check size={15} />
              </span>
              <div>
                <strong>Build your profile</strong>
                <small>Professionals shape their identity</small>
              </div>
            </div>
            <div className="auth-journey-line" />
            <div className="auth-journey-step">
              <span>02</span>
              <div>
                <strong>Discover the right fit</strong>
                <small>Search opportunities or talent</small>
              </div>
            </div>
            <div className="auth-journey-line" />
            <div className="auth-journey-step">
              <span>03</span>
              <div>
                <strong>Move forward together</strong>
                <small>Apply, hire and stay connected</small>
              </div>
            </div>
          </div>

          <div className="auth-trust">
            <LockKeyhole size={15} />
            <span>Privacy and access remain clear for both account types.</span>
          </div>
        </aside>

        <section className="auth-form-panel">
          {view === "role" && (
            <div className="role-selection">
              <span className="auth-kicker">WELCOME TO ARCWAY</span>
              <h2>How will you use Arcway?</h2>
              <p>Choose a path to create the right workspace for you.</p>
              <button className="role-card" onClick={() => chooseRole("professional")}>
                <span>
                  <UserRound size={21} />
                </span>
                <div>
                  <b>I am a Professional</b>
                  <small>Build my profile, manage CVs, discover jobs and track applications.</small>
                </div>
                <ArrowRight size={17} />
              </button>
              <button className="role-card" onClick={() => chooseRole("employer")}>
                <span>
                  <BriefcaseBusiness size={21} />
                </span>
                <div>
                  <b>I am an Employer</b>
                  <small>Discover talent, publish opportunities and manage applicants.</small>
                </div>
                <ArrowRight size={17} />
              </button>
              <div className="auth-switch">
                Already have an account?
                <button onClick={() => setView("login")}>Sign in</button>
              </div>
            </div>
          )}

          {(view === "register" || view === "login") && (
            <>
              <div className="auth-mode-tabs" role="tablist" aria-label="Account access">
                <button
                  className={view === "register" ? "active" : ""}
                  onClick={() => setView("register")}
                >
                  Create account
                </button>
                <button
                  className={view === "login" ? "active" : ""}
                  onClick={() => setView("login")}
                >
                  Sign in
                </button>
              </div>
              <form className="auth-account-form" onSubmit={submitAccount}>
                {error && (
                  <p className="auth-error" role="alert">
                    {error}
                  </p>
                )}
                <span className="auth-kicker">
                  {view === "register"
                    ? role === "professional"
                      ? "PROFESSIONAL ACCOUNT"
                      : "EMPLOYER ACCOUNT"
                    : "WELCOME BACK"}
                </span>
                <h2>
                  {view === "register"
                    ? role === "professional"
                      ? "Build your professional home."
                      : "Create your employer workspace."
                    : "Sign in to Arcway."}
                </h2>
                <p>
                  {view === "register"
                    ? role === "professional"
                      ? "Create your profile, CVs and opportunity workspace."
                      : "Set up your organisation and start discovering talent."
                    : "Choose your account type, then continue where you left off."}
                </p>
                {view === "login" && (
                  <div className="account-type-choice">
                    {(["professional", "employer"] as const).map((item) => (
                      <button
                        type="button"
                        key={item}
                        className={role === item ? "active" : ""}
                        onClick={() => setRole(item)}
                      >
                        {item === "professional" ? (
                          <UserRound size={15} />
                        ) : (
                          <BriefcaseBusiness size={15} />
                        )}
                        {item === "professional" ? "Professional" : "Employer"}
                      </button>
                    ))}
                  </div>
                )}
                {view === "register" && (
                  <label>
                    Full name
                    <input
                      required
                      name="fullName"
                      autoComplete="name"
                      placeholder="e.g. Farai Moyo"
                    />
                  </label>
                )}
                <label>
                  {role === "employer" ? "Work email" : "Email address"}
                  <input
                    required
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                  />
                </label>
                <label>
                  <span className="auth-password-label">
                    Password
                    {view === "login" && (
                      <button type="button" onClick={() => setView("forgot")}>
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <input
                    required
                    name="password"
                    type="password"
                    minLength={8}
                    autoComplete={view === "register" ? "new-password" : "current-password"}
                    placeholder="At least 8 characters"
                  />
                </label>
                {view === "register" && role === "employer" && (
                  <div className="employer-register-grid">
                    <label>
                      Organisation name
                      <input required name="orgName" placeholder="Company or organisation" />
                    </label>
                    <label>
                      Industry
                      <select required name="orgIndustry">
                        <option>Technology</option>
                        <option>Financial services</option>
                        <option>Professional services</option>
                        <option>Education</option>
                      </select>
                    </label>
                    <label>
                      Organisation size
                      <select name="orgSize">
                        <option>1–10 people</option>
                        <option>11–50 people</option>
                        <option>51–200 people</option>
                        <option>201+ people</option>
                      </select>
                    </label>
                    <label>
                      Location
                      <input required name="orgLocation" placeholder="Harare, Zimbabwe" />
                    </label>
                    <label>
                      Website <small>Optional</small>
                      <input name="orgWebsite" placeholder="https://company.example" />
                    </label>
                    <label>
                      Account type
                      <select name="orgAccountType">
                        <option>Company hiring team</option>
                        <option>Recruitment agency</option>
                        <option>Independent recruiter</option>
                      </select>
                    </label>
                  </div>
                )}
                {notice && (
                  <p className="auth-notice" role="status">
                    {notice}
                  </p>
                )}
                <Button type="submit" className="auth-submit" disabled={busy}>
                  {view === "register" ? "Create account" : "Sign in"} <ArrowRight size={17} />
                </Button>
                <div className="form-note">
                  <ShieldCheck size={16} /> Your password is stored as a secure hash, never in plain text.
                </div>
                <button type="button" className="auth-back-role" onClick={() => setView("role")}>
                  <ArrowLeft size={14} /> Change account type
                </button>
              </form>
            </>
          )}

          {view === "forgot" && (
            <form onSubmit={submitForgot}>
              <span className="auth-kicker">PASSWORD RECOVERY</span>
              <h2>Reset your password.</h2>
              <p>Enter your account email and we will send you a link to choose a new password.</p>
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="auth-notice" role="status">
                  {notice}
                </p>
              )}
              <label>
                Email address
                <input required name="email" type="email" placeholder="you@example.com" />
              </label>
              <Button type="submit" className="auth-submit" disabled={busy}>
                Send reset link <ArrowRight size={17} />
              </Button>
              <button type="button" className="auth-back-role" onClick={() => setView("login")}>
                <ArrowLeft size={14} /> Back to sign in
              </button>
            </form>
          )}

          {view === "reset" && (
            <form onSubmit={submitReset}>
              <span className="auth-kicker">NEW PASSWORD</span>
              <h2>Choose a new password.</h2>
              <p>Use at least 8 characters. This signs you out everywhere else.</p>
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              <label>
                New password
                <input
                  required
                  name="password"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                />
              </label>
              <Button type="submit" className="auth-submit" disabled={busy}>
                Update password <ArrowRight size={17} />
              </Button>
              <button type="button" className="auth-back-role" onClick={() => setView("login")}>
                <ArrowLeft size={14} /> Back to sign in
              </button>
            </form>
          )}

          {view === "verify" && (
            <div className="verification-state">
              <span>
                <CheckCircle2 size={25} />
              </span>
              <span className="auth-kicker">EMAIL VERIFICATION</span>
              <h2>Check your inbox.</h2>
              <p>
                We sent a verification link to {registeredEmail}. You can continue setting up your
                account now and verify later.
              </p>
              {error && (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="auth-notice" role="status">
                  {notice}
                </p>
              )}
              <Button onClick={enterWorkspace}>
                Continue to account setup <ArrowRight size={17} />
              </Button>
              <button type="button" onClick={resendVerification} disabled={busy}>
                Resend verification email
              </button>
              <button type="button" onClick={() => setView("register")}>
                Edit registration details
              </button>
            </div>
          )}

          {view === "link-verify" && (
            <div className="verification-state">
              <span>
                <CheckCircle2 size={25} />
              </span>
              <span className="auth-kicker">EMAIL VERIFICATION</span>
              <h2>
                {linkStatus === "checking"
                  ? "Verifying your email…"
                  : linkStatus === "done"
                    ? "Your email is verified."
                    : "This link is no longer valid."}
              </h2>
              <p>
                {linkStatus === "failed"
                  ? "Sign in, then request a new verification email from your account."
                  : "Thanks for confirming your email address."}
              </p>
              <Button onClick={() => setView("login")} disabled={linkStatus === "checking"}>
                Continue to sign in <ArrowRight size={17} />
              </Button>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

type OnboardingResponse = {
  user: { fullName: string; email: string; emailVerified: boolean };
  step: number;
  completed: boolean;
  data: Record<string, string | string[]>;
};

function Onboarding({ go }: { go: (page: Page) => void }) {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [account, setAccount] = useState<OnboardingResponse["user"] | null>(null);
  const [data, setData] = useState<Record<string, string | string[]>>({});
  const text = (key: string) => (typeof data[key] === "string" ? (data[key] as string) : "");
  const list = (key: string) => (Array.isArray(data[key]) ? (data[key] as string[]) : []);
  const setField = (key: string, value: string | string[]) =>
    setData((current) => ({ ...current, [key]: value }));
  const profileMethod = text("profileMethod") === "manual" ? "manual" : "upload";

  // Load saved progress so people can stop and continue later.
  useEffect(() => {
    apiRequest<OnboardingResponse>("/api/onboarding")
      .then((result) => {
        setAccount(result.user);
        setStep(result.step);
        setData(result.data);
      })
      .catch((caught) => {
        if (caught instanceof ApiError && caught.status === 401) go("auth");
        else setError(errorMessage(caught));
      })
      .finally(() => setLoading(false));
    // Runs once on mount.
  }, []);
  const [uploadState, setUploadState] = useState<"idle" | "processing" | "success" | "error">(
    "idle",
  );
  const [uploadMessage, setUploadMessage] = useState("");
  const steps = [
    ["Account details", "Secure the account you’ll use to manage your career."],
    ["Professional background", "Help Arcway understand your current professional context."],
    ["Professional information", "Start from an existing CV or build your profile manually."],
    ["Career preferences", "Choose what you want to see. You can change this at any time."],
    ["Review your profile", "Check the essentials now, then complete optional sections later."],
  ];
  const [title, desc] = steps[step - 1];
  const togglePreference = (value: string) => {
    const current = list("workPreferences");
    setField(
      "workPreferences",
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  };

  // Saves the answers so far and moves to the next step.
  const continueStep = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/onboarding", { step: Math.min(step + 1, 5), data }, "PUT");
      setStep(step + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  // Saves everything and marks onboarding complete. The server checks the required answers.
  const finish = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/onboarding/complete", { data });
      go("overview");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  // Saves progress at this step, so the person can come back to it.
  const saveAndLeave = async () => {
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/onboarding", { step, data }, "PUT");
      go("overview");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="onboarding">
      <header>
        <Brand onClick={() => go("landing")} />
        <button onClick={saveAndLeave} disabled={busy}>
          Save and continue later
        </button>
      </header>
      <div className="onboarding-progress">
        <span style={{ width: `${step * 20}%` }} />
      </div>
      <section>
        <div className="step-count">STEP {step} OF 5</div>
        <h1>{title}</h1>
        <p>{desc}</p>

        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        {loading && <p className="step-loading">Loading your saved progress…</p>}

        {!loading && step === 1 && (
          <>
            <div className="onboard-fields">
              <label>
                Full name
                <input value={account?.fullName ?? ""} readOnly autoComplete="name" />
              </label>
              <label>
                Email address
                <input value={account?.email ?? ""} readOnly type="email" autoComplete="email" />
              </label>
            </div>
            <div className={account?.emailVerified ? "onboard-state success" : "onboard-state"}>
              {account?.emailVerified ? <CheckCircle2 size={18} /> : <ShieldCheck size={18} />}
              <span>
                <b>{account?.emailVerified ? "Email verified" : "Verify your email"}</b>
                {account?.emailVerified
                  ? "Your address is confirmed."
                  : "Open the verification link we sent you. You can keep setting up your profile in the meantime."}
              </span>
            </div>
          </>
        )}

        {!loading && step === 2 && (
          <div className="onboard-fields">
            <label>
              Current profession
              <input
                value={text("profession")}
                maxLength={120}
                placeholder="e.g. Product Designer"
                onChange={(event) => setField("profession", event.target.value)}
              />
            </label>
            <label>
              Industry
              <select value={text("industry")} onChange={(event) => setField("industry", event.target.value)}>
                <option value="">Select an industry</option>
                <option>Financial technology</option>
                <option>Technology</option>
                <option>Professional services</option>
                <option>Education</option>
              </select>
            </label>
            <label>
              Experience level
              <select
                value={text("experienceLevel")}
                onChange={(event) => setField("experienceLevel", event.target.value)}
              >
                <option value="">Select a level</option>
                <option>Entry level</option>
                <option>Mid-level</option>
                <option>Senior</option>
                <option>Leadership</option>
              </select>
            </label>
            <label>
              Current location
              <input
                value={text("location")}
                maxLength={120}
                placeholder="e.g. Harare, Zimbabwe"
                onChange={(event) => setField("location", event.target.value)}
              />
            </label>
            <label>
              Education level
              <select
                value={text("educationLevel")}
                onChange={(event) => setField("educationLevel", event.target.value)}
              >
                <option value="">Select a level</option>
                <option>Secondary school</option>
                <option>Certificate or diploma</option>
                <option>Bachelor&apos;s degree</option>
                <option>Postgraduate degree</option>
              </select>
            </label>
          </div>
        )}

        {step === 3 && (
          <>
            <div className="choice-grid">
              <button
                className={profileMethod === "upload" ? "choice-card selected" : "choice-card"}
                onClick={() => setField("profileMethod", "upload")}
              >
                <Upload size={21} />
                <strong>Upload an existing CV</strong>
                <small>Use a PDF or DOCX to prefill your professional profile.</small>
                <span>{profileMethod === "upload" ? "Selected" : "Choose upload"}</span>
              </button>
              <button
                className={profileMethod === "manual" ? "choice-card selected" : "choice-card"}
                onClick={() => setField("profileMethod", "manual")}
              >
                <FilePenLine size={21} />
                <strong>Build my profile manually</strong>
                <small>Add experience, education and skills one section at a time.</small>
                <span>{profileMethod === "manual" ? "Selected" : "Choose manual"}</span>
              </button>
            </div>
            {profileMethod === "upload" && (
              <label className={`upload-zone ${uploadState}`}>
                <Upload size={24} />
                <strong>
                  {uploadState === "processing"
                    ? "Uploading your CV…"
                    : uploadState === "success"
                      ? "CV saved to your CVs"
                      : "Choose a CV to upload"}
                </strong>
                <small>PDF or DOCX · Maximum 5 MB</small>
                {uploadState === "processing" && (
                  <span className="upload-progress">
                    <i />
                  </span>
                )}
                {uploadState === "success" && (
                  <span className="upload-review">
                    Your original file is kept with your CVs. Reading its contents is not available yet.
                  </span>
                )}
                <input
                  type="file"
                  accept=".pdf,.docx"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    setUploadMessage("");
                    setUploadState("processing");
                    uploadCvFile(file)
                      .then(() => setUploadState("success"))
                      .catch((caught) => {
                        setUploadMessage(errorMessage(caught));
                        setUploadState("error");
                      });
                  }}
                />
              </label>
            )}
            {uploadState === "error" && (
              <div className="onboard-state error">
                <X size={18} /> {uploadMessage || "Please choose a PDF or DOCX smaller than 5 MB."}
              </div>
            )}
            {profileMethod === "manual" && (
              <div className="onboard-state">
                <FileText size={18} />
                You’ll add profile sections after choosing Continue.
              </div>
            )}
          </>
        )}

        {!loading && step === 4 && (
          <>
            <div className="onboard-fields">
              <label>
                Desired job titles
                <input
                  value={text("desiredTitles")}
                  maxLength={200}
                  placeholder="e.g. Product Designer, UX Designer"
                  onChange={(event) => setField("desiredTitles", event.target.value)}
                />
              </label>
              <label>
                Preferred industries
                <select
                  value={text("preferredIndustries")}
                  onChange={(event) => setField("preferredIndustries", event.target.value)}
                >
                  <option value="">Select an option</option>
                  <option>Technology and fintech</option>
                  <option>Professional services</option>
                  <option>Education</option>
                  <option>Any industry</option>
                </select>
              </label>
              <label>
                Preferred locations
                <input
                  value={text("preferredLocations")}
                  maxLength={200}
                  placeholder="e.g. Harare, Remote"
                  onChange={(event) => setField("preferredLocations", event.target.value)}
                />
              </label>
              <label>
                Preferred experience level
                <select
                  value={text("preferredExperience")}
                  onChange={(event) => setField("preferredExperience", event.target.value)}
                >
                  <option value="">Select a level</option>
                  <option>Entry level</option>
                  <option>Mid-level and senior</option>
                  <option>Leadership</option>
                </select>
              </label>
            </div>
            <div className="preference-group">
              <span>Work arrangement and employment type</span>
              <div>
                {["Remote", "Hybrid", "On-site", "Full-time", "Part-time", "Contract"].map(
                  (item) => (
                    <button
                      key={item}
                      className={list("workPreferences").includes(item) ? "selected" : ""}
                      onClick={() => togglePreference(item)}
                    >
                      {list("workPreferences").includes(item) && <Check size={13} />}
                      {item}
                    </button>
                  ),
                )}
              </div>
            </div>
          </>
        )}

        {!loading && step === 5 && (
          <div className="review-list">
            {[
              ["Account", `${account?.fullName ?? ""} · ${account?.email ?? ""}`],
              [
                "Background",
                [text("profession"), text("experienceLevel"), text("location")]
                  .filter(Boolean)
                  .join(" · ") || "Not added yet",
              ],
              [
                "Professional information",
                profileMethod === "upload"
                  ? uploadState === "success"
                    ? "CV uploaded and saved to your CVs."
                    : "CV upload selected. Choose a file to save it to your CVs."
                  : "Build manually from your profile",
              ],
              ["Preferences", list("workPreferences").join(" · ") || "Not set"],
            ].map(([label, value], index) => (
              <article key={label}>
                <span>
                  <b>{label}</b>
                  <small>{value}</small>
                </span>
                <button onClick={() => setStep(Math.min(index + 1, 4))}>Edit</button>
              </article>
            ))}
            <div className="onboard-state">
              <Lightbulb size={18} />
              Optional sections such as certifications, projects and languages can be completed
              later from your profile.
            </div>
          </div>
        )}

        <div className="onboard-actions">
          <Button variant="quiet" onClick={() => step > 1 && setStep(step - 1)}>
            {step > 1 && (
              <>
                <ArrowLeft size={16} /> Back
              </>
            )}
          </Button>
          <Button
            disabled={busy || loading}
            onClick={() => (step < 5 ? continueStep() : finish())}
          >
            {step < 5 ? "Continue" : "Go to dashboard"} <ArrowRight size={16} />
          </Button>
        </div>
      </section>
    </main>
  );
}

function AppShell({
  page,
  go,
  savedCount,
  children,
  account,
  profession,
  dashboard,
  onSignOut,
}: {
  page: Page;
  go: (page: Page) => void;
  savedCount: number;
  children: React.ReactNode;
  account: AccountUser | null;
  profession: string;
  dashboard: DashboardSummary | null;
  onSignOut: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readNotifications, setReadNotifications] = useState<string[]>([]);

  useEffect(() => {
    setNotificationsOpen(false);
  }, [page]);

  const notifications: { id: string; title: string; copy: string; time: string; page: Page }[] = [];
  if (dashboard && !dashboard.profile.completed) {
    notifications.push({
      id: "profile-incomplete",
      title: `Profile ${dashboard.profile.percent}% complete`,
      copy: "Finish your remaining profile details to improve job matches.",
      time: "Action needed",
      page: "profile",
    });
  }
  if (dashboard && dashboard.newJobsThisWeek > 0) {
    notifications.push({
      id: "new-jobs",
      title: `${dashboard.newJobsThisWeek} new ${dashboard.newJobsThisWeek === 1 ? "job" : "jobs"} this week`,
      copy: `${dashboard.openJobs} open opportunities are currently live on Arcway.`,
      time: "This week",
      page: "jobs",
    });
  }
  if (dashboard && dashboard.applications.total > 0) {
    notifications.push({
      id: "applications-active",
      title: `${dashboard.applications.total} tracked ${dashboard.applications.total === 1 ? "application" : "applications"}`,
      copy: "Review notes, statuses, and follow-up dates in My Applications.",
      time: "Active",
      page: "applications",
    });
  }
  if (savedCount > 0) {
    notifications.push({
      id: "saved-jobs",
      title: `${savedCount} saved ${savedCount === 1 ? "opportunity" : "opportunities"}`,
      copy: "Review your bookmarked listings and tailor your CV before deadlines.",
      time: "Saved",
      page: "saved",
    });
  }

  const profilePercent = dashboard?.profile.percent ?? 0;
  const unread = notifications.filter((item) => !readNotifications.includes(item.id)).length;
  return (
    <div className="app-shell">
      <aside className={menu ? "sidebar open" : "sidebar"}>
        <div className="side-head">
          <Brand onClick={() => go("overview")} />
          <button onClick={() => setMenu(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="profile-mini">
          <div className="avatar">{initialsOf(account?.fullName ?? "")}</div>
          <div>
            <strong>{account?.fullName ?? ""}</strong>
            <span>{profession || "Professional"}</span>
          </div>
          <MoreHorizontal size={18} />
        </div>
        <nav>
          <span className="nav-label">WORKSPACE</span>
          {nav.map((item) => {
            const Icon = item.icon;
            const active = page === item.page;
            return (
              <button
                key={item.label}
                className={active ? "active" : ""}
                onClick={() => {
                  go(item.page);
                  setMenu(false);
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {item.label === "Saved jobs" && <b>{savedCount}</b>}
              </button>
            );
          })}
          <span className="nav-label lower">ACCOUNT</span>
          <button className={page === "settings" ? "active" : ""} onClick={() => go("settings")}>
            <Settings size={19} />
            <span>Settings</span>
          </button>
          <button onClick={onSignOut}>
            <LockKeyhole size={19} />
            <span>Sign out</span>
          </button>
        </nav>
        <div className="side-progress">
          <div>
            <span>PROFILE COMPLETION</span>
            <strong>{dashboard ? `${profilePercent}%` : "—"}</strong>
          </div>
          <div className="progress">
            <span style={{ width: `${profilePercent}%` }} />
          </div>
          <button onClick={() => go("profile")}>
            {dashboard?.profile.completed ? "View your profile" : "Complete your profile"}{" "}
            <ArrowRight size={14} />
          </button>
        </div>
      </aside>
      <div className="app-area">
        <header className="app-topbar">
          <button className="menu-button" onClick={() => setMenu(true)}>
            <Menu size={21} />
          </button>
          <div className="top-search">
            <Search size={18} />
            <input
              placeholder="Search jobs, CVs and more"
              onKeyDown={(event) => event.key === "Enter" && go("jobs")}
            />
          </div>
          <div className="top-actions">
            <button
              aria-label={`${unread} unread notifications`}
              onClick={() => setNotificationsOpen(!notificationsOpen)}
            >
              <Bell size={19} />
              {unread > 0 && <i />}
            </button>
            <button
              className="avatar small"
              aria-label="Open profile"
              onClick={() => go("profile")}
            >
              {initialsOf(account?.fullName ?? "")}
            </button>
          </div>
          {notificationsOpen && (
            <section className="notification-panel">
              <div>
                <span>
                  <b>Notifications</b>
                  <small>{unread ? `${unread} unread` : "You’re all caught up"}</small>
                </span>
                <button onClick={() => setReadNotifications(notifications.map((item) => item.id))}>
                  Mark all read
                </button>
              </div>
              {notifications.map((item) => (
                <button
                  className={readNotifications.includes(item.id) ? "read" : ""}
                  key={item.id}
                  onClick={() => {
                    setReadNotifications((current) =>
                      current.includes(item.id) ? current : [...current, item.id],
                    );
                    setNotificationsOpen(false);
                    go(item.page);
                  }}
                >
                  <span />
                  <div>
                    <b>{item.title}</b>
                    <p>{item.copy}</p>
                    <small>{item.time}</small>
                  </div>
                </button>
              ))}
            </section>
          )}
        </header>
        {children}
        <CreditsFooter />
      </div>
    </div>
  );
}

function CreditsFooter() {
  return (
    <footer
      style={{
        marginTop: "auto",
        padding: "18px 32px 24px",
        borderTop: "1px solid var(--border)",
        fontSize: 12,
        color: "var(--muted)",
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "space-between",
        gap: "8px 16px",
      }}
    >
      <span>© 2026 Arcway</span>
      <span>
        Designed by Munyaradzi Mamu · Developed by Vincent Mugondora (
        <a
          href="https://vincentmugondora.com"
          target="_blank"
          rel="noopener noreferrer"
          style={{ textDecoration: "underline", textUnderlineOffset: 2 }}
        >
          vincentmugondora.com
        </a>{" "}
        ·{" "}
        <a
          href="https://zimnovate.co.zw"
          target="_blank"
          rel="noopener noreferrer"
          style={{ textDecoration: "underline", textUnderlineOffset: 2 }}
        >
          zimnovate.co.zw
        </a>
        )
      </span>
    </footer>
  );
}

function PageHeader({
  eyebrow,
  title,
  copy,
  action,
}: {
  eyebrow: string;
  title: string;
  copy: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <span>{eyebrow}</span>
        <h1>{title}</h1>
        <p>{copy}</p>
      </div>
      {action}
    </header>
  );
}

function JobRow({
  job,
  openJob,
  saved,
  toggleSave,
}: {
  job: Job;
  openJob: (id: number) => void;
  saved: boolean;
  toggleSave: () => void;
}) {
  return (
    <article className="job-row" onClick={() => openJob(job.id)}>
      <span className="company-logo large" style={{ background: job.color }}>
        {job.initials}
      </span>
      <div className="job-main">
        <div>
          <h3>{job.title}</h3>
          <p>{job.company}</p>
        </div>
        <div className="job-meta">
          <span>
            <MapPin size={14} />
            {job.location}
          </span>
          <span>
            <BriefcaseBusiness size={14} />
            {job.type}
          </span>
          <span>{job.mode}</span>
        </div>
        <div className="skill-row">
          {job.skills.slice(0, 4).map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
      <div className="job-side">
        <button
          className={saved ? "save saved" : "save"}
          aria-label="Save job"
          onClick={(e) => {
            e.stopPropagation();
            toggleSave();
          }}
        >
          <BookOpen size={18} />
        </button>
        {job.match !== null && <span className="match strong">{job.match}% match</span>}
        <small>{job.posted}</small>
        <small className={`vacancy-status ${job.status.toLowerCase()}`}>{job.status}</small>
      </div>
    </article>
  );
}

/** The figures the professional dashboard reads from the database (see server/src/dashboard.ts). */
type DashboardSummary = {
  profile: {
    completed: boolean;
    filled: number;
    total: number;
    percent: number;
    missingRequired: string[];
  };
  openJobs: number;
  newJobsThisWeek: number;
  applications: {
    total: number;
    newThisWeek: number;
    pipeline: { submitted: number; review: number; interview: number };
  };
  cvs: { total: number; latest: { id: number; name: string; updated: string } | null };
};

/** What to ask for when a required onboarding answer is missing. */
const ANSWER_PROMPTS: Record<string, string> = {
  profession: "Add your profession",
  location: "Add your location",
  experienceLevel: "Add your experience level",
};

function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function Overview({
  go,
  openJob,
  savedCount,
  firstName,
  jobs,
  dashboard,
}: {
  go: (page: Page) => void;
  openJob: (id: number) => void;
  savedCount: number;
  firstName: string;
  jobs: Job[];
  dashboard: DashboardSummary | null;
}) {
  const now = new Date();
  const eyebrow = now
    .toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
    .toUpperCase();
  const greeting = greetingFor(now);
  const profile = dashboard?.profile ?? null;
  const missing = profile?.missingRequired ?? [];

  // Next steps come from real state only: unfinished onboarding and listings that are open now.
  const nextSteps: { icon: typeof Target; title: string; copy: string; destination: Page }[] = [];
  if (profile && !profile.completed) {
    nextSteps.push({
      icon: UserRound,
      title: "Finish your profile",
      copy:
        missing.length > 0
          ? missing.map((field) => ANSWER_PROMPTS[field] ?? field).join(" · ")
          : "Answer the remaining onboarding questions.",
      destination: "onboarding",
    });
  }
  if (dashboard && dashboard.openJobs > 0) {
    nextSteps.push({
      icon: Target,
      title: "Browse open listings",
      copy: `${dashboard.openJobs} ${dashboard.openJobs === 1 ? "listing is" : "listings are"} open now.`,
      destination: "jobs",
    });
  }

  const stats: { icon: typeof Target; label: string; value: string; sub: string; color: string }[] = [
    {
      icon: Gauge,
      label: "Profile strength",
      value: profile ? `${profile.percent}%` : "—",
      sub: profile
        ? profile.completed
          ? "Profile complete"
          : `${profile.filled} of ${profile.total} answers added`
        : "Loading…",
      color: "mint",
    },
    {
      icon: Target,
      label: "Open listings",
      value: dashboard ? String(dashboard.openJobs) : "—",
      sub: dashboard ? `${dashboard.newJobsThisWeek} new this week` : "Loading…",
      color: "indigo",
    },
    {
      icon: BookOpen,
      label: "Saved jobs",
      value: String(savedCount),
      sub: savedCount > 0 ? "Saved to your account" : "Save jobs to track them",
      color: "blue",
    },
    {
      icon: BriefcaseBusiness,
      label: "Applications",
      value: dashboard ? String(dashboard.applications.total) : "—",
      sub: dashboard
        ? dashboard.applications.total === 0
          ? "No applications sent yet"
          : `${dashboard.applications.newThisWeek} new this week`
        : "Loading…",
      color: "amber",
    },
  ];

  // Figures for the CV and application panels, from the dashboard (null until it loads).
  const latestCv = dashboard?.cvs.latest ?? null;
  const cvTotal = dashboard?.cvs.total ?? 0;
  const applicationTotal = dashboard?.applications.total ?? 0;
  const maxStage = dashboard
    ? Math.max(
        dashboard.applications.pipeline.submitted,
        dashboard.applications.pipeline.review,
        dashboard.applications.pipeline.interview,
      )
    : 0;
  // Bar heights are relative to the busiest stage. A stage with nothing in it gets no bar.
  const barHeight = (count: number) => (count === 0 || maxStage === 0 ? 0 : Math.max(8, Math.round((count / maxStage) * 100)));

  return (
    <main className="app-page">
      <PageHeader
        eyebrow={eyebrow}
        title={firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}
        copy="Here’s what’s moving your career forward today."
        action={
          <Button onClick={() => go("jobs")}>
            Discover jobs <ArrowRight size={16} />
          </Button>
        }
      />
      <section className="stat-grid">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <article className="stat-card" key={stat.label}>
              <div className={`stat-icon ${stat.color}`}>
                <Icon size={19} />
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <small>{stat.sub}</small>
            </article>
          );
        })}
      </section>
      <section className="next-steps panel">
        <div className="panel-heading">
          <div>
            <span>YOUR NEXT STEPS</span>
            <h2>Keep your momentum going</h2>
          </div>
          <small>Based on your profile and open listings</small>
        </div>
        <div>
          {nextSteps.length === 0 && (
            <p>{dashboard ? "Nothing needs your attention right now." : "Loading your next steps…"}</p>
          )}
          {nextSteps.map((step) => {
            const Icon = step.icon;
            return (
              <button key={step.title} onClick={() => go(step.destination)}>
                <span>
                  <Icon size={17} />
                </span>
                <div>
                  <b>{step.title}</b>
                  <small>{step.copy}</small>
                </div>
                <ArrowRight size={15} />
              </button>
            );
          })}
        </div>
      </section>
      <section className="dashboard-grid">
        <div className="dashboard-jobs panel">
          <div className="panel-heading">
            <div>
              <span>FOR YOU</span>
              <h2>Opportunities worth exploring</h2>
            </div>
            <button onClick={() => go("jobs")}>
              View all <ArrowRight size={15} />
            </button>
          </div>
          {jobs.length === 0 && (
            <div className="empty-state">
              <h3>No listings yet</h3>
              <p>New opportunities will appear here when employers publish them.</p>
            </div>
          )}
          {jobs.slice(0, 3).map((job) => (
            <button className="dash-job" key={job.id} onClick={() => openJob(job.id)}>
              <span className="company-logo" style={{ background: job.color }}>
                {job.initials}
              </span>
              <span className="dash-job-copy">
                <strong>{job.title}</strong>
                <small>
                  {job.company} · {job.location}
                </small>
                <i>{job.skills.slice(0, 2).join(" · ")}</i>
              </span>
              {job.match !== null && <span className="match strong">{job.match}%</span>}
              <ArrowRight className="row-arrow" size={17} />
            </button>
          ))}
        </div>
        <div className="profile-panel panel">
          <div className="panel-heading">
            <div>
              <span>YOUR PROFILE</span>
              <h2>{profile?.completed ? "Profile complete" : "Strong foundations"}</h2>
            </div>
            <div className="small-ring">{profile ? `${profile.percent}%` : "—"}</div>
          </div>
          <p>
            {profile?.completed
              ? "Your onboarding answers are saved and complete."
              : "Answer the remaining questions to finish your profile."}
          </p>
          {missing.map((field) => (
            <button key={field} onClick={() => go("onboarding")}>
              <span>
                <Plus size={17} />
                <b>{ANSWER_PROMPTS[field] ?? field}</b>
              </span>
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
        <div className="cv-panel panel">
          <div className="panel-heading">
            <div>
              <span>RECENT CV</span>
              <h2>{latestCv ? latestCv.name : "No CV yet"}</h2>
            </div>
            <button onClick={() => go("cvs")} aria-label="Open my CVs">
              <MoreHorizontal size={18} />
            </button>
          </div>
          <div className="mini-doc">
            <div className="doc-lines">
              <b>{latestCv ? latestCv.name.toUpperCase() : "NO CV YET"}</b>
              <span />
              <span />
              <i />
            </div>
          </div>
          <div>
            <span className="status-dot">
              <i /> {latestCv ? "Saved" : "Not started"}
            </span>
            <p>
              {latestCv
                ? `${cvTotal} ${cvTotal === 1 ? "version" : "versions"} saved. Last updated ${formatUpdated(latestCv.updated)}.`
                : "CVs you create will appear here."}
            </p>
            <Button variant="secondary" onClick={() => go("cvs")}>
              <FilePenLine size={15} /> {latestCv ? "Open my CVs" : "Create a CV"}
            </Button>
          </div>
        </div>
        <div className="application-panel panel">
          <div className="panel-heading">
            <div>
              <span>APPLICATION PROGRESS</span>
              <h2>
                {applicationTotal > 0
                  ? `${applicationTotal} ${applicationTotal === 1 ? "application" : "applications"} sent`
                  : "No applications yet"}
              </h2>
            </div>
          </div>
          {applicationTotal > 0 && dashboard ? (
            <div className="pipeline">
              {(
                [
                  ["Submitted", dashboard.applications.pipeline.submitted],
                  ["Review", dashboard.applications.pipeline.review],
                  ["Interview", dashboard.applications.pipeline.interview],
                ] as const
              ).map(([label, count]) => (
                <span key={label}>
                  <i style={{ height: `${barHeight(count)}%` }} />
                  {count}
                  <strong>{label}</strong>
                </span>
              ))}
            </div>
          ) : (
            <p>Applications you send will appear here.</p>
          )}
          <button onClick={() => go("applications")}>
            View applications <ArrowRight size={15} />
          </button>
        </div>
      </section>
    </main>
  );
}

function JobsPage({
  openJob,
  saved,
  toggleSave,
  jobs,
}: {
  openJob: (id: number) => void;
  saved: number[];
  toggleSave: (id: number) => void;
  jobs: Job[];
}) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState("All");
  const [types, setTypes] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [category, setCategory] = useState("All categories");
  const [sort, setSort] = useState<"Most relevant" | "Newest">("Most relevant");
  const toggleFilter = (
    value: string,
    current: string[],
    update: React.Dispatch<React.SetStateAction<string[]>>,
  ) =>
    update(
      current.includes(value) ? current.filter((item) => item !== value) : [...current, value],
    );
  const reset = () => {
    setQuery("");
    setLocation("");
    setMode("All");
    setTypes([]);
    setLevels([]);
    setCategory("All categories");
  };
  const filtered = useMemo(
    () =>
      jobs.filter(
        (j) =>
          `${j.title} ${j.company} ${j.location} ${j.skills.join(" ")} ${j.category}`
            .toLowerCase()
            .includes(query.toLowerCase()) &&
          j.location.toLowerCase().includes(location.toLowerCase()) &&
          (mode === "All" || j.mode === mode) &&
          (!types.length || types.includes(j.type)) &&
          (!levels.length || levels.includes(j.level)) &&
          (category === "All categories" || j.category === category) &&
          j.status !== "Expired",
      ),
    [category, levels, location, mode, query, types],
  );
  const selectedFilterCount =
    (mode === "All" ? 0 : 1) +
    types.length +
    levels.length +
    (category === "All categories" ? 0 : 1);
  const visibleJobs = [...filtered].sort((a, b) =>
    sort === "Most relevant" ? (b.match ?? 0) - (a.match ?? 0) : a.id - b.id,
  );
  return (
    <main className="app-page">
      <PageHeader
        eyebrow="DISCOVER JOBS"
        title="Find work that fits."
        copy="Personalised recommendations and Zimbabwean opportunities, all in one place."
      />
      <section className="job-search">
        <div>
          <Search size={20} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Job title, skill or organisation"
          />
        </div>
        <div>
          <MapPin size={19} />
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Location or remote"
          />
        </div>
        <Button>Search jobs</Button>
      </section>
      {(query || location || selectedFilterCount > 0) && (
        <div className="selected-filters">
          <span>{filtered.length} results</span>
          {mode !== "All" && <button onClick={() => setMode("All")}>{mode} ×</button>}
          {types.map((type) => (
            <button key={type} onClick={() => toggleFilter(type, types, setTypes)}>
              {type} ×
            </button>
          ))}
          {levels.map((level) => (
            <button key={level} onClick={() => toggleFilter(level, levels, setLevels)}>
              {level} ×
            </button>
          ))}
          <button className="reset-chip" onClick={reset}>
            Reset filters
          </button>
        </div>
      )}
      <section className="jobs-layout">
        <aside className="filter-panel">
          <div>
            <strong>Filters {selectedFilterCount > 0 && `(${selectedFilterCount})`}</strong>
            <button onClick={reset}>Reset</button>
          </div>
          <label htmlFor="category-filter">Profession or category</label>
          <select
            id="category-filter"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option>All categories</option>
            <option>Product and UI/UX Design</option>
            <option>Software Development</option>
            <option>Finance and Accounting</option>
            <option>Digital Marketing</option>
          </select>
          <label>Work arrangement</label>
          {["All", "Remote", "Hybrid", "On-site"].map((f) => (
            <button
              className={mode === f ? "filter-active" : ""}
              key={f}
              onClick={() => setMode(f)}
            >
              <span className="radio" />
              {f}
            </button>
          ))}
          <label>Employment type</label>
          {["Full-time", "Contract", "Part-time"].map((f) => (
            <button
              className={types.includes(f) ? "filter-active" : ""}
              key={f}
              onClick={() => toggleFilter(f, types, setTypes)}
            >
              <span className="checkbox" />
              {f}
            </button>
          ))}
          <label>Experience level</label>
          {["Entry level", "Mid-level", "Senior"].map((f) => (
            <button
              className={levels.includes(f) ? "filter-active" : ""}
              key={f}
              onClick={() => toggleFilter(f, levels, setLevels)}
            >
              <span className="checkbox" />
              {f}
            </button>
          ))}
        </aside>
        <div className="job-results">
          <div className="result-head">
            <div>
              <h2>Recommended for you</h2>
              <p>{filtered.length} opportunities based on your profile</p>
            </div>
            <button onClick={() => setSort(sort === "Most relevant" ? "Newest" : "Most relevant")}>
              <ListFilter size={16} /> {sort} <ChevronDown size={14} />
            </button>
          </div>
          {visibleJobs.length ? (
            visibleJobs.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                openJob={openJob}
                saved={saved.includes(job.id)}
                toggleSave={() => toggleSave(job.id)}
              />
            ))
          ) : (
            <div className="empty-state">
              <Search size={28} />
              <h3>No exact matches</h3>
              <p>Try another title, skill or work arrangement.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function SavedJobs({
  go,
  openJob,
  saved,
  toggleSave,
  jobs,
}: {
  go: (page: Page) => void;
  openJob: (id: number) => void;
  saved: number[];
  toggleSave: (id: number) => void;
  jobs: Job[];
}) {
  const [status, setStatus] = useState("All");
  const savedJobs = jobs.filter(
    (job) => saved.includes(job.id) && (status === "All" || job.status === status),
  );
  return (
    <main className="app-page">
      <PageHeader
        eyebrow="SAVED JOBS"
        title="Opportunities you’re considering."
        copy="Keep an eye on deadlines and vacancy changes before you decide to apply."
        action={
          <Button onClick={() => go("jobs")}>
            Discover more jobs <ArrowRight size={16} />
          </Button>
        }
      />
      <div className="application-tabs">
        {["All", "Active", "Unconfirmed"].map((item) => (
          <button
            key={item}
            className={status === item ? "active" : ""}
            onClick={() => setStatus(item)}
          >
            {item}
            <span>
              {
                jobs.filter(
                  (job) => saved.includes(job.id) && (item === "All" || job.status === item),
                ).length
              }
            </span>
          </button>
        ))}
      </div>
      <section className="saved-list">
        {savedJobs.length ? (
          savedJobs.map((job) => (
            <article className="saved-job-card panel" key={job.id}>
              <span className="company-logo large" style={{ background: job.color }}>
                {job.initials}
              </span>
              <div>
                <span className={`vacancy-status ${job.status.toLowerCase()}`}>{job.status}</span>
                <h3>{job.title}</h3>
                <p>
                  {job.company} · {job.location} · {job.mode}
                </p>
                <small>
                  Saved · Deadline {job.deadline} · Last checked {job.lastChecked}
                </small>
              </div>
              {job.match !== null && <span className="match strong">{job.match}% match</span>}
              <div>
                <Button variant="secondary" onClick={() => openJob(job.id)}>
                  View job
                </Button>
                {job.external && job.applyUrl && (
                  <a
                    className="button button-primary"
                    href={job.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      void apiRequest("/api/applications", { jobId: job.id, status: "Clicked Apply" }).catch(() => {});
                    }}
                  >
                    Apply on {job.source} <ExternalLink size={14} />
                  </a>
                )}
                <button className="remove-saved" onClick={() => toggleSave(job.id)}>
                  Remove
                </button>
              </div>
            </article>
          ))
        ) : (
          <div className="empty-state panel">
            <BookOpen size={28} />
            <h3>No saved jobs in this view</h3>
            <p>Save interesting opportunities to compare them and monitor deadlines here.</p>
            <Button onClick={() => go("jobs")}>Discover jobs</Button>
          </div>
        )}
      </section>
    </main>
  );
}

function JobDetail({
  go,
  jobId,
  saved,
  toggleSave,
  jobs,
  onTailorCv,
}: {
  go: (page: Page) => void;
  jobId: number;
  saved: boolean;
  toggleSave: () => void;
  jobs: Job[];
  onTailorCv: (job: Job) => Promise<void>;
}) {
  const job = jobs.find((item) => item.id === jobId);
  const [tailoring, setTailoring] = useState(false);
  const [showMatch, setShowMatch] = useState(true);
  const [applyStep, setApplyStep] = useState<"closed" | "method" | "review" | "success">("closed");
  const [cvChoices, setCvChoices] = useState<CvItem[] | null>(null);
  const [chosenCvId, setChosenCvId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [applyError, setApplyError] = useState("");
  // Loads the CVs the professional can send when they start an application.
  useEffect(() => {
    if (applyStep !== "method") return;
    let active = true;
    void (async () => {
      try {
        const { cvs } = await apiRequest<{ cvs: CvItem[] }>("/api/cvs");
        if (!active) return;
        setCvChoices(cvs);
        setChosenCvId((current) => current ?? cvs[0]?.id ?? null);
      } catch (caught) {
        if (active) setApplyError(errorMessage(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, [applyStep]);
  // Sends the application to the server. An imported listing is recorded without a CV.
  const submitApplication = async () => {
    if (!job) return;
    setSubmitting(true);
    setApplyError("");
    try {
      await apiRequest("/api/applications", { jobId: job.id, cvId: job.external ? undefined : chosenCvId });
      setApplyStep("success");
    } catch (caught) {
      setApplyError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };
  if (!job) {
    return (
      <main className="app-page detail-page">
        <button className="back-link" onClick={() => go("jobs")}>
          <ArrowLeft size={16} /> Back to jobs
        </button>
        <div className="empty-state">
          <h3>This job is no longer available</h3>
          <p>It may have been paused or closed by the employer.</p>
        </div>
      </main>
    );
  }
  return (
    <main className="app-page detail-page">
      <button className="back-link" onClick={() => go("jobs")}>
        <ArrowLeft size={16} /> Back to jobs
      </button>
      <section className="job-detail-head panel">
        <span className="company-logo xl" style={{ background: job.color }}>
          {job.initials}
        </span>
        <div>
          {job.match !== null && <span className="match strong">{job.match}% strong match</span>}
          <h1>{job.title}</h1>
          <p>
            {job.company} · {job.location}
          </p>
          <div className="skill-row">
            <span>{job.type}</span>
            <span>{job.mode}</span>
            <span>{job.category}</span>
          </div>
        </div>
        <div className="detail-actions">
          <Button
            disabled={tailoring}
            onClick={() => {
              setTailoring(true);
              void onTailorCv(job).finally(() => setTailoring(false));
            }}
          >
            {tailoring ? "Opening editor…" : "Tailor my CV"} <WandSparkles size={16} />
          </Button>
          {job.external && job.applyUrl ? (
            <a
              className="button button-secondary"
              href={job.applyUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                void apiRequest("/api/applications", { jobId: job.id, status: "Clicked Apply" }).catch(() => {});
              }}
            >
              Apply on {job.source} <ExternalLink size={15} />
            </a>
          ) : (
            <Button variant="secondary" onClick={() => setApplyStep("method")}>
              Apply now <ExternalLink size={15} />
            </Button>
          )}
          <button className={saved ? "detail-save saved" : "detail-save"} onClick={toggleSave}>
            <BookOpen size={15} /> {saved ? "Saved" : "Save job"}
          </button>
          <small>
            {job.external
              ? `Opens the original advert on ${job.source} and adds it to My Applications as Clicked Apply.`
              : "Direct application through a verified employer route."}
          </small>
        </div>
      </section>
      <section className="detail-grid">
        <article className="job-copy panel">
          <h2>About the role</h2>
          <p className="whitespace-pre-line">
            {job.description || "No detailed description was provided for this listing."}
          </p>
          {job.skills.length > 0 && (
            <>
              <h2>Key skills</h2>
              <ul>
                {job.skills.map((skill) => (
                  <li key={skill}>{skill}</li>
                ))}
              </ul>
            </>
          )}
        </article>
        <aside>
          <div className="match-card panel">
            <span>WHY THIS MATCHES</span>
            <button className="match-toggle" onClick={() => setShowMatch(!showMatch)}>
              <h2>
                {job.match === null
                  ? "Complete your profile to see match details"
                  : job.match >= 75
                    ? "Your profile aligns strongly"
                    : job.match >= 50
                      ? "Partial profile alignment"
                      : "Exploratory match"}
              </h2>
              <ChevronDown size={16} />
            </button>
            {showMatch && (
              <>
                {job.matchReasons.length > 0 ? (
                  job.matchReasons.map((reason) => (
                    <p key={reason.label}>
                      <CheckCircle2 size={16} />
                      <span>
                        <b>{reason.label}</b>
                        {reason.detail}
                      </span>
                    </p>
                  ))
                ) : (
                  <p>
                    <CheckCircle2 size={16} />
                    <span>
                      <b>Add skills and preferences</b>
                      Update your profile or CV so Arcway can explain how this role fits you.
                    </span>
                  </p>
                )}
                {job.matchGaps.length > 0 && (
                  <div className="gap">
                    <Lightbulb size={17} />
                    <span>
                      <b>Missing or unknown</b>
                      {job.matchGaps[0]}
                    </span>
                  </div>
                )}
                <small className="match-disclaimer">
                  Match information explains profile alignment. It does not guarantee suitability or
                  employment.
                </small>
              </>
            )}
          </div>
          <div className="facts panel">
            <h3>Opportunity details</h3>
            <p>
              <Clock3 size={16} />
              <span>
                Deadline<b>{job.deadline}</b>
              </span>
            </p>
            <p>
              <MapPin size={16} />
              <span>
                Location<b>{job.location}</b>
              </span>
            </p>
            <p>
              <ExternalLink size={16} />
              <span>
                Original source<b>{job.source}</b>
              </span>
            </p>
            <p>
              <CheckCircle2 size={16} />
              <span>
                Vacancy status<b>{job.status}</b>
              </span>
            </p>
            <p>
              <Clock3 size={16} />
              <span>
                Last checked<b>{job.lastChecked}</b>
              </span>
            </p>
          </div>
        </aside>
      </section>
      {applyStep !== "closed" && (
        <div className="modal-backdrop" role="presentation">
          <section className="application-modal" role="dialog" aria-modal="true">
            <button className="modal-close" onClick={() => setApplyStep("closed")}>
              <X size={18} />
            </button>
            {applyStep === "method" && (
              <>
                <span className="auth-kicker">
                  {job.external ? "EXTERNAL APPLICATION" : "DIRECT APPLICATION"}
                </span>
                <h2>{job.external ? "Continue on the original website?" : "Choose your CV"}</h2>
                <p>
                  {job.external
                    ? "Arcway will record the referral, but will not mark your application as submitted until you confirm it."
                    : "Review the CV that will be shared with this verified employer."}
                </p>
                {!job.external &&
                  (cvChoices === null ? (
                    <p>Loading your CVs…</p>
                  ) : cvChoices.length === 0 ? (
                    <div className="empty-state">
                      <h3>You need a CV first</h3>
                      <p>Create a CV, then come back to apply.</p>
                      <Button variant="secondary" onClick={() => go("cvs")}>
                        Go to my CVs
                      </Button>
                    </div>
                  ) : (
                    <label>
                      CV version
                      <select
                        value={chosenCvId ?? ""}
                        onChange={(event) => setChosenCvId(Number(event.target.value))}
                      >
                        {cvChoices.map((cv) => (
                          <option key={cv.id} value={cv.id}>
                            {cv.name} · v{cv.version}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                {applyError && <p className="form-error">{applyError}</p>}
                <Button
                  onClick={() => setApplyStep("review")}
                  disabled={!job.external && chosenCvId === null}
                >
                  {job.external ? "Continue to original vacancy" : "Review application"}
                  <ArrowRight size={16} />
                </Button>
              </>
            )}
            {applyStep === "review" && (
              <>
                <span className="auth-kicker">CONFIRMATION</span>
                <h2>{job.external ? "Did you complete your application?" : "Ready to submit?"}</h2>
                <p>
                  {job.external
                    ? "Only confirm after completing the employer’s external form."
                    : `You’re applying with ${cvChoices?.find((cv) => cv.id === chosenCvId)?.name ?? "your selected CV"}. Your profile remains unchanged.`}
                </p>
                <div className="modal-summary">
                  <b>{job.title}</b>
                  <span>{job.company}</span>
                  <small>{job.external ? "External referral" : "Direct application"}</small>
                </div>
                {applyError && <p className="form-error">{applyError}</p>}
                <Button onClick={submitApplication} disabled={submitting}>
                  {submitting ? "Submitting…" : job.external ? "Yes, I applied" : "Submit application"}
                </Button>
                <Button variant="quiet" onClick={() => setApplyStep("closed")}>
                  Not yet
                </Button>
              </>
            )}
            {applyStep === "success" && (
              <div className="modal-success">
                <CheckCircle2 size={36} />
                <h2>{job.external ? "Application recorded" : "Application submitted"}</h2>
                <p>
                  It has been added to your application tracker with the correct application method.
                </p>
                <Button onClick={() => go("applications")}>View applications</Button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

/** One CV version, as GET /api/cvs returns it (see server/src/cvs.ts). */
type CvItem = {
  id: number;
  name: string;
  target: string;
  kind: string;
  status: string;
  version: number;
  updated: string;
  /** The uploaded file this CV came from, or null if it was written in Arcway. */
  fileName: string | null;
};

type CvExperienceEntry = { role: string; employer: string; start: string; end: string; description: string };
type CvEducationEntry = { qualification: string; institution: string; year: string };
type CvCustomSection = { title: string; content: string };

/** What a CV says, as the editor edits it. Mirrors CvContent in server/src/cvs.ts. */
type CvContentData = {
  template: "Editorial clean" | "Modern minimal";
  personal: { fullName: string; headline: string; location: string; email: string; website: string };
  summary: string;
  experience: CvExperienceEntry[];
  education: CvEducationEntry[];
  skills: string[];
  customSections?: CvCustomSection[];
};

/** A CV with its content, as GET /api/cvs/:id returns it. */
type CvDetailItem = CvItem & { content: CvContentData };

const CV_SECTIONS = ["Personal details", "Professional summary", "Work experience", "Education", "Skills"];
const CV_LIMITS = { experience: 20, education: 10, skills: 40 };

function emptyCvContent(): CvContentData {
  return {
    template: "Editorial clean",
    personal: { fullName: "", headline: "", location: "", email: "", website: "" },
    summary: "",
    experience: [],
    education: [],
    skills: [],
  };
}

/** Sends a PDF or DOCX to the server, which keeps it as one of the professional's CVs. */
async function uploadCvFile(file: File): Promise<void> {
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose a PDF or DOCX smaller than 5 MB.");
  const lowerName = file.name.toLowerCase();
  const type =
    file.type ||
    (lowerName.endsWith(".pdf")
      ? "application/pdf"
      : lowerName.endsWith(".docx")
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "");
  const response = await fetch("/api/cvs/uploads", {
    method: "POST",
    headers: { "content-type": type, "x-file-name": encodeURIComponent(file.name) },
    body: file,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "The file could not be uploaded.");
  }
}

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** A read-only CV page body: header, summary, experience, education and skills. */
function CvPaperBody({ content }: { content: CvContentData }) {
  const personal = content.personal;
  const contactLine = [personal.location, personal.email, personal.website].filter(Boolean).join(" · ");
  return (
    <>
      <header>
        <h1>{(personal.fullName || "Your name").toUpperCase()}</h1>
        {personal.headline && <p>{personal.headline.toUpperCase()}</p>}
        {contactLine && <span>{contactLine}</span>}
      </header>
      {content.summary && (
        <section className="paper-section">
          <h2>PROFILE</h2>
          <p className="whitespace-pre-line">{content.summary}</p>
        </section>
      )}
      {content.experience.length > 0 && (
        <section className="paper-section">
          <h2>EXPERIENCE</h2>
          {content.experience.map((item, i) => (
            <div className="paper-role" key={i}>
              <div>
                <h3>{item.role}</h3>
                <b>{item.employer}</b>
              </div>
              <span>{[item.start, item.end].filter(Boolean).join(" — ").toUpperCase()}</span>
              {item.description && <p className="whitespace-pre-line">{item.description}</p>}
            </div>
          ))}
        </section>
      )}
      {(content.education.length > 0 || content.skills.length > 0) && (
        <section className="paper-section columns">
          {content.education.length > 0 && (
            <div>
              <h2>EDUCATION</h2>
              {content.education.map((item, i) => (
                <div key={i}>
                  <h3>{item.qualification}</h3>
                  <p>{[item.institution, item.year].filter(Boolean).join(" · ")}</p>
                </div>
              ))}
            </div>
          )}
          {content.skills.length > 0 && (
            <div>
              <h2>SKILLS</h2>
              <p>{content.skills.filter(Boolean).join(" · ")}</p>
            </div>
          )}
        </section>
      )}
      {(content.customSections ?? []).map((sec, i) => (
        <section className="paper-section" key={i}>
          <h2>{(sec.title || "ADDITIONAL").toUpperCase()}</h2>
          {sec.content && <p className="paper-body-copy whitespace-pre-line">{sec.content}</p>}
        </section>
      ))}
    </>
  );
}

function Cvs({ openCv }: { openCv: (id: number) => void }) {
  const [cvItems, setCvItems] = useState<CvItem[] | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadState, setUploadState] = useState<"idle" | "processing" | "success">("idle");
  const [preview, setPreview] = useState<CvDetailItem | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Loads the CV versions saved for this account.
  const loadCvs = async () => {
    try {
      const { cvs } = await apiRequest<{ cvs: CvItem[] }>("/api/cvs");
      setCvItems(cvs);
      setError("");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  useEffect(() => {
    void loadCvs();
  }, []);

  // Keeps the chosen file as a CV, then shows it in the list.
  const uploadFile = async (file: File) => {
    setUploadState("processing");
    setCreateError("");
    try {
      await uploadCvFile(file);
      await loadCvs();
      setUploadState("success");
    } catch (caught) {
      setCreateError(errorMessage(caught));
      setUploadState("idle");
    }
  };

  const closeUpload = () => {
    setUploadOpen(false);
    setUploadState("idle");
  };

  // Fetches a CV with its content, for the preview and for copying.
  const loadCv = async (id: number) => {
    const { cv } = await apiRequest<{ cv: CvDetailItem }>(`/api/cvs/${id}`);
    return cv;
  };

  const openPreview = async (id: number) => {
    setCreateError("");
    try {
      setPreview(await loadCv(id));
    } catch (caught) {
      setCreateError(errorMessage(caught));
    }
  };

  // Saves a new CV with the same name, target and content, marked as a copy.
  const duplicateCv = async (id: number) => {
    setBusyId(id);
    setCreateError("");
    try {
      const original = await loadCv(id);
      await apiRequest("/api/cvs", {
        name: `${original.name} copy`.slice(0, 120),
        target: original.target,
        content: original.content,
      });
      await loadCvs();
    } catch (caught) {
      setCreateError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const renameCv = async (cv: CvItem) => {
    const name = window.prompt("Rename CV", cv.name)?.trim();
    if (!name || name === cv.name) return;
    setBusyId(cv.id);
    setCreateError("");
    try {
      await apiRequest(`/api/cvs/${cv.id}`, { name: name.slice(0, 120) }, "PUT");
      await loadCvs();
    } catch (caught) {
      setCreateError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  const deleteCv = async (cv: CvItem) => {
    if (!window.confirm(`Delete "${cv.name}"? This cannot be undone.`)) return;
    setBusyId(cv.id);
    setCreateError("");
    try {
      await apiRequest(`/api/cvs/${cv.id}`, undefined, "DELETE");
      if (preview?.id === cv.id) setPreview(null);
      await loadCvs();
    } catch (caught) {
      setCreateError(errorMessage(caught));
    } finally {
      setBusyId(null);
    }
  };

  // Saves a new CV pre-filled from the user's account and profile, then opens it in the editor.
  const createCv = async () => {
    setCreating(true);
    setCreateError("");
    try {
      const { cv } = await apiRequest<{ cv: CvDetailItem }>("/api/cvs", {
        name: "Untitled CV",
        target: "",
      });
      openCv(cv.id);
    } catch (caught) {
      setCreateError(errorMessage(caught));
      setCreating(false);
    }
  };

  return (
    <main className="app-page">
      <PageHeader
        eyebrow="MY CVS"
        title="Your story, ready for every role."
        copy="Create focused CV versions without changing your professional profile."
        action={
          <div className="header-buttons">
            <Button variant="secondary" onClick={() => setUploadOpen(true)}>
              <Upload size={16} /> Upload CV
            </Button>
            <Button onClick={createCv} disabled={creating}>
              <Plus size={16} /> {creating ? "Creating…" : "Create CV"}
            </Button>
          </div>
        }
      />
      <div className="notice">
        <ShieldCheck size={18} />
        <span>
          <b>Your profile and CVs stay separate.</b> Editing or tailoring a CV never overwrites your
          professional profile or another CV version.
        </span>
      </div>
      {createError && <p className="form-error">{createError}</p>}
      {error && (
        <div className="empty-state">
          <h3>Your CVs could not be loaded</h3>
          <p>{error}</p>
        </div>
      )}
      {!error && cvItems === null && <p>Loading your CVs…</p>}
      {cvItems !== null && (
        <section className="cv-grid">
          {cvItems.map((cv, i) => (
            <article className="cv-card" key={cv.id}>
              <button className={`cv-preview style-${i % 3}`} onClick={() => void openPreview(cv.id)}>
                <div>
                  <b>{cv.name.toUpperCase()}</b>
                  <small>{cv.target.toUpperCase()}</small>
                  <span />
                  <span />
                  <span />
                  <i />
                  <i />
                </div>
              </button>
              <div className="cv-card-copy">
                <div className="cv-card-badges">
                  <span>{cv.kind}</span>
                  <span>{cv.status}</span>
                </div>
                <h3>{cv.name}</h3>
                <p>
                  {cv.target || "No target role"} · v{cv.version} · Updated {formatUpdated(cv.updated)}
                </p>
                <div>
                  <Button variant="secondary" onClick={() => openCv(cv.id)}>
                    <FilePenLine size={15} /> Edit
                  </Button>
                  <button title="Preview" onClick={() => void openPreview(cv.id)}>
                    <Eye size={17} />
                  </button>
                  <button
                    title="Duplicate"
                    disabled={busyId === cv.id}
                    onClick={() => void duplicateCv(cv.id)}
                  >
                    <Plus size={17} />
                  </button>
                  <button title="Rename" disabled={busyId === cv.id} onClick={() => void renameCv(cv)}>
                    <FilePenLine size={17} />
                  </button>
                  {cv.fileName && (
                    <a title="Download original" href={`/api/cvs/${cv.id}/file`}>
                      <Download size={17} />
                    </a>
                  )}
                  <button
                    title="Delete"
                    disabled={busyId === cv.id}
                    onClick={() => void deleteCv(cv)}
                  >
                    <X size={17} />
                  </button>
                </div>
              </div>
            </article>
          ))}
          <button className="new-cv-card" onClick={createCv} disabled={creating}>
            <span>
              <Plus size={22} />
            </span>
            <strong>Create a new CV</strong>
            <small>Start from your profile or a clean template</small>
          </button>
        </section>
      )}
      {uploadOpen && (
        <div className="modal-backdrop">
          <section className="application-modal" role="dialog" aria-modal="true">
            <button className="modal-close" onClick={closeUpload} aria-label="Close">
              <X size={18} />
            </button>
            <span className="auth-kicker">UPLOAD A CV</span>
            <h2>{uploadState === "success" ? "CV saved to your CVs." : "Import an existing CV."}</h2>
            <p>
              Arcway reads your PDF or DOCX into editable sections so you can review and improve your
              original CV.
            </p>
            {createError && <p className="form-error">{createError}</p>}
            {uploadState === "success" ? (
              <>
                <div className="onboard-state success">
                  <CheckCircle2 size={18} /> Your file is saved. You can download it from its CV card.
                </div>
                <Button onClick={closeUpload}>Back to my CVs</Button>
              </>
            ) : (
              <label className={`upload-zone ${uploadState}`}>
                <Upload size={24} />
                <strong>{uploadState === "processing" ? "Uploading your CV…" : "Select a file"}</strong>
                <small>PDF or DOCX · Maximum 5 MB</small>
                {uploadState === "processing" && (
                  <span className="upload-progress">
                    <i />
                  </span>
                )}
                <input
                  type="file"
                  accept=".pdf,.docx"
                  disabled={uploadState === "processing"}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void uploadFile(file);
                  }}
                />
              </label>
            )}
          </section>
        </div>
      )}
      {preview !== null && (
        <div className="modal-backdrop">
          <section className="cv-preview-modal" role="dialog" aria-modal="true">
            <button className="modal-close" onClick={() => setPreview(null)} aria-label="Close">
              <X size={18} />
            </button>
            <div
              className={
                preview.content.template === "Modern minimal"
                  ? "cv-paper template-modern"
                  : "cv-paper template-editorial"
              }
            >
              <CvPaperBody content={preview.content} />
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

type CvSaveState = "saved" | "unsaved" | "saving" | "error";

type CvAiSuggestion = {
  id: string;
  task: string;
  section: string;
  roleIndex: number;
  label: string;
  headline: string;
  rationale: string;
  suggestedText: string;
  suggestedSkills: string[];
};

function Editor({
  go,
  cvId,
  account,
  jobs,
  initialJobId = null,
}: {
  go: (page: Page) => void;
  cvId: number | null;
  account: AccountUser | null;
  jobs: Job[];
  initialJobId?: number | null;
}) {
  const [cv, setCv] = useState<CvDetailItem | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [draft, setDraft] = useState<CvContentData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveState, setSaveState] = useState<CvSaveState>("saved");
  // Zoom for the page preview only. It does not change the saved CV.
  const [zoom, setZoom] = useState(90);
  const [saveError, setSaveError] = useState("");
  const [previewMode, setPreviewMode] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [aiOpen, setAiOpen] = useState(true);
  const [activeSection, setActiveSection] = useState(1);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiSuggestions, setAiSuggestions] = useState<CvAiSuggestion[]>([]);
  const [aiReviewed, setAiReviewed] = useState(false);
  const [selectedJobId, setSelectedJobId] = useState<string>(() => (initialJobId ? String(initialJobId) : ""));
  const [customJobTitle, setCustomJobTitle] = useState("");
  useEffect(() => {
    if (initialJobId) setSelectedJobId(String(initialJobId));
  }, [initialJobId]);
  // Counts edits, so a save that finishes after newer edits does not mark them as saved.
  const editsRef = useRef(0);

  // Load the CV the person opened from the list, and pre-fill any missing stable personal details from their profile.
  useEffect(() => {
    if (cvId === null) return;
    let active = true;
    void (async () => {
      try {
        const [{ cv: loaded }, onboarding] = await Promise.all([
          apiRequest<{ cv: CvDetailItem }>(`/api/cvs/${cvId}`),
          apiRequest<ProfileResponse>("/api/onboarding").catch(() => null),
        ]);
        if (!active) return;
        const p = loaded.content.personal;
        const fallbackName = onboarding?.user.fullName || account?.fullName || "";
        const fallbackEmail = onboarding?.user.email || account?.email || "";
        const fallbackLocation = onboarding ? answerText(onboarding.data.location) : "";
        const fallbackHeadline = onboarding ? answerText(onboarding.data.profession) : "";
        const mergedPersonal = {
          fullName: p.fullName || fallbackName,
          email: p.email || fallbackEmail,
          location: p.location || fallbackLocation,
          headline: p.headline || fallbackHeadline,
          website: p.website,
        };
        const prefilled =
          mergedPersonal.fullName !== p.fullName ||
          mergedPersonal.email !== p.email ||
          mergedPersonal.location !== p.location ||
          mergedPersonal.headline !== p.headline;

        setCv(loaded);
        setName(loaded.name);
        setTarget(loaded.target || fallbackHeadline);
        setDraft({ ...loaded.content, personal: mergedPersonal });
        setSaveState(prefilled ? "unsaved" : "saved");
      } catch (caught) {
        if (active) setLoadError(errorMessage(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, [cvId, account?.fullName, account?.email]);

  const extractOriginal = async () => {
    if (!cv) return;
    setExtracting(true);
    setExtractError("");
    try {
      const { cv: updated } = await apiRequest<{ cv: CvDetailItem }>(`/api/cvs/${cv.id}/extract`, {});
      setCv(updated);
      setTarget(updated.target || target);
      setDraft(updated.content);
      setSaveState("saved");
    } catch (caught) {
      setExtractError(errorMessage(caught));
    } finally {
      setExtracting(false);
    }
  };

  const applyOneToDraft = (current: CvContentData, item: CvAiSuggestion): CvContentData => {
    const sec = item.section;
    if (sec === "Personal details") {
      return { ...current, personal: { ...current.personal, headline: item.suggestedText.slice(0, 120) } };
    }
    if (sec === "Professional summary") {
      return { ...current, summary: item.suggestedText.slice(0, 2000) };
    }
    if (sec === "Work experience") {
      if (current.experience.length > 0) {
        const safeIdx = Math.min(item.roleIndex ?? 0, current.experience.length - 1);
        return {
          ...current,
          experience: patchAt(current.experience, safeIdx, { description: item.suggestedText.slice(0, 2000) }),
        };
      }
      return {
        ...current,
        experience: [
          {
            role: target || current.personal.headline || "Experience",
            employer: "",
            start: "",
            end: "",
            description: item.suggestedText.slice(0, 2000),
          },
        ],
      };
    }
    if (sec === "Education") {
      const qual = item.suggestedText.slice(0, 120);
      if (current.education.length > 0) {
        return { ...current, education: patchEducation(current.education, 0, { qualification: qual }) };
      }
      return { ...current, education: [{ qualification: qual, institution: "", year: "" }] };
    }
    if (sec === "Skills") {
      const nextSkills =
        item.suggestedSkills.length > 0
          ? item.suggestedSkills
          : item.suggestedText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean);
      return { ...current, skills: nextSkills.slice(0, CV_LIMITS.skills) };
    }
    return current;
  };

  const requestSuggestion = async (task: string) => {
    if (!draft) return;
    setAiLoading(true);
    setAiError("");
    setAiReviewed(false);
    try {
      const payload: Record<string, unknown> = {
        task,
        target,
        content: draft,
      };
      if (selectedJobId && selectedJobId !== "custom") {
        payload.jobId = Number(selectedJobId);
      } else if (selectedJobId === "custom" && customJobTitle.trim()) {
        payload.jobTitle = customJobTitle.trim();
      }
      const { suggestions } = await apiRequest<{ suggestions: CvAiSuggestion[] }>("/api/cvs/suggest", payload);
      setAiSuggestions(suggestions);
    } catch (caught) {
      setAiError(errorMessage(caught));
    } finally {
      setAiLoading(false);
    }
  };

  const applySuggestion = (item: CvAiSuggestion) => {
    if (!draft) return;
    edit((current) => applyOneToDraft(current, item));
    setAiSuggestions((current) => {
      const next = current.filter((s) => s.id !== item.id);
      if (next.length === 0) setAiReviewed(true);
      return next;
    });
  };

  const dismissSuggestion = (id: string) => {
    setAiSuggestions((current) => {
      const next = current.filter((s) => s.id !== id);
      if (next.length === 0) setAiReviewed(true);
      return next;
    });
  };

  const applyAllSuggestions = () => {
    if (!draft || aiSuggestions.length === 0) return;
    const batch = [...aiSuggestions];
    edit((current) => batch.reduce((acc, item) => applyOneToDraft(acc, item), current));
    setAiSuggestions([]);
    setAiReviewed(true);
  };

  // Saves the whole CV: its name, target role and content.
  const saveNow = async () => {
    if (cv === null || draft === null) return;
    const version = editsRef.current;
    setSaveState("saving");
    setSaveError("");
    try {
      await apiRequest(`/api/cvs/${cv.id}`, { name, target, content: draft }, "PUT");
      setSaveState(version === editsRef.current ? "saved" : "unsaved");
    } catch (caught) {
      setSaveState("error");
      setSaveError(errorMessage(caught));
    }
  };

  // Autosave: a short pause after the last change, then save.
  useEffect(() => {
    if (saveState !== "unsaved") return;
    const timer = window.setTimeout(() => void saveNow(), 800);
    return () => window.clearTimeout(timer);
  }, [saveState, name, target, draft]);

  // Every change goes through here, so the editor knows it needs saving.
  const edit = (change: (current: CvContentData) => CvContentData) => {
    editsRef.current += 1;
    setDraft((current) => (current ? change(current) : current));
    setSaveState("unsaved");
  };

  const exportPdf = async () => {
    if (saveState === "unsaved") {
      await saveNow();
    }
    const previousTitle = document.title;
    document.title = (name || "Arcway CV").trim();
    setPrinting(true);
    const cleanup = () => {
      document.title = previousTitle;
      setPrinting(false);
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    // Give React one frame to render the clean read-only CV before opening the print/PDF dialog.
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  if (cvId === null) {
    return (
      <main className="app-page">
        <div className="empty-state">
          <h3>Choose a CV to edit</h3>
          <p>Open one from your CVs, or create a new one.</p>
          <Button onClick={() => go("cvs")}>Go to my CVs</Button>
        </div>
      </main>
    );
  }
  if (loadError) {
    return (
      <main className="app-page">
        <div className="empty-state">
          <h3>This CV could not be opened</h3>
          <p>{loadError}</p>
          <Button onClick={() => go("cvs")}>Back to my CVs</Button>
        </div>
      </main>
    );
  }
  if (cv === null || draft === null) {
    return (
      <main className="app-page">
        <p>Loading your CV…</p>
      </main>
    );
  }

  const personal = draft.personal;
  const contactLine = [personal.location, personal.email, personal.website].filter(Boolean).join(" · ");
  const statusText =
    saveState === "saving"
      ? "Saving changes…"
      : saveState === "unsaved"
        ? "Unsaved changes"
        : saveState === "error"
          ? `Not saved: ${saveError}`
          : "All changes saved";

  const readOnly = previewMode || printing;
  const paperClass =
    draft.template === "Modern minimal"
      ? "cv-paper template-modern"
      : "cv-paper template-editorial";

  return (
    <main className="editor-page">
      <header className="editor-top">
        <button onClick={() => go("cvs")} aria-label="Back to my CVs">
          <ArrowLeft size={18} />
        </button>
        <div>
          <strong>{name || "Untitled CV"}</strong>
          <span>
            <i /> {statusText}
          </span>
        </div>
        <div>
          <button onClick={() => setPreviewMode(!previewMode)}>
            <Eye size={17} /> {previewMode ? "Exit preview" : "Preview"}
          </button>
          <button onClick={saveNow} disabled={saveState === "saving" || saveState === "saved"}>
            <Check size={17} /> Save
          </button>
          <button onClick={() => void exportPdf()} title="Export as PDF">
            <Download size={17} /> Export
          </button>
        </div>
      </header>
      <div className={readOnly ? "editor-layout preview-mode" : "editor-layout"}>
        <aside className="editor-structure">
          <div>
            <span>CV CONTENT</span>
            <button
              disabled={(draft.customSections ?? []).length >= 8}
              onClick={() => {
                const title = window.prompt("Section title (e.g. Projects, Certifications, Languages)")?.trim();
                if (!title) return;
                const nextIndex = CV_SECTIONS.length + (draft.customSections ?? []).length;
                edit((c) => ({
                  ...c,
                  customSections: [...(c.customSections ?? []), { title: title.slice(0, 80), content: "" }],
                }));
                setActiveSection(nextIndex);
              }}
            >
              <Plus size={16} /> Add section
            </button>
          </div>
          {CV_SECTIONS.map((section, i) => (
            <button
              className={i === activeSection ? "selected" : ""}
              key={section}
              onClick={() => setActiveSection(i)}
            >
              <span>{i + 1}</span>
              {section}
              <MoreHorizontal size={15} />
            </button>
          ))}
          {(draft.customSections ?? []).map((sec, idx) => {
            const sectionIndex = CV_SECTIONS.length + idx;
            return (
              <button
                className={sectionIndex === activeSection ? "selected" : ""}
                key={`custom-${idx}`}
                onClick={() => setActiveSection(sectionIndex)}
              >
                <span>{sectionIndex + 1}</span>
                {sec.title || "Custom section"}
                <MoreHorizontal size={15} />
              </button>
            );
          })}
          <div className="template-choice">
            <span>TEMPLATE</span>
            <button
              onClick={() =>
                edit((current) => ({
                  ...current,
                  template: current.template === "Editorial clean" ? "Modern minimal" : "Editorial clean",
                }))
              }
            >
              {draft.template} <ChevronDown size={14} />
            </button>
          </div>
        </aside>

        <section className="paper-wrap">
          {cv.fileName && (
            <div className="notice">
              <FileText size={18} />
              <span>
                <b>This CV came from an uploaded file ({cv.fileName}).</b>{" "}
                <button
                  type="button"
                  className="underline font-semibold"
                  disabled={extracting}
                  onClick={() => void extractOriginal()}
                >
                  {extracting ? "Reading original file…" : "Load original content into editor"}
                </button>{" "}
                ·{" "}
                <a href={`/api/cvs/${cv.id}/file?view=1`} target="_blank" rel="noopener noreferrer">
                  View original <ExternalLink size={13} />
                </a>
                {extractError && <span className="block text-red-700 mt-1">{extractError}</span>}
              </span>
            </div>
          )}
          <div className="paper-toolbar">
            <button type="button" onClick={() => setZoom((z) => Math.max(50, z - 10))} aria-label="Zoom out">
              –
            </button>
            <span>{zoom}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(150, z + 10))} aria-label="Zoom in">
              +
            </button>
            <span className="autosave">
              {saveState === "saved" && <Check size={14} />}
              {saveState === "saved" ? "Autosaved" : statusText}
            </span>
          </div>
          <article className={paperClass} style={{ zoom: printing ? 1 : zoom / 100 }}>
            <header
              className={activeSection === 0 && !readOnly ? "paper-header-active" : undefined}
              onClick={() => !readOnly && setActiveSection(0)}
            >
              {activeSection === 0 && !readOnly ? (
                <div className="paper-inline-grid">
                  <span className="editing-label">EDITING</span>
                  <input
                    className="paper-inline-title"
                    value={personal.fullName}
                    maxLength={120}
                    placeholder="YOUR NAME"
                    aria-label="Full name"
                    onChange={(event) =>
                      edit((c) => ({ ...c, personal: { ...c.personal, fullName: event.target.value } }))
                    }
                  />
                  <input
                    className="paper-inline-sub"
                    value={personal.headline}
                    maxLength={120}
                    placeholder="HEADLINE OR ROLE"
                    aria-label="Headline"
                    onChange={(event) =>
                      edit((c) => ({ ...c, personal: { ...c.personal, headline: event.target.value } }))
                    }
                  />
                  <div className="paper-inline-row">
                    <input
                      className="paper-inline-meta"
                      value={personal.location}
                      maxLength={120}
                      placeholder="Location"
                      aria-label="Location"
                      onChange={(event) =>
                        edit((c) => ({ ...c, personal: { ...c.personal, location: event.target.value } }))
                      }
                    />
                    <input
                      className="paper-inline-meta"
                      value={personal.email}
                      maxLength={120}
                      placeholder="Email"
                      aria-label="Email"
                      onChange={(event) =>
                        edit((c) => ({ ...c, personal: { ...c.personal, email: event.target.value } }))
                      }
                    />
                    <input
                      className="paper-inline-meta"
                      value={personal.website}
                      maxLength={200}
                      placeholder="Website or portfolio"
                      aria-label="Website or portfolio"
                      onChange={(event) =>
                        edit((c) => ({ ...c, personal: { ...c.personal, website: event.target.value } }))
                      }
                    />
                  </div>
                  <div className="paper-inline-row">
                    <input
                      className="paper-inline-meta"
                      value={name}
                      maxLength={120}
                      placeholder="CV name"
                      aria-label="CV name"
                      onChange={(event) => {
                        setName(event.target.value);
                        editsRef.current += 1;
                        setSaveState("unsaved");
                      }}
                    />
                    <input
                      className="paper-inline-meta"
                      value={target}
                      maxLength={120}
                      placeholder="Target role for this CV"
                      aria-label="Target role for this CV"
                      onChange={(event) => {
                        setTarget(event.target.value);
                        editsRef.current += 1;
                        setSaveState("unsaved");
                      }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <h1>{(personal.fullName || "Your name").toUpperCase()}</h1>
                  <p>{(personal.headline || target || "Add your headline").toUpperCase()}</p>
                  <span>{contactLine || "Add location, email and portfolio"}</span>
                </>
              )}
            </header>

            <section
              className={activeSection === 1 && !readOnly ? "paper-section active" : "paper-section"}
              onClick={() => !readOnly && setActiveSection(1)}
            >
              <h2>PROFILE</h2>
              {activeSection === 1 && !readOnly ? (
                <>
                  <textarea
                    value={draft.summary}
                    maxLength={2000}
                    placeholder="Write a short professional summary…"
                    onChange={(event) => edit((c) => ({ ...c, summary: event.target.value }))}
                  />
                  <span className="editing-label">EDITING</span>
                </>
              ) : (
                <p className="paper-body-copy whitespace-pre-line">
                  {draft.summary || "Click to add your professional summary."}
                </p>
              )}
            </section>

            <section
              className={activeSection === 2 && !readOnly ? "paper-section active" : "paper-section"}
              onClick={() => !readOnly && setActiveSection(2)}
            >
              <h2>EXPERIENCE</h2>
              {activeSection === 2 && !readOnly && <span className="editing-label">EDITING</span>}
              {draft.experience.length === 0 && activeSection !== 2 && (
                <div className="paper-role">
                  <div>
                    <h3>No roles added yet</h3>
                    <b>Click to add your work experience</b>
                  </div>
                </div>
              )}
              {draft.experience.map((item, i) =>
                activeSection === 2 && !readOnly ? (
                  <div className="paper-role paper-role-edit" key={i}>
                    <div className="paper-inline-grid">
                      <div className="paper-inline-row">
                        <input
                          className="paper-inline-meta"
                          value={item.role}
                          maxLength={120}
                          placeholder="Role title"
                          onChange={(event) =>
                            edit((c) => ({ ...c, experience: patchAt(c.experience, i, { role: event.target.value }) }))
                          }
                        />
                        <input
                          className="paper-inline-meta"
                          value={item.employer}
                          maxLength={120}
                          placeholder="Employer"
                          onChange={(event) =>
                            edit((c) => ({
                              ...c,
                              experience: patchAt(c.experience, i, { employer: event.target.value }),
                            }))
                          }
                        />
                      </div>
                      <div className="paper-inline-row">
                        <input
                          className="paper-inline-meta"
                          value={item.start}
                          maxLength={20}
                          placeholder="Start (e.g. 2022)"
                          onChange={(event) =>
                            edit((c) => ({ ...c, experience: patchAt(c.experience, i, { start: event.target.value }) }))
                          }
                        />
                        <input
                          className="paper-inline-meta"
                          value={item.end}
                          maxLength={20}
                          placeholder="End (e.g. Present)"
                          onChange={(event) =>
                            edit((c) => ({ ...c, experience: patchAt(c.experience, i, { end: event.target.value }) }))
                          }
                        />
                      </div>
                      <textarea
                        value={item.description}
                        maxLength={2000}
                        placeholder="Describe what you delivered in this role…"
                        onChange={(event) =>
                          edit((c) => ({
                            ...c,
                            experience: patchAt(c.experience, i, { description: event.target.value }),
                          }))
                        }
                      />
                      <div className="flex items-center gap-3">
                        {i > 0 && (
                          <button
                            type="button"
                            className="paper-inline-link"
                            onClick={() =>
                              edit((c) => {
                                const next = [...c.experience];
                                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                                return { ...c, experience: next };
                              })
                            }
                          >
                            Move up
                          </button>
                        )}
                        {i < draft.experience.length - 1 && (
                          <button
                            type="button"
                            className="paper-inline-link"
                            onClick={() =>
                              edit((c) => {
                                const next = [...c.experience];
                                [next[i], next[i + 1]] = [next[i + 1], next[i]];
                                return { ...c, experience: next };
                              })
                            }
                          >
                            Move down
                          </button>
                        )}
                        <button
                          type="button"
                          className="paper-inline-link"
                          onClick={() => edit((c) => ({ ...c, experience: c.experience.filter((_, n) => n !== i) }))}
                        >
                          Remove role
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="paper-role" key={i}>
                    <div>
                      <h3>{item.role || "Untitled role"}</h3>
                      <b>{item.employer}</b>
                    </div>
                    <span>{[item.start, item.end].filter(Boolean).join(" — ").toUpperCase()}</span>
                    {item.description && <p className="whitespace-pre-line">{item.description}</p>}
                  </div>
                ),
              )}
              {activeSection === 2 && !readOnly && draft.experience.length < CV_LIMITS.experience && (
                <button
                  type="button"
                  className="paper-inline-add"
                  onClick={() =>
                    edit((c) => ({
                      ...c,
                      experience: [
                        ...c.experience,
                        { role: "", employer: "", start: "", end: "", description: "" },
                      ],
                    }))
                  }
                >
                  <Plus size={12} /> Add a role
                </button>
              )}
            </section>

            <section className="paper-section columns">
              <div
                className={activeSection === 3 && !readOnly ? "paper-col-active" : undefined}
                onClick={() => !readOnly && setActiveSection(3)}
              >
                <h2>EDUCATION</h2>
                {activeSection === 3 && !readOnly ? (
                  <div className="paper-inline-grid">
                    {draft.education.map((item, i) => (
                      <div className="paper-inline-card" key={i}>
                        <input
                          className="paper-inline-meta"
                          value={item.qualification}
                          maxLength={120}
                          placeholder="Qualification"
                          onChange={(event) =>
                            edit((c) => ({
                              ...c,
                              education: patchEducation(c.education, i, { qualification: event.target.value }),
                            }))
                          }
                        />
                        <div className="paper-inline-row">
                          <input
                            className="paper-inline-meta"
                            value={item.institution}
                            maxLength={120}
                            placeholder="Institution"
                            onChange={(event) =>
                              edit((c) => ({
                                ...c,
                                education: patchEducation(c.education, i, { institution: event.target.value }),
                              }))
                            }
                          />
                          <input
                            className="paper-inline-meta"
                            value={item.year}
                            maxLength={20}
                            placeholder="Year"
                            onChange={(event) =>
                              edit((c) => ({
                                ...c,
                                education: patchEducation(c.education, i, { year: event.target.value }),
                              }))
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="paper-inline-link"
                          onClick={() => edit((c) => ({ ...c, education: c.education.filter((_, n) => n !== i) }))}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    {draft.education.length < CV_LIMITS.education && (
                      <button
                        type="button"
                        className="paper-inline-add"
                        onClick={() =>
                          edit((c) => ({
                            ...c,
                            education: [...c.education, { qualification: "", institution: "", year: "" }],
                          }))
                        }
                      >
                        <Plus size={12} /> Add qualification
                      </button>
                    )}
                  </div>
                ) : draft.education.length > 0 ? (
                  draft.education.map((item, i) => (
                    <div key={i}>
                      <h3>{item.qualification || "Qualification"}</h3>
                      <p>{[item.institution, item.year].filter(Boolean).join(" · ")}</p>
                    </div>
                  ))
                ) : (
                  <p>Click to add your education.</p>
                )}
              </div>

              <div
                className={activeSection === 4 && !readOnly ? "paper-col-active" : undefined}
                onClick={() => !readOnly && setActiveSection(4)}
              >
                <h2>SKILLS</h2>
                {activeSection === 4 && !readOnly ? (
                  <textarea
                    value={draft.skills.join(", ")}
                    maxLength={1600}
                    placeholder="Product design, UX research, Figma…"
                    onChange={(event) =>
                      edit((c) => ({
                        ...c,
                        skills: event.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .slice(0, CV_LIMITS.skills),
                      }))
                    }
                  />
                ) : (
                  <p>{draft.skills.filter(Boolean).join(" · ") || "Click to add your skills."}</p>
                )}
              </div>
            </section>

            {(draft.customSections ?? []).map((sec, idx) => {
              const sectionIndex = CV_SECTIONS.length + idx;
              const isEditing = activeSection === sectionIndex && !readOnly;
              return (
                <section
                  key={`custom-paper-${idx}`}
                  className={isEditing ? "paper-section active" : "paper-section"}
                  onClick={() => !readOnly && setActiveSection(sectionIndex)}
                >
                  <h2>{(sec.title || "CUSTOM SECTION").toUpperCase()}</h2>
                  {isEditing ? (
                    <div className="paper-inline-grid">
                      <span className="editing-label">EDITING</span>
                      <input
                        className="paper-inline-meta"
                        value={sec.title}
                        maxLength={80}
                        placeholder="Section title"
                        onChange={(event) =>
                          edit((c) => ({
                            ...c,
                            customSections: (c.customSections ?? []).map((s, n) =>
                              n === idx ? { ...s, title: event.target.value } : s,
                            ),
                          }))
                        }
                      />
                      <textarea
                        value={sec.content}
                        maxLength={2000}
                        placeholder="Add projects, certifications, languages, or references…"
                        onChange={(event) =>
                          edit((c) => ({
                            ...c,
                            customSections: (c.customSections ?? []).map((s, n) =>
                              n === idx ? { ...s, content: event.target.value } : s,
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="paper-inline-link"
                        onClick={() => {
                          edit((c) => ({
                            ...c,
                            customSections: (c.customSections ?? []).filter((_, n) => n !== idx),
                          }));
                          setActiveSection(1);
                        }}
                      >
                        Remove section
                      </button>
                    </div>
                  ) : (
                    <p className="paper-body-copy whitespace-pre-line">
                      {sec.content || "Click to edit this section."}
                    </p>
                  )}
                </section>
              );
            })}
          </article>
        </section>

        {aiOpen ? (
          <aside className="ai-panel">
            <div className="ai-head">
              <span>
                <WandSparkles size={18} /> Writing assistant
              </span>
              <button onClick={() => setAiOpen(false)} aria-label="Collapse assistant">
                <X size={16} />
              </button>
            </div>
            <div className="ai-context">
              <span>WORKING ON</span>
              <strong>Entire CV · all sections</strong>
              <p>Suggestions cover your headline, summary, experience, education and skills using only your real details.</p>
            </div>
            <div className="ai-job-picker">
              <label>
                <span>MATCH TO A JOB (OPTIONAL)</span>
                <select
                  value={selectedJobId}
                  onChange={(event) => setSelectedJobId(event.target.value)}
                >
                  <option value="">General improvement</option>
                  {jobs.map((job) => (
                    <option key={job.id} value={String(job.id)}>
                      {job.title} · {job.company}
                    </option>
                  ))}
                  <option value="custom">Custom job title…</option>
                </select>
              </label>
              {selectedJobId === "custom" && (
                <input
                  value={customJobTitle}
                  maxLength={120}
                  placeholder="e.g. Senior Frontend Engineer"
                  onChange={(event) => setCustomJobTitle(event.target.value)}
                />
              )}
            </div>
            {aiError && (
              <p className="form-error" role="alert">
                {aiError}
              </p>
            )}
            {aiLoading ? (
              <div className="suggestion-card">
                <span>
                  <Sparkles size={14} /> THINKING
                </span>
                <h3>Reviewing your entire CV…</h3>
                <p>Writing grounded improvements for every section.</p>
              </div>
            ) : aiSuggestions.length > 0 ? (
              <div className="ai-suggestion-list">
                <div className="ai-suggestion-bar">
                  <span>{aiSuggestions.length} sections to review</span>
                  <button type="button" onClick={applyAllSuggestions}>
                    Apply all
                  </button>
                </div>
                {aiSuggestions.map((item) => (
                  <div className="suggestion-card" key={item.id}>
                    <span>
                      <Sparkles size={14} /> {item.label.toUpperCase()}
                    </span>
                    <h3>{item.headline}</h3>
                    <p>{item.suggestedText}</p>
                    {item.rationale && <small className="ai-rationale">{item.rationale}</small>}
                    <div>
                      <Button onClick={() => applySuggestion(item)}>Use suggestion</Button>
                      <Button variant="quiet" onClick={() => dismissSuggestion(item.id)}>
                        Dismiss
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : aiReviewed ? (
              <div className="suggestion-done">
                <CheckCircle2 size={22} />
                <strong>All reviewed</strong>
                <p>You’re in control of every change.</p>
              </div>
            ) : (
              <div className="suggestion-card">
                <span>
                  <Sparkles size={14} /> FULL CV REVIEW
                </span>
                <h3>Improve your whole CV</h3>
                <p>
                  Get tailored suggestions across your headline, summary, experience, education and
                  skills in one click.
                </p>
                <div>
                  <Button
                    onClick={() =>
                      void requestSuggestion(selectedJobId ? "Tailor to a job" : "Improve writing")
                    }
                  >
                    {selectedJobId ? "Tailor CV to this job" : "Improve whole CV"}
                  </Button>
                </div>
              </div>
            )}
            <div className="ai-actions">
              <span>QUICK ACTIONS</span>
              {["Improve writing", "Rewrite professionally", "Highlight relevant skills", "Tailor to a job"].map(
                (action) => (
                  <button
                    key={action}
                    disabled={aiLoading}
                    onClick={() => void requestSuggestion(action)}
                  >
                    <MessageSquareText size={16} />
                    {action}
                    <ArrowRight size={14} />
                  </button>
                ),
              )}
            </div>
            <div className="ai-warning">
              <ShieldCheck size={16} />
              Arcway never invents experience or qualifications.
            </div>
          </aside>
        ) : (
          <button className="ai-reopen" onClick={() => setAiOpen(true)}>
            <WandSparkles size={18} />
            Open assistant
          </button>
        )}
      </div>
    </main>
  );
}

/** Returns a copy of the list with one entry changed. */
function patchAt(list: CvExperienceEntry[], index: number, patch: Partial<CvExperienceEntry>) {
  return list.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

/** Returns a copy of the list with one qualification changed. */
function patchEducation(list: CvEducationEntry[], index: number, patch: Partial<CvEducationEntry>) {
  return list.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

/** One application, as GET /api/applications returns it (see server/src/applications.ts). */
type ApplicationItem = {
  id: number;
  jobId: number;
  title: string;
  company: string;
  source: string;
  method: "Direct" | "External";
  cv: string;
  status: string;
  note: string;
  applied: string;
  updated: string;
};

const APPLICATION_STATUSES = [
  "Draft",
  "Clicked Apply",
  "Submitted",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Successful",
  "Unsuccessful",
  "Withdrawn",
];

function Applications() {
  const [apps, setApps] = useState<ApplicationItem[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState("All");
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Loads the applications this professional has made.
  const loadApplications = async () => {
    try {
      const { applications } = await apiRequest<{ applications: ApplicationItem[] }>("/api/applications");
      setApps(applications);
      setLoadError("");
    } catch (caught) {
      setLoadError(errorMessage(caught));
    }
  };

  useEffect(() => {
    void loadApplications();
  }, []);

  const list = apps ?? [];
  const filtered = tab === "All" ? list : list.filter((app) => app.status === tab);
  const active = list.find((app) => app.id === selected);

  const openApplication = (app: ApplicationItem) => {
    setSelected(app.id);
    setNote(app.note);
    setStatus(app.status);
    setSaveError("");
  };

  // Saves the note, and the status for an external referral. The employer sets a direct application's status.
  const saveApplication = async () => {
    if (!active) return;
    const body: { note?: string; status?: string } = {};
    if (note !== active.note) body.note = note;
    if (active.method === "External" && status !== active.status) body.status = status;
    setSaving(true);
    setSaveError("");
    try {
      if (Object.keys(body).length > 0) {
        await apiRequest(`/api/applications/${active.id}`, body, "PATCH");
      }
      await loadApplications();
      setSelected(null);
    } catch (caught) {
      setSaveError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="app-page">
      <PageHeader
        eyebrow="MY APPLICATIONS"
        title="Keep every opportunity in view."
        copy="Track progress across direct applications and external referrals."
      />
      <div className="application-tabs">
        {[
          "All",
          "Clicked Apply",
          "Draft",
          "Submitted",
          "Under Review",
          "Shortlisted",
          "Interview",
        ].map((item) => (
          <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>
            {item}{" "}
            <span>{item === "All" ? list.length : list.filter((app) => app.status === item).length}</span>
          </button>
        ))}
      </div>
      {loadError && (
        <div className="empty-state">
          <h3>Your applications could not be loaded</h3>
          <p>{loadError}</p>
        </div>
      )}
      {!loadError && apps === null && <p>Loading your applications…</p>}
      {apps !== null && (
        <section className="application-table">
          <div className="table-head">
            <span>OPPORTUNITY</span>
            <span>STATUS</span>
            <span>APPLICATION DATE</span>
            <span>CV VERSION</span>
            <span>METHOD</span>
            <span />
          </div>
          {filtered.map((app) => (
            <button className="table-row" key={app.id} onClick={() => openApplication(app)}>
              <span>
                <b>{app.title}</b>
                <small>{app.company}</small>
              </span>
              <span>
                <i className={`status ${app.status.toLowerCase().replace(/ /g, "-")}`} />
                {app.status}
              </span>
              <span>{formatUpdated(app.applied)}</span>
              <span>{app.cv || "—"}</span>
              <span>
                <em>{app.method}</em>
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
          {!filtered.length && (
            <div className="empty-state">
              <BriefcaseBusiness size={28} />
              <h3>No {tab.toLowerCase()} applications</h3>
              <p>Applications with this status will appear here.</p>
            </div>
          )}
        </section>
      )}
      <div className="external-note">
        <ExternalLink size={17} />
        <span>
          <b>About external applications</b>Status updates are only shown when you add them. Arcway
          never assumes an external employer has received or reviewed an application.
        </span>
      </div>
      {active && (
        <div className="modal-backdrop">
          <section className="application-detail-modal" role="dialog" aria-modal="true">
            <button className="modal-close" onClick={() => setSelected(null)}>
              <X size={18} />
            </button>
            <span className="auth-kicker">APPLICATION DETAILS</span>
            <h2>{active.title}</h2>
            <p>{active.company}</p>
            <div className="application-detail-grid">
              <span>
                <small>Status</small>
                <b>{active.status}</b>
              </span>
              <span>
                <small>Application date</small>
                <b>{formatUpdated(active.applied)}</b>
              </span>
              <span>
                <small>CV version used</small>
                <b>{active.cv || "None sent through Arcway"}</b>
              </span>
              <span>
                <small>Method</small>
                <b>{active.method}</b>
              </span>
              <span>
                <small>Job source</small>
                <b>{active.source}</b>
              </span>
              <span>
                <small>Last updated</small>
                <b>{formatUpdated(active.updated)}</b>
              </span>
            </div>
            <label>
              Notes
              <textarea value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} />
            </label>
            {active.method === "External" && (
              <label>
                Update your reported status
                <select value={status} onChange={(event) => setStatus(event.target.value)}>
                  {APPLICATION_STATUSES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
            )}
            {saveError && <p className="form-error">{saveError}</p>}
            <Button onClick={saveApplication} disabled={saving}>
              {saving ? "Saving…" : "Save and close"}
            </Button>
          </section>
        </div>
      )}
    </main>
  );
}

/** What GET /api/onboarding returns for the signed-in professional. */
type ProfileResponse = {
  user: { id: string; email: string; fullName: string; role: string };
  step: number;
  completed: boolean;
  data: Record<string, string | string[]>;
};

/** Joins a saved answer for display. Choice answers are lists, text answers are strings. */
function answerText(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join(", ");
  return value ?? "";
}

type ProfileProjectItem = { title: string; summary: string };
type ProfileCertificationItem = { name: string; issuer: string; year: string };

type ProfileDetailsData = {
  visibleToEmployers: boolean;
  experience: CvExperienceEntry[];
  education: CvEducationEntry[];
  projects: ProfileProjectItem[];
  certifications: ProfileCertificationItem[];
  portfolioLinks: string;
  languages: string;
};

function emptyProfileDetails(): ProfileDetailsData {
  return {
    visibleToEmployers: false,
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    portfolioLinks: "",
    languages: "",
  };
}

function Profile({ go }: { go: (page: Page) => void }) {
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [details, setDetails] = useState<ProfileDetailsData>(emptyProfileDetails);
  const [dashboardFigures, setDashboardFigures] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState("");
  const [completionOpen, setCompletionOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState("");
  const [skillsDraft, setSkillsDraft] = useState("");
  const [detailsDraft, setDetailsDraft] = useState<ProfileDetailsData>(emptyProfileDetails);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  // Load saved onboarding answers, structured profile details, and completion figures from the database.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [saved, figures, storedProfile] = await Promise.all([
          apiRequest<ProfileResponse>("/api/onboarding"),
          apiRequest<DashboardSummary>("/api/dashboard"),
          apiRequest<{ profile: ProfileDetailsData }>("/api/profile"),
        ]);
        if (!active) return;
        setProfile(saved);
        setDashboardFigures(figures);
        setDetails(storedProfile.profile);
      } catch (caught) {
        if (active) setError(errorMessage(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <main className="app-page">
        <PageHeader eyebrow="MY PROFILE" title="Your professional profile." copy="" />
        <div className="empty-state">
          <h3>Your profile could not be loaded</h3>
          <p>{error}</p>
        </div>
      </main>
    );
  }
  if (!profile) {
    return (
      <main className="app-page">
        <PageHeader eyebrow="MY PROFILE" title="Your professional profile." copy="Loading…" />
      </main>
    );
  }

  const data = profile.data;
  const name = profile.user.fullName;
  const role = answerText(data.profession) || "Add your profession";
  const location = answerText(data.location);
  const percent = dashboardFigures?.profile.percent;
  const missing = dashboardFigures?.profile.missingRequired ?? [];
  const notStored = "Not added yet.";
  const skillList = answerText(data.skills)
    .split(",")
    .map((skill) => skill.trim())
    .filter(Boolean);

  const startEditing = () => {
    setSummaryDraft(answerText(data.summary));
    setSkillsDraft(answerText(data.skills));
    setDetailsDraft(details);
    setSaveError("");
    setEditing(true);
  };

  const toggleVisibility = async () => {
    const next = !details.visibleToEmployers;
    setDetails((current) => ({ ...current, visibleToEmployers: next }));
    setDetailsDraft((current) => ({ ...current, visibleToEmployers: next }));
    try {
      const { profile: updated } = await apiRequest<{ profile: ProfileDetailsData }>(
        "/api/profile",
        { visibleToEmployers: next },
        "PUT",
      );
      setDetails(updated);
    } catch (caught) {
      setDetails((current) => ({ ...current, visibleToEmployers: !next }));
      setSaveError(errorMessage(caught));
    }
  };

  const saveProfile = async () => {
    setSaving(true);
    setSaveError("");
    try {
      await Promise.all([
        apiRequest(
          "/api/onboarding",
          {
            step: profile.step,
            data: { summary: summaryDraft.trim(), skills: skillsDraft.trim() },
          },
          "PUT",
        ),
        apiRequest("/api/profile", detailsDraft, "PUT"),
      ]);
      const [saved, storedProfile] = await Promise.all([
        apiRequest<ProfileResponse>("/api/onboarding"),
        apiRequest<{ profile: ProfileDetailsData }>("/api/profile"),
      ]);
      setProfile(saved);
      setDetails(storedProfile.profile);
      setEditing(false);
    } catch (caught) {
      setSaveError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="app-page">
      <PageHeader
        eyebrow="MY PROFILE"
        title="Your professional source of truth."
        copy="Keep this accurate, and every CV and recommendation starts stronger."
        action={
          <div className="header-buttons">
            <Button variant="secondary" onClick={() => go("onboarding")}>
              <FilePenLine size={16} /> Edit answers
            </Button>
            {editing ? (
              <Button onClick={saveProfile} disabled={saving}>
                <Check size={16} /> {saving ? "Saving…" : "Save changes"}
              </Button>
            ) : (
              <Button onClick={startEditing}>
                <FilePenLine size={16} /> Edit profile
              </Button>
            )}
          </div>
        }
      />
      <section className="profile-layout">
        <aside className="profile-card panel">
          <div className="profile-photo">{initialsOf(name)}</div>
          <h2>{name}</h2>
          <p>{role}</p>
          <span>
            <MapPin size={14} /> {location || "Add your location"}
          </span>
          <button className="profile-score" onClick={() => setCompletionOpen(!completionOpen)}>
            <strong>{percent === undefined ? "—" : `${percent}%`}</strong>
            <span>Profile completion</span>
            <div className="progress">
              <i style={{ width: `${percent ?? 0}%` }} />
            </div>
            <small>{dashboardFigures?.profile.completed ? "Onboarding complete" : "See what’s missing"}</small>
          </button>
          {completionOpen && (
            <div className="completion-popover">
              <b>{missing.length > 0 ? "Complete these next" : "Nothing required is missing"}</b>
              {missing.map((field) => (
                <button key={field} onClick={() => go("onboarding")}>
                  {ANSWER_PROMPTS[field] ?? field} <ArrowRight size={13} />
                </button>
              ))}
            </div>
          )}
          <div className="profile-visibility">
            <span>
              <Eye size={14} /> Employer visibility
            </span>
            <button
              className={details.visibleToEmployers ? "toggle on" : "toggle"}
              aria-label="Toggle employer visibility"
              onClick={() => void toggleVisibility()}
            >
              <i />
            </button>
          </div>
          <small>{details.visibleToEmployers ? "Visible to verified employers" : "Private by default"}</small>
        </aside>
        <div className="profile-sections">
          {saveError && <p className="form-error">{saveError}</p>}

          <article className="panel">
            <div className="profile-section-head">
              <span>PROFESSIONAL SUMMARY</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <textarea
                rows={5}
                maxLength={1000}
                value={summaryDraft}
                placeholder="A short summary of your experience and what you do best."
                onChange={(event) => setSummaryDraft(event.target.value)}
              />
            ) : (
              <p>{answerText(data.summary) || notStored}</p>
            )}
          </article>

          <article className="panel">
            <div className="profile-section-head">
              <span>WORK EXPERIENCE</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <div className="grid gap-3">
                {detailsDraft.experience.map((item, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={item.role}
                        maxLength={120}
                        placeholder="Role title"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            experience: patchAt(c.experience, i, { role: event.target.value }),
                          }))
                        }
                      />
                      <input
                        value={item.employer}
                        maxLength={120}
                        placeholder="Employer"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            experience: patchAt(c.experience, i, { employer: event.target.value }),
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={item.start}
                        maxLength={20}
                        placeholder="Start (e.g. 2022)"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            experience: patchAt(c.experience, i, { start: event.target.value }),
                          }))
                        }
                      />
                      <input
                        value={item.end}
                        maxLength={20}
                        placeholder="End (e.g. Present)"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            experience: patchAt(c.experience, i, { end: event.target.value }),
                          }))
                        }
                      />
                    </div>
                    <textarea
                      rows={3}
                      maxLength={2000}
                      value={item.description}
                      placeholder="Key outcomes and responsibilities"
                      onChange={(event) =>
                        setDetailsDraft((c) => ({
                          ...c,
                          experience: patchAt(c.experience, i, { description: event.target.value }),
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsDraft((c) => ({
                          ...c,
                          experience: c.experience.filter((_, n) => n !== i),
                        }))
                      }
                    >
                      Remove role
                    </button>
                  </div>
                ))}
                {detailsDraft.experience.length < 20 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDetailsDraft((c) => ({
                        ...c,
                        experience: [
                          ...c.experience,
                          { role: "", employer: "", start: "", end: "", description: "" },
                        ],
                      }))
                    }
                  >
                    <Plus size={15} /> Add experience
                  </button>
                )}
              </div>
            ) : details.experience.length > 0 ? (
              details.experience.map((item, i) => (
                <div key={i}>
                  {i > 0 && <hr />}
                  <h3>{item.role || "Role"}</h3>
                  <p>
                    {[item.employer, [item.start, item.end].filter(Boolean).join(" — ")]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {item.description && <p>{item.description}</p>}
                </div>
              ))
            ) : (
              <p>{notStored}</p>
            )}
            {!editing && (
              <button
                onClick={() => {
                  setSummaryDraft(answerText(data.summary));
                  setSkillsDraft(answerText(data.skills));
                  setDetailsDraft({
                    ...details,
                    experience: [
                      ...details.experience,
                      { role: "", employer: "", start: "", end: "", description: "" },
                    ],
                  });
                  setEditing(true);
                }}
              >
                <Plus size={15} /> Add experience
              </button>
            )}
          </article>

          <article className="panel">
            <div className="profile-section-head">
              <span>SKILLS</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <>
                <input
                  value={skillsDraft}
                  maxLength={500}
                  placeholder="Product design, UX research, Figma"
                  onChange={(event) => setSkillsDraft(event.target.value)}
                />
                <small>Separate skills with commas.</small>
              </>
            ) : skillList.length > 0 ? (
              <div className="skill-row">
                {skillList.map((skill) => (
                  <span key={skill}>{skill}</span>
                ))}
              </div>
            ) : (
              <p>{notStored}</p>
            )}
            {!editing && (
              <button onClick={startEditing}>
                <Plus size={15} /> Add skill
              </button>
            )}
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>EXPERIENCE LEVEL</span>
              <button onClick={() => go("onboarding")}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            <h3>{answerText(data.experienceLevel) || "Not set"}</h3>
            <p>Industry: {answerText(data.industry) || "not set"}</p>
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>EDUCATION</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <div className="grid gap-3">
                {detailsDraft.education.map((item, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3">
                    <input
                      value={item.qualification}
                      maxLength={120}
                      placeholder="Qualification (e.g. BSc Computer Science)"
                      onChange={(event) =>
                        setDetailsDraft((c) => ({
                          ...c,
                          education: patchEducation(c.education, i, { qualification: event.target.value }),
                        }))
                      }
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={item.institution}
                        maxLength={120}
                        placeholder="Institution"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            education: patchEducation(c.education, i, { institution: event.target.value }),
                          }))
                        }
                      />
                      <input
                        value={item.year}
                        maxLength={20}
                        placeholder="Year"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            education: patchEducation(c.education, i, { year: event.target.value }),
                          }))
                        }
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsDraft((c) => ({
                          ...c,
                          education: c.education.filter((_, n) => n !== i),
                        }))
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {detailsDraft.education.length < 10 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDetailsDraft((c) => ({
                        ...c,
                        education: [...c.education, { qualification: "", institution: "", year: "" }],
                      }))
                    }
                  >
                    <Plus size={15} /> Add education
                  </button>
                )}
              </div>
            ) : details.education.length > 0 ? (
              details.education.map((item, i) => (
                <div key={i}>
                  <h3>{item.qualification || "Qualification"}</h3>
                  <p>{[item.institution, item.year].filter(Boolean).join(" · ") || "Highest qualification"}</p>
                </div>
              ))
            ) : (
              <>
                <h3>{answerText(data.educationLevel) || "Not added yet"}</h3>
                <p>Highest qualification</p>
              </>
            )}
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>CAREER PREFERENCES</span>
              <button onClick={() => go("onboarding")}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            <h3>{answerText(data.desiredTitles) || "Not set"}</h3>
            <p>
              {[answerText(data.workPreferences), answerText(data.preferredIndustries), answerText(data.preferredExperience)]
                .filter(Boolean)
                .join(" · ") || "Not set"}
            </p>
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>PORTFOLIO & LINKS</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <input
                value={detailsDraft.portfolioLinks}
                maxLength={500}
                placeholder="https://portfolio.example, LinkedIn, GitHub"
                onChange={(event) =>
                  setDetailsDraft((c) => ({ ...c, portfolioLinks: event.target.value }))
                }
              />
            ) : (
              <>
                <h3>{details.portfolioLinks || "Not added yet"}</h3>
                <p>{details.portfolioLinks ? "Saved to your profile" : notStored}</p>
              </>
            )}
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>PROJECTS</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <div className="grid gap-3">
                {detailsDraft.projects.map((item, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3">
                    <input
                      value={item.title}
                      maxLength={120}
                      placeholder="Project name"
                      onChange={(event) =>
                        setDetailsDraft((c) => ({
                          ...c,
                          projects: c.projects.map((p, n) => (n === i ? { ...p, title: event.target.value } : p)),
                        }))
                      }
                    />
                    <input
                      value={item.summary}
                      maxLength={500}
                      placeholder="Short description or outcome"
                      onChange={(event) =>
                        setDetailsDraft((c) => ({
                          ...c,
                          projects: c.projects.map((p, n) => (n === i ? { ...p, summary: event.target.value } : p)),
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsDraft((c) => ({ ...c, projects: c.projects.filter((_, n) => n !== i) }))
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {detailsDraft.projects.length < 15 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDetailsDraft((c) => ({ ...c, projects: [...c.projects, { title: "", summary: "" }] }))
                    }
                  >
                    <Plus size={15} /> Add project
                  </button>
                )}
              </div>
            ) : details.projects.length > 0 ? (
              details.projects.map((item, i) => (
                <div key={i}>
                  <h3>{item.title || "Project"}</h3>
                  <p>{item.summary}</p>
                </div>
              ))
            ) : (
              <>
                <h3>Not added yet</h3>
                <p>{notStored}</p>
              </>
            )}
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>CERTIFICATIONS</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <div className="grid gap-3">
                {detailsDraft.certifications.map((item, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3">
                    <input
                      value={item.name}
                      maxLength={120}
                      placeholder="Certification name"
                      onChange={(event) =>
                        setDetailsDraft((c) => ({
                          ...c,
                          certifications: c.certifications.map((x, n) =>
                            n === i ? { ...x, name: event.target.value } : x,
                          ),
                        }))
                      }
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={item.issuer}
                        maxLength={120}
                        placeholder="Issuer"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            certifications: c.certifications.map((x, n) =>
                              n === i ? { ...x, issuer: event.target.value } : x,
                            ),
                          }))
                        }
                      />
                      <input
                        value={item.year}
                        maxLength={20}
                        placeholder="Year"
                        onChange={(event) =>
                          setDetailsDraft((c) => ({
                            ...c,
                            certifications: c.certifications.map((x, n) =>
                              n === i ? { ...x, year: event.target.value } : x,
                            ),
                          }))
                        }
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsDraft((c) => ({
                          ...c,
                          certifications: c.certifications.filter((_, n) => n !== i),
                        }))
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {detailsDraft.certifications.length < 15 && (
                  <button
                    type="button"
                    onClick={() =>
                      setDetailsDraft((c) => ({
                        ...c,
                        certifications: [...c.certifications, { name: "", issuer: "", year: "" }],
                      }))
                    }
                  >
                    <Plus size={15} /> Add certification
                  </button>
                )}
              </div>
            ) : details.certifications.length > 0 ? (
              details.certifications.map((item, i) => (
                <div key={i}>
                  <h3>{item.name}</h3>
                  <p>{[item.issuer, item.year].filter(Boolean).join(" · ")}</p>
                </div>
              ))
            ) : (
              <>
                <h3>Not added yet</h3>
                <p>{notStored}</p>
              </>
            )}
            {!editing && (
              <button
                onClick={() => {
                  setSummaryDraft(answerText(data.summary));
                  setSkillsDraft(answerText(data.skills));
                  setDetailsDraft({
                    ...details,
                    certifications: [...details.certifications, { name: "", issuer: "", year: "" }],
                  });
                  setEditing(true);
                }}
              >
                <Plus size={15} /> Add certification
              </button>
            )}
          </article>

          <article className="panel profile-compact-section">
            <div className="profile-section-head">
              <span>LANGUAGES</span>
              <button onClick={startEditing}>
                <FilePenLine size={14} /> Edit
              </button>
            </div>
            {editing ? (
              <input
                value={detailsDraft.languages}
                maxLength={300}
                placeholder="e.g. English, Shona, Ndebele"
                onChange={(event) => setDetailsDraft((c) => ({ ...c, languages: event.target.value }))}
              />
            ) : (
              <>
                <h3>{details.languages || "Not added yet"}</h3>
                <p>{details.languages ? "Saved to your profile" : notStored}</p>
              </>
            )}
          </article>
        </div>
      </section>
    </main>
  );
}

function SettingsPage({
  go,
  account,
  onAccountUpdated,
}: {
  go: (page: Page) => void;
  account: AccountUser | null;
  onAccountUpdated: () => Promise<unknown>;
}) {
  const [fullName, setFullName] = useState(account?.fullName ?? "");
  const [profession, setProfession] = useState("");
  const [location, setLocation] = useState("");
  const [onboardingStep, setOnboardingStep] = useState(1);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [visible, setVisible] = useState(false);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [reminders, setReminders] = useState(true);
  const [vacancyChanges, setVacancyChanges] = useState(true);

  const [active, setActive] = useState("Account");
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const [onboarding, profileRes, settingsRes] = await Promise.all([
          apiRequest<ProfileResponse>("/api/onboarding").catch(() => null),
          apiRequest<{ profile: ProfileDetailsData }>("/api/profile").catch(() => null),
          apiRequest<{ settings: { emailAlerts: boolean; applicationReminders: boolean; vacancyChanges: boolean } }>(
            "/api/settings",
          ).catch(() => null),
        ]);
        if (!mounted) return;
        if (onboarding) {
          setFullName(onboarding.user.fullName);
          setProfession(answerText(onboarding.data.profession));
          setLocation(answerText(onboarding.data.location));
          setOnboardingStep(onboarding.step);
        }
        if (profileRes) {
          setVisible(profileRes.profile.visibleToEmployers);
        }
        if (settingsRes) {
          setEmailAlerts(settingsRes.settings.emailAlerts);
          setReminders(settingsRes.settings.applicationReminders);
          setVacancyChanges(settingsRes.settings.vacancyChanges);
        }
      } catch (caught) {
        if (mounted) setError(errorMessage(caught));
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const flashSaved = (message: string) => {
    setSavedMessage(message);
    window.setTimeout(() => setSavedMessage(""), 2800);
  };

  const saveActiveTab = async () => {
    setError("");
    setSavedMessage("");
    setSaving(true);
    try {
      if (active === "Account") {
        await apiRequest("/api/account", { fullName: fullName.trim() }, "PATCH");
        await apiRequest(
          "/api/onboarding",
          { step: onboardingStep, data: { profession: profession.trim(), location: location.trim() } },
          "PUT",
        );
        await onAccountUpdated();
        flashSaved("Your account details have been saved.");
      } else if (active === "Security") {
        if (newPassword !== confirmPassword) {
          setError("New password and confirmation do not match.");
          return;
        }
        await apiRequest("/api/auth/change-password", { currentPassword, newPassword });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        flashSaved("Your password has been updated.");
      } else if (active === "Visibility") {
        await apiRequest("/api/profile", { visibleToEmployers: visible }, "PUT");
        flashSaved("Your visibility setting has been saved.");
      } else if (active === "Notifications") {
        await apiRequest(
          "/api/settings",
          { emailAlerts, applicationReminders: reminders, vacancyChanges },
          "PUT",
        );
        flashSaved("Your notification preferences have been saved.");
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("Permanently delete your Arcway account, profile, CVs, and applications? This cannot be undone.")) {
      return;
    }
    setError("");
    setSaving(true);
    try {
      await apiRequest("/api/account", undefined, "DELETE");
      await onAccountUpdated();
      go("landing");
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  };

  const settingTabs = [
    ["Account", CircleUserRound],
    ["Security", LockKeyhole],
    ["Visibility", Eye],
    ["Notifications", Bell],
  ] as const;

  return (
    <main className="app-page settings-page">
      <PageHeader
        eyebrow="SETTINGS"
        title="Your account, your preferences."
        copy="Manage privacy, notifications and career preferences."
      />
      {savedMessage && (
        <div className="save-confirmation">
          <CheckCircle2 size={17} /> {savedMessage}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="settings-layout">
        <nav>
          {settingTabs.map(([label, Icon]) => (
            <button
              key={label}
              className={active === label ? "active" : ""}
              onClick={() => {
                setActive(label);
                setError("");
                setSavedMessage("");
              }}
            >
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div className="settings-card panel">
          {active === "Account" && (
            <>
              <h2>Account information</h2>
              <p>Update the details used for your Arcway account.</p>
              <div className="settings-fields">
                <label>
                  Full name
                  <input
                    value={fullName}
                    maxLength={120}
                    onChange={(event) => setFullName(event.target.value)}
                  />
                </label>
                <label>
                  Email address
                  <input value={account?.email ?? ""} type="email" readOnly />
                </label>
                <label>
                  Current profession
                  <input
                    value={profession}
                    maxLength={120}
                    placeholder="e.g. Product Designer"
                    onChange={(event) => setProfession(event.target.value)}
                  />
                </label>
                <label>
                  Location
                  <input
                    value={location}
                    maxLength={120}
                    placeholder="e.g. Harare, Zimbabwe"
                    onChange={(event) => setLocation(event.target.value)}
                  />
                </label>
              </div>
            </>
          )}
          {active === "Security" && (
            <>
              <h2>Password and security</h2>
              <p>Use a strong, unique password to protect your career information.</p>
              <div className="settings-fields">
                <label>
                  Current password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
              </div>
              <div className="danger-zone">
                <span>
                  <b>Delete account</b>
                  <small>Permanently remove your data and CVs.</small>
                </span>
                <button type="button" disabled={saving} onClick={() => void deleteAccount()}>
                  Delete account
                </button>
              </div>
            </>
          )}
          {active === "Visibility" && (
            <>
              <h2>Profile visibility</h2>
              <p>Your profile is never discoverable without your explicit permission.</p>
              <div className="setting-row">
                <span>
                  <b>Employer discovery</b>
                  <small>Allow verified employers to discover your professional profile.</small>
                </span>
                <button
                  type="button"
                  className={visible ? "toggle on" : "toggle"}
                  onClick={() => setVisible(!visible)}
                >
                  <i />
                </button>
              </div>
              <div className="notice compact">
                <ShieldCheck size={17} />
                CV documents remain private unless you choose to include one in an application.
              </div>
            </>
          )}
          {active === "Notifications" && (
            <>
              <h2>Notification preferences</h2>
              <p>Choose which updates help you stay on top of your career activity.</p>
              <div className="setting-row">
                <span>
                  <b>Email opportunity alerts</b>
                  <small>Weekly digest of strong job matches.</small>
                </span>
                <button
                  type="button"
                  className={emailAlerts ? "toggle on" : "toggle"}
                  onClick={() => setEmailAlerts(!emailAlerts)}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <b>Application reminders</b>
                  <small>Deadlines and follow-up reminders.</small>
                </span>
                <button
                  type="button"
                  className={reminders ? "toggle on" : "toggle"}
                  onClick={() => setReminders(!reminders)}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <b>Saved vacancy changes</b>
                  <small>Status and deadline changes for saved jobs.</small>
                </span>
                <button
                  type="button"
                  className={vacancyChanges ? "toggle on" : "toggle"}
                  onClick={() => setVacancyChanges(!vacancyChanges)}
                >
                  <i />
                </button>
              </div>
            </>
          )}
          <Button disabled={saving} onClick={() => void saveActiveTab()}>
            {saving ? "Saving…" : `Save ${active.toLowerCase()} settings`}
          </Button>
        </div>
      </section>
    </main>
  );
}

/** Ends the server session, then returns to the landing page. */
function signOut(go: (page: Page) => void) {
  apiRequest("/api/auth/logout", {})
    .catch(() => {})
    .finally(() => go("landing"));
}

function EmployerShell({
  page,
  go,
  shortlistCount,
  applicantsCount,
  children,
  account,
  onSignOut,
}: {
  page: Page;
  go: (page: Page) => void;
  shortlistCount: number;
  applicantsCount: number;
  children: React.ReactNode;
  account: AccountUser | null;
  onSignOut: () => void;
}) {
  const organisationName = account?.organisation?.name ?? "";
  const [menu, setMenu] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);

  useEffect(() => {
    setNotificationsOpen(false);
  }, [page]);

  const employerAlerts: { title: string; copy: string; destination: Page }[] = [];
  if (applicantsCount > 0) {
    employerAlerts.push({
      title: `${applicantsCount} ${applicantsCount === 1 ? "application" : "applications"} received`,
      copy: "Review applicants, preview submitted CVs and update their status.",
      destination: "employer-applications",
    });
  }
  if (shortlistCount > 0) {
    employerAlerts.push({
      title: `${shortlistCount} shortlisted ${shortlistCount === 1 ? "professional" : "professionals"}`,
      copy: "Revisit saved profiles and private notes in Shortlisted talent.",
      destination: "shortlist",
    });
  }

  return (
    <div className="app-shell employer-shell">
      <aside className={menu ? "sidebar employer-sidebar open" : "sidebar employer-sidebar"}>
        <div className="side-head">
          <Brand onClick={() => go("employer-overview")} />
          <button onClick={() => setMenu(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="profile-mini organisation-mini">
          <div className="avatar">{initialsOf(organisationName || account?.fullName || "AR")}</div>
          <div>
            <strong>{organisationName || "Your organisation"}</strong>
            <span>Employer workspace</span>
          </div>
          <MoreHorizontal size={18} />
        </div>
        <nav>
          <span className="nav-label">RECRUITMENT</span>
          {employerNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.page}
                className={page === item.page ? "active" : ""}
                onClick={() => {
                  go(item.page);
                  setMenu(false);
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {item.page === "shortlist" && shortlistCount > 0 && <b>{shortlistCount}</b>}
                {item.page === "employer-applications" && applicantsCount > 0 && (
                  <b>{applicantsCount}</b>
                )}
              </button>
            );
          })}
          <span className="nav-label lower">ACCOUNT</span>
          <button
            className={page === "employer-settings" ? "active" : ""}
            onClick={() => go("employer-settings")}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>
          <button onClick={onSignOut}>
            <LockKeyhole size={19} />
            <span>Sign out</span>
          </button>
        </nav>
        <div className="employer-side-action">
          <span>READY TO HIRE?</span>
          <Button onClick={() => go("post-job")}>
            <Plus size={15} /> Post a job
          </Button>
        </div>
      </aside>
      <div className="app-area">
        <header className="app-topbar employer-topbar">
          <button className="menu-button" onClick={() => setMenu(true)}>
            <Menu size={21} />
          </button>
          <div className="top-search">
            <Search size={18} />
            <input
              placeholder="Search talent, jobs and applicants"
              onKeyDown={(event) => event.key === "Enter" && go("talent")}
            />
          </div>
          <div className="top-actions">
            <button
              aria-label="Employer notifications"
              onClick={() => setNotificationsOpen(!notificationsOpen)}
            >
              <Bell size={19} />
              {!notificationsRead && employerAlerts.length > 0 && <i />}
            </button>
            <button className="avatar small" onClick={() => go("organisation")}>
              {initialsOf(organisationName || account?.fullName || "AR")}
            </button>
          </div>
          {notificationsOpen && (
            <section className="notification-panel">
              <div>
                <span>
                  <b>Employer notifications</b>
                  <small>
                    {notificationsRead || employerAlerts.length === 0
                      ? "You’re all caught up"
                      : `${employerAlerts.length} unread`}
                  </small>
                </span>
                {employerAlerts.length > 0 && (
                  <button onClick={() => setNotificationsRead(true)}>Mark all read</button>
                )}
              </div>
              {employerAlerts.length === 0 ? (
                <p style={{ padding: "12px 14px", color: "var(--muted)", fontSize: 13 }}>
                  No new recruitment notifications right now.
                </p>
              ) : (
                employerAlerts.map((item) => (
                  <button
                    className={notificationsRead ? "read" : ""}
                    key={item.title}
                    onClick={() => {
                      setNotificationsRead(true);
                      setNotificationsOpen(false);
                      go(item.destination);
                    }}
                  >
                    <span />
                    <div>
                      <b>{item.title}</b>
                      <p>{item.copy}</p>
                      <small>Active</small>
                    </div>
                  </button>
                ))
              )}
            </section>
          )}
        </header>
        {children}
        <CreditsFooter />
      </div>
    </div>
  );
}

function EmployerOverview({
  go,
  openProfessional,
  jobsList,
  applicants,
  talent,
  shortlistCount,
  organisationName,
}: {
  go: (page: Page) => void;
  openProfessional: (id: string) => void;
  jobsList: EmployerJob[];
  applicants: EmployerApplicant[];
  talent: TalentProfile[];
  shortlistCount: number;
  organisationName: string;
}) {
  const activeJobs = jobsList.filter((job) => job.status === "Active").length;
  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="EMPLOYER OVERVIEW"
        title={organisationName ? `Good morning, ${organisationName} team.` : "Good morning."}
        copy="Here’s what is moving your recruitment forward today."
        action={
          <div className="header-buttons">
            <Button variant="secondary" onClick={() => go("talent")}>
              <Search size={16} /> Discover talent
            </Button>
            <Button onClick={() => go("post-job")}>
              <Plus size={16} /> Post a job
            </Button>
          </div>
        }
      />
      <section className="stat-grid">
        {[
          [
            UserRound,
            "Professionals discovered",
            String(talent.length),
            "Discoverable profiles",
            "indigo",
          ],
          [
            BriefcaseBusiness,
            "Active job listings",
            String(activeJobs),
            `${jobsList.length} total ${jobsList.length === 1 ? "listing" : "listings"}`,
            "blue",
          ],
          [
            FileText,
            "Applications received",
            String(applicants.length),
            `${applicants.filter((a) => a.status === "Submitted").length} awaiting review`,
            "mint",
          ],
          [BookOpen, "Shortlisted talent", String(shortlistCount), "Saved for review", "amber"],
        ].map(([Icon, label, value, sub, color]) => (
          <article className="stat-card" key={String(label)}>
            <div className={`stat-icon ${color}`}>
              <Icon size={19} />
            </div>
            <span>{String(label)}</span>
            <strong>{String(value)}</strong>
            <small>{String(sub)}</small>
          </article>
        ))}
      </section>
      <section className="employer-dashboard-grid">
        <article className="panel employer-candidate-panel">
          <div className="panel-heading">
            <div>
              <span>RECOMMENDED PROFESSIONALS</span>
              <h2>Talent worth meeting</h2>
            </div>
            <button onClick={() => go("talent")}>
              View directory <ArrowRight size={15} />
            </button>
          </div>
          {talent.length === 0 ? (
            <div className="empty-state" style={{ padding: "20px 8px" }}>
              <p>
                No discoverable profiles yet. Professionals appear here once they turn on Employer
                visibility.
              </p>
            </div>
          ) : (
            talent.slice(0, 3).map((person) => (
              <button
                className="employer-person-row"
                key={person.id}
                onClick={() => openProfessional(person.id)}
              >
                <span className="talent-avatar" style={{ background: avatarColorFor(person.id) }}>
                  {initialsOf(person.name)}
                </span>
                <span>
                  <b>{person.name}</b>
                  <small>{person.headline}</small>
                  <i>{person.skills.slice(0, 3).join(" · ") || person.profession}</i>
                </span>
                <em>{person.experienceLevel}</em>
                <ArrowRight size={16} />
              </button>
            ))
          )}
        </article>
        <article className="panel employer-activity-panel">
          <div className="panel-heading">
            <div>
              <span>RECENT ACTIVITY</span>
              <h2>Recruitment updates</h2>
            </div>
          </div>
          {applicants.length === 0 && jobsList.length === 0 ? (
            <div className="empty-state" style={{ padding: "20px 8px" }}>
              <p>Post your first vacancy to start tracking recruitment activity here.</p>
            </div>
          ) : (
            [
              ...applicants.slice(0, 2).map((a) => [
                `Application · ${a.status}`,
                `${a.applicantName} applied for ${a.jobTitle}`,
                displayDate(a.applied),
              ]),
              ...jobsList.slice(0, 2).map((j) => [
                `Listing · ${j.status}`,
                `${j.title} (${j.applicants} ${j.applicants === 1 ? "applicant" : "applicants"})`,
                j.published,
              ]),
            ]
              .slice(0, 4)
              .map(([title, copy, time]) => (
                <div className="activity-item" key={`${title}-${copy}`}>
                  <span />
                  <div>
                    <b>{title}</b>
                    <p>{copy}</p>
                    <small>{time}</small>
                  </div>
                </div>
              ))
          )}
        </article>
        <article className="panel employer-applications-preview">
          <div className="panel-heading">
            <div>
              <span>RECENT APPLICATIONS</span>
              <h2>New people to review</h2>
            </div>
            <button onClick={() => go("employer-applications")}>
              View all <ArrowRight size={15} />
            </button>
          </div>
          {applicants.length === 0 ? (
            <div className="empty-state" style={{ padding: "20px 8px" }}>
              <p>No direct applications yet. Applications to your active listings appear here.</p>
            </div>
          ) : (
            applicants.slice(0, 3).map((application) => (
              <button key={application.id} onClick={() => go("employer-applications")}>
                <span
                  className="talent-avatar"
                  style={{ background: jobColors[application.id % jobColors.length] }}
                >
                  {initialsOf(application.applicantName)}
                </span>
                <span>
                  <b>{application.applicantName}</b>
                  <small>{application.jobTitle}</small>
                </span>
                <em>{application.status}</em>
                <ArrowRight size={15} />
              </button>
            ))
          )}
        </article>
        <article className="panel recently-viewed">
          <div className="panel-heading">
            <div>
              <span>TALENT SPOTLIGHT</span>
              <h2>Continue reviewing</h2>
            </div>
          </div>
          <div>
            {talent.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>
                Discoverable professionals will appear here as they opt in.
              </p>
            ) : (
              talent.slice(0, 3).map((person) => (
                <button key={person.id} onClick={() => openProfessional(person.id)}>
                  <span className="talent-avatar" style={{ background: avatarColorFor(person.id) }}>
                    {initialsOf(person.name)}
                  </span>
                  <b>{person.name}</b>
                  <small>{person.profession}</small>
                </button>
              ))
            )}
          </div>
        </article>
      </section>
    </main>
  );
}

function TalentCard({
  person,
  shortlisted,
  openProfessional,
  toggleShortlist,
}: {
  person: TalentProfile;
  shortlisted: boolean;
  openProfessional: (id: string) => void;
  toggleShortlist: (id: string) => void;
}) {
  return (
    <article className="talent-card panel">
      <div className="talent-card-head">
        <span className="talent-avatar large" style={{ background: avatarColorFor(person.id) }}>
          {initialsOf(person.name)}
        </span>
        <div>
          <h3>{person.name}</h3>
          <p>{person.headline}</p>
        </div>
        <button
          className={shortlisted ? "save saved" : "save"}
          aria-label={shortlisted ? "Remove from shortlist" : "Shortlist professional"}
          onClick={() => toggleShortlist(person.id)}
        >
          <BookOpen size={17} />
        </button>
      </div>
      <div className="talent-meta">
        <span>
          <BriefcaseBusiness size={13} /> {person.experienceLevel}
        </span>
        <span>
          <MapPin size={13} /> {person.location}
        </span>
        <span>
          <Clock3 size={13} /> {person.availability}
        </span>
      </div>
      <p className="talent-summary">
        {person.summary || `${person.profession} professional based in ${person.location}.`}
      </p>
      <div className="skill-row">
        {person.skills.slice(0, 4).map((skill) => (
          <span key={skill}>{skill}</span>
        ))}
      </div>
      <div className="talent-card-foot">
        <span>
          {person.completeness}% complete {person.portfolioLinks ? "· Portfolio" : ""}
        </span>
        <Button variant="secondary" onClick={() => openProfessional(person.id)}>
          View profile
        </Button>
      </div>
    </article>
  );
}

function TalentDirectory({
  talent,
  loadingTalent,
  openProfessional,
  shortlisted,
  toggleShortlist,
}: {
  talent: TalentProfile[];
  loadingTalent: boolean;
  openProfessional: (id: string) => void;
  shortlisted: string[];
  toggleShortlist: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [profession, setProfession] = useState("All professions");
  const [location, setLocation] = useState("");
  const [experience, setExperience] = useState("Any experience");
  const [availability, setAvailability] = useState("Any availability");
  const [arrangement, setArrangement] = useState("Any arrangement");
  const [sort, setSort] = useState("Best match");

  const professionChips = useMemo(() => {
    const base = [
      "All professions",
      "Product Design",
      "Software Development",
      "Digital Marketing",
      "Finance and Accounting",
      "Human Resources",
    ];
    for (const person of talent) {
      if (person.profession && person.profession !== "General" && !base.includes(person.profession)) {
        base.push(person.profession);
      }
    }
    return base.slice(0, 8);
  }, [talent]);

  const results = useMemo(() => {
    const filtered = talent.filter((person) => {
      const searchable =
        `${person.name} ${person.headline} ${person.profession} ${person.skills.join(" ")} ${person.industry} ${person.summary}`.toLowerCase();
      return (
        searchable.includes(query.toLowerCase()) &&
        (profession === "All professions" ||
          person.profession.toLowerCase() === profession.toLowerCase()) &&
        person.location.toLowerCase().includes(location.toLowerCase()) &&
        (experience === "Any experience" ||
          person.experienceLevel.toLowerCase().includes(experience.toLowerCase())) &&
        (availability === "Any availability" ||
          person.availability.toLowerCase().includes(availability.toLowerCase())) &&
        (arrangement === "Any arrangement" ||
          person.arrangement.toLowerCase().includes(arrangement.toLowerCase()))
      );
    });
    return [...filtered].sort((a, b) =>
      sort === "Recently active"
        ? b.updatedAt.localeCompare(a.updatedAt)
        : b.completeness - a.completeness,
    );
  }, [talent, arrangement, availability, experience, location, profession, query, sort]);

  const reset = () => {
    setQuery("");
    setProfession("All professions");
    setLocation("");
    setExperience("Any experience");
    setAvailability("Any availability");
    setArrangement("Any arrangement");
  };

  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="DISCOVER TALENT"
        title="Find people who can move the work forward."
        copy="Explore professional profiles shared for employer discovery. Private contact details stay protected."
      />
      <section className="talent-search">
        <div>
          <Search size={20} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, profession, title, skill or keyword"
          />
        </div>
        <Button type="button">Search talent</Button>
      </section>
      <div className="profession-chips">
        {professionChips.map((item) => (
          <button
            key={item}
            className={profession === item ? "active" : ""}
            onClick={() => setProfession(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <section className="talent-layout">
        <aside className="filter-panel talent-filters">
          <div>
            <strong>Filters</strong>
            <button onClick={reset}>Reset</button>
          </div>
          <label>Location</label>
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="City or country"
          />
          <label>Experience level</label>
          <select value={experience} onChange={(event) => setExperience(event.target.value)}>
            <option>Any experience</option>
            <option>Entry</option>
            <option>Mid</option>
            <option>Senior</option>
            <option>Lead</option>
          </select>
          <label>Availability</label>
          <select value={availability} onChange={(event) => setAvailability(event.target.value)}>
            <option>Any availability</option>
            <option>Available</option>
            <option>Open</option>
            <option>Actively looking</option>
          </select>
          <label>Work arrangement</label>
          <select value={arrangement} onChange={(event) => setArrangement(event.target.value)}>
            <option>Any arrangement</option>
            <option>Remote</option>
            <option>Hybrid</option>
            <option>On-site</option>
          </select>
        </aside>
        <div className="talent-results">
          <div className="result-head">
            <div>
              <h2>Discoverable professionals</h2>
              <p>
                {results.length} {results.length === 1 ? "profile matches" : "profiles match"} your
                search
              </p>
            </div>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              <option>Best match</option>
              <option>Recently active</option>
            </select>
          </div>
          {loadingTalent ? (
            <div className="talent-loading">
              {[1, 2, 3, 4].map((item) => (
                <span key={item} />
              ))}
            </div>
          ) : results.length ? (
            <div className="talent-grid">
              {results.map((person) => (
                <TalentCard
                  key={person.id}
                  person={person}
                  shortlisted={shortlisted.includes(person.id)}
                  openProfessional={openProfessional}
                  toggleShortlist={toggleShortlist}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state panel">
              <Search size={28} />
              <h3>
                {talent.length === 0
                  ? "No discoverable profiles yet"
                  : "No matching professionals"}
              </h3>
              <p>
                {talent.length === 0
                  ? "Professionals appear here once they enable Employer visibility in My Profile or Settings."
                  : "Try removing a filter or searching a broader skill or profession."}
              </p>
              {talent.length > 0 && <Button onClick={reset}>Reset search</Button>}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function EmployerTalentProfile({
  go,
  personId,
  talent,
  jobsList,
  organisationName,
  shortlisted,
  toggleShortlist,
  startConversation,
}: {
  go: (page: Page) => void;
  personId: string | null;
  talent: TalentProfile[];
  jobsList: EmployerJob[];
  organisationName: string;
  shortlisted: boolean;
  toggleShortlist: () => void;
  startConversation: (
    professionalId: string,
    options?: { jobId?: number; initialMessage?: string },
  ) => Promise<void>;
}) {
  const [person, setPerson] = useState<TalentProfile | null>(
    () => talent.find((item) => item.id === personId) ?? null,
  );
  const [loading, setLoading] = useState(!person && Boolean(personId));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteJobId, setInviteJobId] = useState<string>("");
  const [inviteText, setInviteText] = useState("");
  const [sendingInvite, setSendingInvite] = useState(false);

  useEffect(() => {
    const cached = talent.find((item) => item.id === personId) ?? null;
    if (cached) setPerson(cached);
    if (!personId) {
      setPerson(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(!cached);
    void apiRequest<{ professional: TalentProfile }>(`/api/employer/talent/${personId}`)
      .then(({ professional }) => {
        if (active) setPerson(professional);
      })
      .catch(() => {
        if (active && !cached) setPerson(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [personId, talent]);

  if (loading) {
    return (
      <main className="app-page employer-page">
        <p>Loading profile…</p>
      </main>
    );
  }

  if (!person) {
    return (
      <main className="app-page employer-page">
        <button className="back-link" onClick={() => go("talent")}>
          <ArrowLeft size={16} /> Back to talent
        </button>
        <div className="empty-state panel" style={{ marginTop: 16 }}>
          <h3>Profile not available</h3>
          <p>This professional may have turned off employer visibility.</p>
          <Button onClick={() => go("talent")}>Browse Discover Talent</Button>
        </div>
      </main>
    );
  }

  const activeVacancies = jobsList.filter((j) => j.status === "Active");

  return (
    <main className="app-page employer-page">
      <button className="back-link" onClick={() => go("talent")}>
        <ArrowLeft size={16} /> Back to talent
      </button>
      <section className="talent-profile-head panel">
        <span className="talent-avatar xl" style={{ background: avatarColorFor(person.id) }}>
          {initialsOf(person.name)}
        </span>
        <div>
          <span className="availability-badge">{person.availability}</span>
          <h1>{person.name}</h1>
          <p>{person.headline}</p>
          <div className="talent-meta">
            <span>
              <MapPin size={13} /> {person.location}
            </span>
            <span>
              <BriefcaseBusiness size={13} /> {person.experienceLevel}
            </span>
            <span>
              <Eye size={13} /> Discoverable profile
            </span>
          </div>
        </div>
        <div className="detail-actions">
          <Button onClick={toggleShortlist}>
            {shortlisted ? <Check size={15} /> : <BookOpen size={15} />}
            {shortlisted ? "Shortlisted" : "Shortlist professional"}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              const firstJob = activeVacancies[0];
              setInviteJobId(firstJob ? String(firstJob.id) : "");
              setInviteText(
                `Hi ${person.name}, your experience appears relevant to ${firstJob ? `our ${firstJob.title} role` : "a role"} at ${organisationName || "our team"}. We'd like to invite you to review it.`,
              );
              setInviteOpen(true);
            }}
          >
            Invite to apply
          </Button>
          <button
            className="contact-link"
            onClick={() => void startConversation(person.id)}
          >
            <MessageSquareText size={15} /> Message professional
          </button>
        </div>
      </section>
      <section className="talent-profile-grid">
        <div className="profile-sections">
          <article className="panel">
            <span>PROFESSIONAL SUMMARY</span>
            <p>{person.summary || "No summary shared yet."}</p>
          </article>
          <article className="panel">
            <span>SKILLS & EXPERTISE</span>
            <p>{person.skills.length > 0 ? person.skills.join(" · ") : "No skills listed yet."}</p>
          </article>
          <article className="panel">
            <span>WORK EXPERIENCE</span>
            {person.experience.length === 0 ? (
              <p>Experience level: {person.experienceLevel}</p>
            ) : (
              person.experience.map((exp, i) => (
                <div key={i} style={{ marginTop: i === 0 ? 6 : 12 }}>
                  <b>{exp.role}</b>
                  {exp.employer && ` · ${exp.employer}`}
                  {(exp.start || exp.end) && (
                    <small style={{ display: "block", color: "var(--muted)" }}>
                      {[exp.start, exp.end].filter(Boolean).join(" – ")}
                    </small>
                  )}
                  {exp.description && <p style={{ marginTop: 4 }}>{exp.description}</p>}
                </div>
              ))
            )}
          </article>
          <article className="panel">
            <span>EDUCATION</span>
            {person.education.length === 0 ? (
              <p>{person.educationSummary}</p>
            ) : (
              person.education.map((edu, i) => (
                <div key={i} style={{ marginTop: i === 0 ? 6 : 10 }}>
                  <b>{edu.qualification}</b>
                  <p>{[edu.institution, edu.year].filter(Boolean).join(" · ")}</p>
                </div>
              ))
            )}
          </article>
          <article className="panel">
            <span>CERTIFICATIONS</span>
            {person.certifications.length === 0 ? (
              <p>No certifications have been shared publicly.</p>
            ) : (
              person.certifications.map((cert, i) => (
                <p key={i}>
                  <b>{cert.name}</b>
                  {cert.issuer ? ` · ${cert.issuer}` : ""}
                  {cert.year ? ` (${cert.year})` : ""}
                </p>
              ))
            )}
          </article>
          <article className="panel">
            <span>PROJECTS & PORTFOLIO</span>
            {person.projects.length === 0 && !person.portfolioLinks ? (
              <p>No public portfolio shared.</p>
            ) : (
              <>
                {person.projects.map((proj, i) => (
                  <div key={i} style={{ marginTop: i === 0 ? 6 : 10 }}>
                    <b>{proj.title}</b>
                    {proj.summary && <p>{proj.summary}</p>}
                  </div>
                ))}
                {person.portfolioLinks && <p style={{ marginTop: 8 }}>{person.portfolioLinks}</p>}
              </>
            )}
          </article>
          <article className="panel">
            <span>LANGUAGES</span>
            <p>{person.languages || "Not specified"}</p>
          </article>
          <article className="panel">
            <span>CAREER INTERESTS</span>
            <p>
              {[person.profession, person.arrangement, person.employmentTypes.join(", ")]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </article>
        </div>
        <aside>
          <div className="panel employer-match-card">
            <span>PROFILE HIGHLIGHTS</span>
            <h2>Public discovery summary</h2>
            {[
              `Profession: ${person.profession}`,
              `Experience level: ${person.experienceLevel}`,
              person.skills.length > 0
                ? `${person.skills.slice(0, 3).join(", ")} shared publicly`
                : "Public profile active",
              `Work arrangement: ${person.arrangement}`,
            ].map((item) => (
              <p key={item}>
                <CheckCircle2 size={15} /> {item}
              </p>
            ))}
            <small>
              Search alignment is informational and does not verify credentials or guarantee
              suitability.
            </small>
          </div>
          <div className="panel privacy-card">
            <LockKeyhole size={18} />
            <div>
              <b>Public profile information</b>
              <p>
                Private email, phone number and unpublished documents are not visible. Only details
                the professional opted to share appear here.
              </p>
            </div>
          </div>
        </aside>
      </section>
      {inviteOpen && (
        <div className="modal-backdrop">
          <section className="application-modal">
            <button className="modal-close" onClick={() => setInviteOpen(false)}>
              <X size={18} />
            </button>
            <span className="auth-kicker">INVITE TO APPLY</span>
            <h2>Invite {person.name}.</h2>
            <p>Select an active vacancy and include a short, respectful message.</p>
            <label>
              Job opportunity
              <select
                value={inviteJobId}
                onChange={(event) => setInviteJobId(event.target.value)}
              >
                {activeVacancies.length > 0 ? (
                  activeVacancies.map((job) => (
                    <option key={job.id} value={String(job.id)}>
                      {job.title}
                    </option>
                  ))
                ) : (
                  <option value="">General opportunity</option>
                )}
              </select>
            </label>
            <label>
              Message
              <textarea
                value={inviteText}
                onChange={(event) => setInviteText(event.target.value)}
              />
            </label>
            <Button
              disabled={sendingInvite}
              onClick={async () => {
                setSendingInvite(true);
                try {
                  await startConversation(person.id, {
                    jobId: inviteJobId ? Number(inviteJobId) : undefined,
                    initialMessage: inviteText.trim() || undefined,
                  });
                  setInviteOpen(false);
                } finally {
                  setSendingInvite(false);
                }
              }}
            >
              {sendingInvite ? "Sending..." : "Send invitation"}
            </Button>
          </section>
        </div>
      )}
    </main>
  );
}

const jobCategories = [
  "Product and UI/UX Design",
  "Software Development",
  "Finance and Accounting",
  "Digital Marketing",
];
const jobLevels = ["Entry level", "Mid-level", "Senior", "Leadership"];

function PostJob({
  go,
  publishJob,
  organisationName,
}: {
  go: (page: Page) => void;
  publishJob: (input: Record<string, unknown>) => Promise<void>;
  organisationName: string;
}) {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(jobCategories[0]);
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("Full-time");
  const [workMode, setWorkMode] = useState("Hybrid");
  const [experienceLevel, setExperienceLevel] = useState("Mid-level");
  const [description, setDescription] = useState("");
  const [skills, setSkills] = useState("");
  const [deadline, setDeadline] = useState("");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [positions, setPositions] = useState("1");
  const [responsibilities, setResponsibilities] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const steps = ["Job information", "Description", "Compensation & application", "Review & publish"];
  const canContinue =
    step === 1
      ? title.trim().length > 0 && location.trim().length > 0
      : step === 2
        ? description.trim().length > 0
        : true;

  const publish = async () => {
    setError(null);
    setBusy(true);
    try {
      await publishJob({
        title: title.trim(),
        category,
        location: location.trim(),
        workMode,
        employmentType,
        experienceLevel,
        description: description.trim(),
        skills: skills
          .split(",")
          .map((skill) => skill.trim())
          .filter(Boolean),
        deadline: deadline || null,
        salaryMin: salaryMin === "" ? undefined : Number(salaryMin),
        salaryMax: salaryMax === "" ? undefined : Number(salaryMax),
        positions: Number(positions) || 1,
        responsibilities: responsibilities.trim(),
        qualifications: qualifications.trim(),
        additionalInstructions: additionalInstructions.trim(),
      });
      setPublished(true);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (published) {
    return (
      <main className="app-page employer-page">
        <div className="publish-success panel">
          <CheckCircle2 size={42} />
          <span className="auth-kicker">JOB PUBLISHED</span>
          <h1>Your opportunity is live.</h1>
          <p>{title} is now visible to professionals and listed in My Job Listings.</p>
          <div>
            <Button onClick={() => go("employer-jobs")}>Manage job listings</Button>
            <Button variant="secondary" onClick={() => go("talent")}>
              Discover talent
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="POST A JOB"
        title="Publish an opportunity with clarity."
        copy="A guided workflow helps professionals understand the role before they apply."
      />
      <div className="post-job-progress">
        {steps.map((label, index) => (
          <button
            key={label}
            className={step === index + 1 ? "active" : step > index + 1 ? "complete" : ""}
            onClick={() => setStep(index + 1)}
          >
            <span>{step > index + 1 ? <Check size={13} /> : index + 1}</span>
            <b>{label}</b>
          </button>
        ))}
      </div>
      <section className="post-job-card panel">
        <div className="step-count">STEP {step} OF 4</div>
        <h2>{steps[step - 1]}</h2>
        {step === 1 && (
          <div className="job-form-grid">
            <label>
              Job title
              <input required value={title} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label>
              Profession or category
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {jobCategories.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Organisation
              <input value={organisationName} readOnly />
            </label>
            <label>
              Job location
              <input
                required
                value={location}
                placeholder="e.g. Harare, Zimbabwe"
                onChange={(event) => setLocation(event.target.value)}
              />
            </label>
            <label>
              Employment type
              <select value={employmentType} onChange={(event) => setEmploymentType(event.target.value)}>
                <option>Full-time</option>
                <option>Part-time</option>
                <option>Contract</option>
                <option>Internship</option>
              </select>
            </label>
            <label>
              Work arrangement
              <select value={workMode} onChange={(event) => setWorkMode(event.target.value)}>
                <option>Hybrid</option>
                <option>Remote</option>
                <option>On-site</option>
              </select>
            </label>
            <label>
              Experience level
              <select value={experienceLevel} onChange={(event) => setExperienceLevel(event.target.value)}>
                {jobLevels.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        {step === 2 && (
          <div className="job-form-stack">
            <label>
              Job description
              <textarea
                required
                rows={8}
                value={description}
                placeholder="Describe the role, responsibilities and what a successful candidate looks like."
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label>
              Required skills
              <input
                value={skills}
                placeholder="Product design, UX research, Figma"
                onChange={(event) => setSkills(event.target.value)}
              />
              <small>Separate skills with commas. Up to 10.</small>
            </label>
            <label>
              Responsibilities
              <textarea
                rows={4}
                maxLength={3000}
                value={responsibilities}
                placeholder="One responsibility per line"
                onChange={(event) => setResponsibilities(event.target.value)}
              />
            </label>
            <label>
              Qualifications and experience
              <textarea
                rows={3}
                maxLength={3000}
                value={qualifications}
                onChange={(event) => setQualifications(event.target.value)}
              />
            </label>
            <label>
              Additional instructions for applicants
              <textarea
                rows={2}
                maxLength={3000}
                value={additionalInstructions}
                placeholder="Portfolio, work samples or questions applicants should prepare."
                onChange={(event) => setAdditionalInstructions(event.target.value)}
              />
            </label>
          </div>
        )}
        {step === 3 && (
          <div className="job-form-grid">
            <label>
              Salary minimum (optional)
              <input
                type="number"
                min={0}
                value={salaryMin}
                onChange={(event) => setSalaryMin(event.target.value)}
              />
            </label>
            <label>
              Salary maximum (optional)
              <input
                type="number"
                min={0}
                value={salaryMax}
                onChange={(event) => setSalaryMax(event.target.value)}
              />
            </label>
            <label>
              Number of positions
              <input
                type="number"
                min={1}
                max={50}
                value={positions}
                onChange={(event) => setPositions(event.target.value)}
              />
            </label>
            <label>
              Application deadline
              <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
              <small>Leave empty if the role stays open.</small>
            </label>
          </div>
        )}
        {step === 4 && (
          <div className="job-review">
            <div>
              <span>JOB TITLE</span>
              <h3>{title}</h3>
              <p>
                {organisationName || "Your organisation"} · {location} · {workMode} · {employmentType}
              </p>
            </div>
            <div>
              <span>PROFESSION</span>
              <b>{category}</b>
            </div>
            <div>
              <span>EXPERIENCE</span>
              <b>{experienceLevel}</b>
            </div>
            <div>
              <span>SALARY</span>
              <b>
                {salaryMin || salaryMax
                  ? `${salaryMin || "—"} to ${salaryMax || "—"}`
                  : "Not stated"}
              </b>
            </div>
            <div>
              <span>POSITIONS</span>
              <b>{positions || "1"}</b>
            </div>
            <div>
              <span>DEADLINE</span>
              <b>{deadline || "No deadline"}</b>
            </div>
            <div className="notice compact">
              <ShieldCheck size={17} /> Review all information before publishing. You can pause or close
              the listing later.
            </div>
          </div>
        )}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <div className="post-job-actions">
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => (step > 1 ? setStep(step - 1) : go("employer-jobs"))}
          >
            {step > 1 && <ArrowLeft size={15} />}
            {step > 1 ? "Back" : "Cancel"}
          </Button>
          <div>
            {step === 4 && (
              <Button variant="secondary" disabled title="Drafts are coming soon">
                Save as draft
              </Button>
            )}
            <Button
              disabled={!canContinue || busy}
              onClick={() => (step < 4 ? setStep(step + 1) : void publish())}
            >
              {step < 4 ? "Continue" : busy ? "Publishing…" : "Publish job"} <ArrowRight size={15} />
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}

function EmployerJobListings({
  go,
  jobsList,
  updateJob,
}: {
  go: (page: Page) => void;
  jobsList: EmployerJob[];
  updateJob: (id: number, status: EmployerJob["status"]) => void;
}) {
  const [filter, setFilter] = useState("All");
  const statusForFilter = (value: string) => (value === "Drafts" ? "Draft" : value);
  const filtered = jobsList.filter(
    (job) => filter === "All" || job.status === statusForFilter(filter),
  );
  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="MY JOB LISTINGS"
        title="Manage every open opportunity."
        copy="Review performance, applicants and listing status from one place."
        action={
          <Button onClick={() => go("post-job")}>
            <Plus size={16} /> Post a job
          </Button>
        }
      />
      <div className="application-tabs">
        {["All", "Drafts", "Active", "Paused", "Closed"].map((item) => (
          <button
            key={item}
            className={filter === item ? "active" : ""}
            onClick={() => setFilter(item)}
          >
            {item}
            <span>
              {item === "All"
                ? jobsList.length
                : jobsList.filter((job) => job.status === statusForFilter(item)).length}
            </span>
          </button>
        ))}
      </div>
      <section className="employer-listings">
        {filtered.map((job) => (
          <article className="employer-job-card panel" key={job.id}>
            <div>
              <span className={`listing-status ${job.status.toLowerCase()}`}>{job.status}</span>
              <h3>{job.title}</h3>
              <p>{job.profession}</p>
            </div>
            <span>
              <small>Published</small>
              <b>{job.published}</b>
            </span>
            <span>
              <small>Deadline</small>
              <b>{job.deadline}</b>
            </span>
            <span>
              <small>Applicants</small>
              <b>{job.applicants}</b>
            </span>
            <div className="listing-actions">
              <Button variant="secondary" onClick={() => go("employer-applications")}>
                View applicants
              </Button>
              <button onClick={() => go("post-job")}>Edit</button>
              <button onClick={() => go("post-job")}>Preview</button>
              <button
                onClick={() => updateJob(job.id, job.status === "Active" ? "Paused" : "Active")}
              >
                {job.status === "Active" ? "Pause" : "Republish"}
              </button>
              <button onClick={() => updateJob(job.id, "Closed")}>Close</button>
            </div>
          </article>
        ))}
        {!filtered.length && (
          <div className="empty-state panel">
            <BriefcaseBusiness size={28} />
            <h3>No {filter.toLowerCase()} listings</h3>
            <p>Listings with this status will appear here.</p>
          </div>
        )}
      </section>
    </main>
  );
}

function EmployerApplications({
  go,
  jobsList,
  applicants,
  setApplicants,
  onRefresh,
  startConversation,
}: {
  go: (page: Page) => void;
  jobsList: EmployerJob[];
  applicants: EmployerApplicant[];
  setApplicants: React.Dispatch<React.SetStateAction<EmployerApplicant[]>>;
  onRefresh: () => Promise<void>;
  startConversation: (
    professionalId: string,
    options?: { jobId?: number; initialMessage?: string },
  ) => Promise<void>;
}) {
  const [jobFilter, setJobFilter] = useState("All jobs");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [selected, setSelected] = useState<number | null>(null);
  const [previewCvId, setPreviewCvId] = useState<number | null>(null);
  const [draftStatus, setDraftStatus] = useState<EmployerApplicationStatus>("Submitted");
  const [draftNote, setDraftNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");

  const jobTitles = Array.from(
    new Set([...jobsList.map((j) => j.title), ...applicants.map((a) => a.jobTitle)]),
  );

  const filtered = applicants.filter(
    (application) =>
      (jobFilter === "All jobs" || application.jobTitle === jobFilter) &&
      (statusFilter === "All statuses" || application.status === statusFilter),
  );
  const active = applicants.find((item) => item.id === selected) ?? null;
  const previewCv = applicants.find((item) => item.id === previewCvId) ?? null;

  useEffect(() => {
    if (active) {
      setDraftStatus(active.status);
      setDraftNote(active.employerNote);
      setSaveError("");
      setSaveNotice("");
    }
  }, [active?.id]);

  const statuses: EmployerApplicationStatus[] = [
    "Submitted",
    "Under Review",
    "Shortlisted",
    "Interview",
    "Successful",
    "Unsuccessful",
  ];

  const saveReview = async () => {
    if (!active) return;
    setSaving(true);
    setSaveError("");
    setSaveNotice("");
    try {
      const { application } = await apiRequest<{ application: EmployerApplicant }>(
        `/api/employer/applications/${active.id}`,
        { status: draftStatus, employerNote: draftNote },
        "PATCH",
      );
      setApplicants((current) =>
        current.map((item) => (item.id === application.id ? application : item)),
      );
      setSaveNotice("Review saved.");
      void onRefresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Could not save this review.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="APPLICATION MANAGEMENT"
        title="Review people, not just documents."
        copy="Manage applicants by vacancy, update progress and keep internal notes."
      />
      <div className="employer-application-filters">
        <select value={jobFilter} onChange={(event) => setJobFilter(event.target.value)}>
          <option>All jobs</option>
          {jobTitles.map((title) => (
            <option key={title}>{title}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option>All statuses</option>
          {statuses.map((status) => (
            <option key={status}>{status}</option>
          ))}
        </select>
        <span>
          {filtered.length} {filtered.length === 1 ? "applicant" : "applicants"}
        </span>
      </div>
      {filtered.length === 0 ? (
        <section className="panel empty-state" style={{ padding: "40px 24px", textAlign: "center" }}>
          <h3>{applicants.length === 0 ? "No applications yet" : "No applicants match these filters"}</h3>
          <p>
            {applicants.length === 0
              ? "When professionals apply directly to one of your published vacancies, they will appear here."
              : "Try clearing the vacancy or status filter to view all applicants."}
          </p>
          {applicants.length === 0 && (
            <div style={{ marginTop: 14 }}>
              <Button onClick={() => go("post-job")}>
                <Plus size={15} /> Post a job
              </Button>
            </div>
          )}
        </section>
      ) : (
        <section className="employer-applicant-grid">
          {filtered.map((application) => (
            <article className="applicant-card panel" key={application.id}>
              <div>
                <span
                  className="talent-avatar"
                  style={{ background: jobColors[application.id % jobColors.length] }}
                >
                  {initialsOf(application.applicantName)}
                </span>
                <span>
                  <h3>{application.applicantName}</h3>
                  <p>{application.headline}</p>
                </span>
              </div>
              <span
                className={`listing-status ${application.status.toLowerCase().replace(" ", "-")}`}
              >
                {application.status}
              </span>
              <dl>
                <div>
                  <dt>Applied for</dt>
                  <dd>{application.jobTitle}</dd>
                </div>
                <div>
                  <dt>Applied</dt>
                  <dd>{displayDate(application.applied)}</dd>
                </div>
                <div>
                  <dt>Experience</dt>
                  <dd>{application.experienceLevel}</dd>
                </div>
              </dl>
              <div className="skill-row">
                {application.skills.slice(0, 3).map((skill) => (
                  <span key={skill}>{skill}</span>
                ))}
              </div>
              <div>
                <Button variant="secondary" onClick={() => setPreviewCvId(application.id)}>
                  View CV
                </Button>
                <button onClick={() => setSelected(application.id)}>
                  Review application <ArrowRight size={14} />
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {active && (
        <div className="modal-backdrop">
          <section className="application-detail-modal" role="dialog" aria-modal="true">
            <button className="modal-close" onClick={() => setSelected(null)}>
              <X size={18} />
            </button>
            <span className="auth-kicker">APPLICANT REVIEW</span>
            <h2>{active.applicantName}</h2>
            <p>{active.headline}</p>
            <div className="application-detail-grid">
              <span>
                <small>Vacancy</small>
                <b>{active.jobTitle}</b>
              </span>
              <span>
                <small>Application date</small>
                <b>{displayDate(active.applied)}</b>
              </span>
              <span>
                <small>Experience</small>
                <b>{active.experienceLevel}</b>
              </span>
              <span>
                <small>Submitted CV</small>
                <b>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setPreviewCvId(active.id)}
                  >
                    {active.cvLabel} · Preview
                  </button>
                </b>
              </span>
            </div>
            <label>
              Status
              <select
                value={draftStatus}
                onChange={(event) => {
                  setDraftStatus(event.target.value as EmployerApplicationStatus);
                  setSaveNotice("");
                }}
              >
                {statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <label>
              Internal notes
              <textarea
                value={draftNote}
                onChange={(event) => {
                  setDraftNote(event.target.value);
                  setSaveNotice("");
                }}
                placeholder="Visible only to your hiring team."
              />
            </label>
            {saveError && <p className="field-error">{saveError}</p>}
            {saveNotice && <p className="field-hint">{saveNotice}</p>}
            <div className="modal-button-row">
              <Button onClick={() => void saveReview()} disabled={saving}>
                {saving ? "Saving..." : "Save review"}
              </Button>
              <Button variant="secondary" onClick={() => setPreviewCvId(active.id)}>
                View submitted CV
              </Button>
            </div>
            <button
              className="contact-link"
              onClick={() => void startConversation(active.applicantId, { jobId: active.jobId })}
            >
              <MessageSquareText size={15} /> Contact applicant
            </button>
            <div className="form-note">
              <LockKeyhole size={15} /> Internal notes stay private to your hiring team. Status
              changes update the applicant&apos;s Applications screen automatically.
            </div>
          </section>
        </div>
      )}
      {previewCv && (
        <div className="modal-backdrop">
          <section
            className="application-detail-modal"
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 780, maxHeight: "90vh", overflowY: "auto" }}
          >
            <button className="modal-close" onClick={() => setPreviewCvId(null)}>
              <X size={18} />
            </button>
            <span className="auth-kicker">SUBMITTED CV</span>
            <h2>{previewCv.applicantName}</h2>
            <p>
              {previewCv.cvLabel} · Applied for {previewCv.jobTitle}
            </p>
            {previewCv.cvFileName && (
              <div style={{ marginBottom: 14 }}>
                <a
                  className="button secondary"
                  href={`/api/employer/applications/${previewCv.id}/cv-file?view=1`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText size={15} /> Open original file ({previewCv.cvFileName})
                </a>
              </div>
            )}
            {previewCv.cvContent ? (
              <article className="cv-paper" style={{ width: "100%", margin: "8px 0 0" }}>
                <header>
                  <h1>{(previewCv.cvContent.personal.fullName || previewCv.applicantName).toUpperCase()}</h1>
                  <p>{(previewCv.cvContent.personal.headline || previewCv.headline).toUpperCase()}</p>
                  <span>
                    {[
                      previewCv.cvContent.personal.location || previewCv.location,
                      previewCv.cvContent.personal.email,
                      previewCv.cvContent.personal.website,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </header>
                {previewCv.cvContent.summary && (
                  <section className="paper-section">
                    <h2>PROFESSIONAL SUMMARY</h2>
                    <p>{previewCv.cvContent.summary}</p>
                  </section>
                )}
                {previewCv.cvContent.experience.length > 0 && (
                  <section className="paper-section">
                    <h2>WORK EXPERIENCE</h2>
                    {previewCv.cvContent.experience.map((role, index) => (
                      <div className="paper-role" key={index}>
                        <div>
                          <b>{role.role}</b>
                          <span>{[role.start, role.end].filter(Boolean).join(" – ")}</span>
                        </div>
                        <small>{role.employer}</small>
                        {role.description && <p>{role.description}</p>}
                      </div>
                    ))}
                  </section>
                )}
                <section className="paper-section columns">
                  <div>
                    <h2>EDUCATION</h2>
                    {previewCv.cvContent.education.length === 0 ? (
                      <p>Not listed</p>
                    ) : (
                      previewCv.cvContent.education.map((item, index) => (
                        <div key={index} style={{ marginBottom: 8 }}>
                          <b>{item.qualification}</b>
                          <p>
                            {[item.institution, item.year].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                  <div>
                    <h2>SKILLS</h2>
                    <p>
                      {previewCv.cvContent.skills.length > 0
                        ? previewCv.cvContent.skills.join(" · ")
                        : previewCv.skills.join(" · ") || "Not listed"}
                    </p>
                  </div>
                </section>
                {(previewCv.cvContent.customSections ?? []).map((sec, index) => (
                  <section className="paper-section" key={`${sec.title}-${index}`}>
                    <h2>{sec.title.toUpperCase()}</h2>
                    <p>{sec.content}</p>
                  </section>
                ))}
              </article>
            ) : (
              <div className="panel" style={{ padding: 20, marginTop: 12 }}>
                <p>
                  No structured CV text was stored for this submission.
                  {previewCv.cvFileName
                    ? " Use the Open original file button above to view the uploaded document."
                    : ""}
                </p>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function ShortlistedTalent({
  entries,
  toggleShortlist,
  saveNote,
  openProfessional,
}: {
  entries: ShortlistEntry[];
  toggleShortlist: (id: string) => void;
  saveNote: (id: string, note: string, listName: string) => Promise<void>;
  openProfessional: (id: string) => void;
}) {
  const [list, setList] = useState("All saved talent");
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [draftLists, setDraftLists] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const listNames = ["All saved talent", "Product & Design", "Future opportunities"];
  const visible =
    list === "All saved talent"
      ? entries
      : entries.filter((entry) => entry.listName === list);

  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="SHORTLISTED TALENT"
        title="Keep promising people in view."
        copy="Organise saved professionals, add private notes and return to their public profiles."
      />
      <div className="application-tabs">
        {listNames.map((item) => {
          const count =
            item === "All saved talent"
              ? entries.length
              : entries.filter((e) => e.listName === item).length;
          return (
            <button
              key={item}
              className={list === item ? "active" : ""}
              onClick={() => setList(item)}
            >
              {item}
              <span>{count}</span>
            </button>
          );
        })}
      </div>
      {visible.length ? (
        <div className="talent-grid">
          {visible.map((entry) => {
            const person = entry.profile;
            const noteVal = draftNotes[entry.professionalId] ?? entry.note;
            const listVal = draftLists[entry.professionalId] ?? entry.listName;
            const dirty = noteVal !== entry.note || listVal !== entry.listName;
            return (
              <article className="talent-card panel" key={entry.professionalId}>
                <div className="talent-card-head">
                  <span
                    className="talent-avatar large"
                    style={{ background: avatarColorFor(person.id) }}
                  >
                    {initialsOf(person.name)}
                  </span>
                  <div>
                    <h3>{person.name}</h3>
                    <p>{person.headline}</p>
                  </div>
                </div>
                <div className="talent-meta">
                  <span>
                    <Clock3 size={13} /> Saved {displayDate(entry.savedAt)}
                  </span>
                  <span>{person.availability}</span>
                </div>
                <label className="shortlist-note">
                  List
                  <select
                    value={listVal}
                    onChange={(event) =>
                      setDraftLists((curr) => ({
                        ...curr,
                        [entry.professionalId]: event.target.value,
                      }))
                    }
                  >
                    {listNames.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                <label className="shortlist-note">
                  Private note
                  <textarea
                    value={noteVal}
                    placeholder="Add a private note for your hiring team..."
                    onChange={(event) =>
                      setDraftNotes((curr) => ({
                        ...curr,
                        [entry.professionalId]: event.target.value,
                      }))
                    }
                  />
                </label>
                <div className="talent-card-foot">
                  <button
                    className="remove-saved"
                    onClick={() => toggleShortlist(entry.professionalId)}
                  >
                    Remove
                  </button>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {dirty && (
                      <Button
                        disabled={savingId === entry.professionalId}
                        onClick={async () => {
                          setSavingId(entry.professionalId);
                          await saveNote(entry.professionalId, noteVal, listVal);
                          setSavingId(null);
                          setSavedId(entry.professionalId);
                          window.setTimeout(() => setSavedId(null), 1600);
                        }}
                      >
                        {savingId === entry.professionalId ? "Saving..." : "Save note"}
                      </Button>
                    )}
                    {!dirty && savedId === entry.professionalId && (
                      <small style={{ color: "var(--muted)" }}>Saved</small>
                    )}
                    <Button variant="secondary" onClick={() => openProfessional(person.id)}>
                      View profile
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state panel">
          <BookOpen size={28} />
          <h3>No shortlisted professionals</h3>
          <p>Save professionals from Discover Talent to review them here.</p>
        </div>
      )}
    </main>
  );
}

type ConversationSummary = {
  id: number;
  counterpartId: string;
  counterpartName: string;
  counterpartSubtitle: string;
  jobTitle: string | null;
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
};

type ChatMessage = {
  id: number;
  senderId: string;
  senderName: string;
  fromSelf: boolean;
  body: string;
  createdAt: string;
};

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MessagesInbox({
  role,
  initialConversationId,
  openProfessional,
  jobsList,
}: {
  role: "employer" | "professional";
  initialConversationId?: number | null;
  openProfessional?: (id: string) => void;
  jobsList?: EmployerJob[];
}) {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<number | null>(initialConversationId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const loadList = async (preferredId?: number | null) => {
    try {
      const { conversations: list } = await apiRequest<{ conversations: ConversationSummary[] }>(
        "/api/messages/conversations",
      );
      setConversations(list);
      setActiveId((current) => {
        const target = preferredId ?? current;
        if (target && list.some((item) => item.id === target)) return target;
        return list[0]?.id ?? null;
      });
    } catch {
      setConversations([]);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadList(initialConversationId ?? null);
  }, [initialConversationId]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let mounted = true;
    setLoadingThread(true);
    void apiRequest<{ messages: ChatMessage[] }>(`/api/messages/conversations/${activeId}`)
      .then(({ messages: thread }) => {
        if (!mounted) return;
        setMessages(thread);
        setConversations((current) =>
          current.map((item) => (item.id === activeId ? { ...item, unreadCount: 0 } : item)),
        );
      })
      .catch(() => {
        if (mounted) setMessages([]);
      })
      .finally(() => {
        if (mounted) setLoadingThread(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeId]);

  const active = conversations.find((item) => item.id === activeId) ?? null;

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeId || !draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const { message } = await apiRequest<{ message: ChatMessage }>(
        `/api/messages/conversations/${activeId}`,
        { body: draft.trim() },
      );
      setMessages((current) => [...current, message]);
      setDraft("");
      void loadList(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  return (
    <main className={role === "employer" ? "app-page employer-page" : "app-page"}>
      <PageHeader
        eyebrow="MESSAGES"
        title={
          role === "employer"
            ? "Conversations with professionals."
            : "Conversations with employers."
        }
        copy={
          role === "employer"
            ? "Message applicants and discoverable professionals directly from your hiring workspace."
            : "Read invitations and reply directly to hiring teams who reach out to you."
        }
      />
      {loadingList ? (
        <div className="panel" style={{ padding: 28 }}>
          <p>Loading conversations…</p>
        </div>
      ) : conversations.length === 0 ? (
        <div className="empty-state panel" style={{ padding: "40px 24px", textAlign: "center" }}>
          <MessageSquareText size={28} />
          <h3>No conversations yet</h3>
          <p>
            {role === "employer"
              ? "Start a conversation from any applicant review or discoverable professional profile."
              : "When an employer reaches out about a role or application, your conversation will appear here."}
          </p>
        </div>
      ) : (
        <section className="messages-layout panel">
          <aside>
            {conversations.map((item) => (
              <button
                key={item.id}
                className={activeId === item.id ? "active" : ""}
                onClick={() => setActiveId(item.id)}
              >
                <span
                  className="talent-avatar"
                  style={{ background: avatarColorFor(item.counterpartId) }}
                >
                  {initialsOf(item.counterpartName)}
                </span>
                <span>
                  <b>{item.counterpartName}</b>
                  <small>{item.lastMessage}</small>
                </span>
                {item.unreadCount > 0 && <i />}
              </button>
            ))}
          </aside>
          {active && (
            <div className="message-thread">
              <header>
                {role === "employer" && openProfessional ? (
                  <button onClick={() => openProfessional(active.counterpartId)}>
                    <span
                      className="talent-avatar"
                      style={{ background: avatarColorFor(active.counterpartId) }}
                    >
                      {initialsOf(active.counterpartName)}
                    </span>
                    <span>
                      <b>{active.counterpartName}</b>
                      <small>
                        {[active.counterpartSubtitle, active.jobTitle].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                  </button>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <span
                      className="talent-avatar"
                      style={{ background: avatarColorFor(active.counterpartId) }}
                    >
                      {initialsOf(active.counterpartName)}
                    </span>
                    <span>
                      <b>{active.counterpartName}</b>
                      <small style={{ display: "block", color: "var(--muted)" }}>
                        {[active.counterpartSubtitle, active.jobTitle].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                  </div>
                )}
                {role === "employer" && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const activeJob = jobsList?.find((j) => j.status === "Active");
                      setDraft(
                        `Hi ${active.counterpartName}, we'd like to invite you to review ${activeJob ? `our ${activeJob.title} opportunity` : "an opportunity with our team"}.`,
                      );
                    }}
                  >
                    Invite to apply
                  </Button>
                )}
              </header>
              <div className="message-list">
                {loadingThread ? (
                  <p style={{ color: "var(--muted)" }}>Loading messages…</p>
                ) : messages.length === 0 ? (
                  <p style={{ color: "var(--muted)" }}>
                    Send the first message to start this conversation.
                  </p>
                ) : (
                  messages.map((message) => (
                    <p className={message.fromSelf ? "sent" : "received"} key={message.id}>
                      {message.body}
                      <small>
                        {message.fromSelf ? "You" : message.senderName.split(" ")[0]} ·{" "}
                        {formatMessageTime(message.createdAt)}
                      </small>
                    </p>
                  ))
                )}
              </div>
              {error && <p className="field-error" style={{ padding: "0 16px" }}>{error}</p>}
              <form onSubmit={(event) => void sendMessage(event)}>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Write a message…"
                  maxLength={2000}
                />
                <Button type="submit" disabled={sending || !draft.trim()}>
                  {sending ? "Sending..." : "Send"}
                </Button>
              </form>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

type OrganisationDetail = {
  name: string;
  industry: string;
  size: string;
  location: string;
  website: string | null;
  accountType: string;
  verificationStatus: string;
  description: string;
  cultureNote: string;
  contactEmail: string;
};

const ORG_INDUSTRIES = [
  "Technology",
  "Financial services",
  "Professional services",
  "Education",
];
const ORG_SIZES = ["1–10 people", "11–50 people", "51–200 people", "201+ people"];
const ORG_ACCOUNT_TYPES = [
  "Company hiring team",
  "Recruitment agency",
  "Independent recruiter",
];

function OrganisationProfile({
  activeJobCount,
  onOrganisationUpdated,
}: {
  activeJobCount: number;
  onOrganisationUpdated: () => Promise<AccountUser | null>;
}) {
  const [org, setOrg] = useState<OrganisationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const [name, setName] = useState("");
  const [industry, setIndustry] = useState(ORG_INDUSTRIES[0]);
  const [size, setSize] = useState(ORG_SIZES[1]);
  const [location, setLocation] = useState("");
  const [website, setWebsite] = useState("");
  const [accountType, setAccountType] = useState(ORG_ACCOUNT_TYPES[0]);
  const [description, setDescription] = useState("");
  const [cultureNote, setCultureNote] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  const hydrate = (data: OrganisationDetail) => {
    setOrg(data);
    setName(data.name);
    setIndustry(data.industry);
    setSize(data.size);
    setLocation(data.location);
    setWebsite(data.website ?? "");
    setAccountType(data.accountType);
    setDescription(data.description ?? "");
    setCultureNote(data.cultureNote ?? "");
    setContactEmail(data.contactEmail ?? "");
  };

  useEffect(() => {
    let active = true;
    void apiRequest<{ organisation: OrganisationDetail }>("/api/employer/organisation")
      .then(({ organisation }) => {
        if (active) hydrate(organisation);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load organisation.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const { organisation } = await apiRequest<{ organisation: OrganisationDetail }>(
        "/api/employer/organisation",
        {
          name,
          industry,
          size,
          location,
          website: website.trim() || null,
          accountType,
          description,
          cultureNote,
          contactEmail,
        },
        "PUT",
      );
      hydrate(organisation);
      setEditing(false);
      setSaved(true);
      await onOrganisationUpdated();
      window.setTimeout(() => setSaved(false), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save organisation profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="app-page employer-page">
        <p>Loading organisation profile…</p>
      </main>
    );
  }

  return (
    <main className="app-page employer-page">
      <PageHeader
        eyebrow="ORGANISATION PROFILE"
        title="Present your organisation clearly."
        copy="Professionals use this information to understand who is hiring and why."
        action={
          <div style={{ display: "flex", gap: 8 }}>
            {editing && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (org) hydrate(org);
                  setEditing(false);
                  setError("");
                }}
              >
                Cancel
              </Button>
            )}
            <Button
              disabled={saving}
              onClick={() => {
                if (editing) {
                  void saveProfile();
                } else {
                  setEditing(true);
                }
              }}
            >
              {editing ? <Check size={15} /> : <FilePenLine size={15} />}
              {saving ? "Saving..." : editing ? "Save profile" : "Edit profile"}
            </Button>
          </div>
        }
      />
      {saved && (
        <div className="save-confirmation">
          <CheckCircle2 size={17} /> Organisation profile saved.
        </div>
      )}
      {error && <p className="field-error" style={{ marginBottom: 14 }}>{error}</p>}
      <section className="organisation-profile-layout">
        <aside className="panel organisation-card">
          <div className="organisation-logo">{initialsOf(name || "AR")}</div>
          <h2>{name || "Your organisation"}</h2>
          <p>{industry}</p>
          <span>
            <MapPin size={14} /> {location || "Location not set"}
          </span>
          <div className="organisation-verification">
            <ShieldCheck size={15} />
            <span>
              <b>
                {org?.verificationStatus === "verified"
                  ? "Verified organisation"
                  : "Verification pending"}
              </b>
              <small>
                {org?.verificationStatus === "verified"
                  ? "Verification badge is shown on your listings."
                  : "Standard listings are active while verification is pending."}
              </small>
            </span>
          </div>
        </aside>
        <div className="profile-sections">
          <article className="panel">
            <span>ABOUT THE ORGANISATION</span>
            {editing ? (
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe your mission, products, and the impact your team makes."
              />
            ) : (
              <p>
                {description ||
                  "Add a short overview of your organisation so professionals understand your work."}
              </p>
            )}
          </article>
          <article className="panel organisation-facts">
            <span>ORGANISATION INFORMATION</span>
            {editing ? (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <label>
                  Organisation name
                  <input value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label>
                  Industry
                  <select value={industry} onChange={(event) => setIndustry(event.target.value)}>
                    {ORG_INDUSTRIES.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Organisation size
                  <select value={size} onChange={(event) => setSize(event.target.value)}>
                    {ORG_SIZES.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Account type
                  <select
                    value={accountType}
                    onChange={(event) => setAccountType(event.target.value)}
                  >
                    {ORG_ACCOUNT_TYPES.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Location
                  <input
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                    placeholder="Harare, Zimbabwe"
                  />
                </label>
                <label>
                  Website (https://...)
                  <input
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                    placeholder="https://company.co.zw"
                  />
                </label>
                <label>
                  Hiring contact email (optional)
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(event) => setContactEmail(event.target.value)}
                    placeholder="careers@company.co.zw"
                  />
                </label>
              </div>
            ) : (
              <div>
                <p>
                  <small>Industry</small>
                  <b>{industry}</b>
                </p>
                <p>
                  <small>Organisation size</small>
                  <b>{size}</b>
                </p>
                <p>
                  <small>Account type</small>
                  <b>{accountType}</b>
                </p>
                <p>
                  <small>Website</small>
                  <b>{website || "Not set"}</b>
                </p>
                <p>
                  <small>Hiring contact</small>
                  <b>{contactEmail || "Not set"}</b>
                </p>
                <p>
                  <small>Active vacancies</small>
                  <b>
                    {activeJobCount} {activeJobCount === 1 ? "opportunity" : "opportunities"}
                  </b>
                </p>
              </div>
            )}
          </article>
          <article className="panel">
            <span>WORKING AT {(name || "YOUR ORGANISATION").toUpperCase()}</span>
            {editing ? (
              <textarea
                value={cultureNote}
                onChange={(event) => setCultureNote(event.target.value)}
                placeholder="Share your team culture, work style, and what makes working with you rewarding."
              />
            ) : (
              <p>
                {cultureNote ||
                  "Share a note about your team culture, collaboration style, and growth opportunities."}
              </p>
            )}
          </article>
        </div>
      </section>
    </main>
  );
}

function EmployerSettings({
  go,
  account,
  onAccountUpdated,
}: {
  go: (page: Page) => void;
  account: AccountUser | null;
  onAccountUpdated: () => Promise<AccountUser | null>;
}) {
  const [active, setActive] = useState("Account");
  const [fullName, setFullName] = useState(account?.fullName ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [applicationReminders, setApplicationReminders] = useState(true);
  const [vacancyChanges, setVacancyChanges] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setFullName(account?.fullName ?? "");
  }, [account?.fullName]);

  useEffect(() => {
    let mounted = true;
    void apiRequest<{
      settings: { emailAlerts: boolean; applicationReminders: boolean; vacancyChanges: boolean };
    }>("/api/settings")
      .then(({ settings }) => {
        if (!mounted) return;
        setEmailAlerts(settings.emailAlerts);
        setApplicationReminders(settings.applicationReminders);
        setVacancyChanges(settings.vacancyChanges);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const flashSaved = (msg: string) => {
    setErrorMsg("");
    setSavedMsg(msg);
    window.setTimeout(() => setSavedMsg(""), 2400);
  };

  const saveAccount = async () => {
    setSaving(true);
    setErrorMsg("");
    try {
      await apiRequest("/api/account", { fullName }, "PATCH");
      await onAccountUpdated();
      flashSaved("Account details saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save account details.");
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (newPassword !== confirmPassword) {
      setErrorMsg("New password and confirmation do not match.");
      return;
    }
    setSaving(true);
    setErrorMsg("");
    try {
      await apiRequest("/api/auth/change-password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      flashSaved("Password updated.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setSaving(false);
    }
  };

  const saveNotifications = async () => {
    setSaving(true);
    setErrorMsg("");
    try {
      await apiRequest(
        "/api/settings",
        { emailAlerts, applicationReminders, vacancyChanges },
        "PUT",
      );
      flashSaved("Notification preferences saved.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save preferences.");
    } finally {
      setSaving(false);
    }
  };

  const deleteAccount = async () => {
    setSaving(true);
    setErrorMsg("");
    try {
      await apiRequest("/api/account", undefined, "DELETE");
      await onAccountUpdated();
      go("landing");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete account.");
      setSaving(false);
    }
  };

  return (
    <main className="app-page employer-page settings-page">
      <PageHeader
        eyebrow="EMPLOYER SETTINGS"
        title="Workspace preferences and privacy."
        copy="Control your employer account, password and hiring notifications."
      />
      {savedMsg && (
        <div className="save-confirmation">
          <CheckCircle2 size={17} /> {savedMsg}
        </div>
      )}
      {errorMsg && <p className="field-error" style={{ marginBottom: 14 }}>{errorMsg}</p>}
      <section className="settings-layout">
        <nav>
          {[
            ["Account", CircleUserRound],
            ["Security", LockKeyhole],
            ["Notifications", Bell],
          ].map(([label, Icon]) => (
            <button
              key={String(label)}
              className={active === label ? "active" : ""}
              onClick={() => {
                setActive(String(label));
                setErrorMsg("");
              }}
            >
              <Icon size={17} /> {String(label)}
            </button>
          ))}
        </nav>
        <div className="settings-card panel">
          {active === "Account" && (
            <>
              <h2>Employer account</h2>
              <p>Manage your personal contact name and organisation workspace details.</p>
              <label style={{ display: "grid", gap: 6, marginBottom: 14 }}>
                Full name
                <input
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Your full name"
                />
              </label>
              <div className="setting-row">
                <span>
                  <b>Account email</b>
                  <small>{account?.email ?? "Signed-in account"}</small>
                </span>
                <small>{account ? "Active" : ""}</small>
              </div>
              <div className="setting-row">
                <span>
                  <b>Organisation</b>
                  <small>Employer · {account?.organisation?.name ?? "Your organisation"}</small>
                </span>
                <Button variant="secondary" onClick={() => go("organisation")}>
                  Edit organisation
                </Button>
              </div>
              <Button disabled={saving} onClick={() => void saveAccount()}>
                {saving ? "Saving..." : "Save account details"}
              </Button>
              <div className="setting-row" style={{ marginTop: 24, paddingTop: 18, borderTop: "1px solid var(--border)" }}>
                <span>
                  <b>Delete account</b>
                  <small>Permanently remove your employer account and organisation listings.</small>
                </span>
                {confirmDelete ? (
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                    <Button disabled={saving} onClick={() => void deleteAccount()}>
                      Confirm delete
                    </Button>
                  </div>
                ) : (
                  <Button variant="secondary" onClick={() => setConfirmDelete(true)}>
                    Delete account
                  </Button>
                )}
              </div>
            </>
          )}
          {active === "Security" && (
            <>
              <h2>Workspace security</h2>
              <p>Update your password. Changing your password signs out other active sessions.</p>
              <label style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                Current password
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </label>
              <label style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                New password
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </label>
              <label style={{ display: "grid", gap: 6, marginBottom: 16 }}>
                Confirm new password
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </label>
              <Button disabled={saving} onClick={() => void savePassword()}>
                {saving ? "Updating..." : "Update password"}
              </Button>
            </>
          )}
          {active === "Notifications" && (
            <>
              <h2>Recruitment notifications</h2>
              <p>Choose which hiring updates your team receives.</p>
              <div className="setting-row">
                <span>
                  <b>New application alerts</b>
                  <small>Notify the hiring team when a professional applies to a vacancy.</small>
                </span>
                <button
                  className={emailAlerts ? "toggle on" : "toggle"}
                  onClick={() => setEmailAlerts(!emailAlerts)}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <b>Application review reminders</b>
                  <small>Remind your team about applicants awaiting review.</small>
                </span>
                <button
                  className={applicationReminders ? "toggle on" : "toggle"}
                  onClick={() => setApplicationReminders(!applicationReminders)}
                >
                  <i />
                </button>
              </div>
              <div className="setting-row">
                <span>
                  <b>Vacancy deadline updates</b>
                  <small>Alert your team when an active listing is approaching its closing date.</small>
                </span>
                <button
                  className={vacancyChanges ? "toggle on" : "toggle"}
                  onClick={() => setVacancyChanges(!vacancyChanges)}
                >
                  <i />
                </button>
              </div>
              <Button disabled={saving} onClick={() => void saveNotifications()}>
                {saving ? "Saving..." : "Save notification preferences"}
              </Button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

/** The last screen the person was on, kept in this browser so a refresh returns them there. */
type StoredView = { page: Page; jobId?: number; professionalId?: string; cvId?: number };
const VIEW_KEY = "arcway-view";

const EMPLOYER_PAGES: Page[] = [
  "employer-overview",
  "talent",
  "talent-profile",
  "employer-jobs",
  "post-job",
  "employer-applications",
  "shortlist",
  "messages",
  "organisation",
  "employer-settings",
];

function readStoredView(): StoredView | null {
  try {
    const raw = window.localStorage.getItem(VIEW_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<StoredView>) : null;
    return value && typeof value.page === "string" ? (value as StoredView) : null;
  } catch {
    return null;
  }
}

function writeStoredView(view: StoredView) {
  try {
    window.localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    // Storage is unavailable (for example, private browsing). A refresh then returns to the dashboard.
  }
}

/** The page to show after a refresh. Pages that belong to the other role fall back to that role's dashboard. */
function pageToRestore(stored: StoredView | null, role: "professional" | "employer"): Page {
  const dashboard: Page = role === "employer" ? "employer-overview" : "overview";
  if (!stored || stored.page === "landing" || stored.page === "auth") return dashboard;
  const isEmployerPage = EMPLOYER_PAGES.includes(stored.page);
  if (role === "employer" ? !isEmployerPage : isEmployerPage) return dashboard;
  return stored.page;
}

function SessionLoading() {
  return (
    <main className="app-page" style={{ display: "grid", placeItems: "center", minHeight: "60vh" }}>
      <p>Loading Arcway…</p>
    </main>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>(() => (hasAuthLink() ? "auth" : "landing"));
  // Stays true until the saved session has been checked, so the landing page does not flash on refresh.
  const [checkingSession, setCheckingSession] = useState(() => !hasAuthLink());
  const [accountRole, setAccountRole] = useState<"professional" | "employer">("professional");
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [profession, setProfession] = useState("");
  // Loads the signed-in account, so the shells and greetings show real details. Returns null when signed out.
  const loadAccount = async (): Promise<AccountUser | null> => {
    try {
      const { user } = await apiRequest<{ user: AccountUser }>("/api/auth/me");
      setAccount(user);
      setAccountRole(user.role);
      if (user.role === "employer") {
        void loadEmployerJobs();
        void loadEmployerApplications();
        void loadEmployerTalent();
        void loadEmployerShortlist();
      }
      if (user.role === "professional") {
        const saved = await apiRequest<{ data: Record<string, string | string[]> }>("/api/onboarding");
        setProfession(typeof saved.data.profession === "string" ? saved.data.profession : "");
        void loadDashboard();
        void loadSavedJobs();
        void loadJobs();
      }
      return user;
    } catch {
      setAccount(null);
      return null;
    }
  };
  const [selectedJobId, setSelectedJobId] = useState(1);
  const [selectedProfessionalId, setSelectedProfessionalId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [selectedCvId, setSelectedCvId] = useState<number | null>(null);
  const [tailorJobId, setTailorJobId] = useState<number | null>(null);
  const [employerTalent, setEmployerTalent] = useState<TalentProfile[]>([]);
  const [loadingTalent, setLoadingTalent] = useState(false);
  const [shortlistEntries, setShortlistEntries] = useState<ShortlistEntry[]>([]);
  const [shortlistedIds, setShortlistedIds] = useState<string[]>([]);
  const shortlisted = shortlistedIds;
  // On page load: check the saved session, then return to the screen the person was on.
  useEffect(() => {
    let active = true;
    void (async () => {
      const user = await loadAccount();
      if (!active) return;
      if (!hasAuthLink()) {
        if (user) {
          const stored = readStoredView();
          setPage(pageToRestore(stored, user.role));
          if (stored?.jobId) setSelectedJobId(stored.jobId);
          if (typeof stored?.professionalId === "string") {
            setSelectedProfessionalId(stored.professionalId);
          }
          if (stored?.cvId) setSelectedCvId(stored.cvId);
        } else {
          setPage("landing");
        }
      }
      setCheckingSession(false);
    })();
    return () => {
      active = false;
    };
  }, []);
  // Reload the dashboard figures each time the overview opens, so they match the latest answers and listings.
  useEffect(() => {
    if (page === "overview") void loadDashboard();
    if (account?.role === "professional" && (page === "overview" || page === "jobs" || page === "saved")) {
      void loadJobs();
    }
    if (
      account?.role === "employer" &&
      (page === "employer-overview" ||
        page === "employer-jobs" ||
        page === "employer-applications" ||
        page === "talent" ||
        page === "shortlist")
    ) {
      void loadEmployerJobs();
      void loadEmployerApplications();
      void loadEmployerTalent();
      void loadEmployerShortlist();
    }
  }, [page, account?.role]);
  // Remember the current screen, so a refresh returns to it.
  useEffect(() => {
    if (checkingSession) return;
    writeStoredView({
      page,
      jobId: selectedJobId,
      professionalId: selectedProfessionalId ?? undefined,
      cvId: selectedCvId ?? undefined,
    });
  }, [checkingSession, page, selectedJobId, selectedProfessionalId, selectedCvId]);
  // Listings come from the API. Applicants arrive with the applications step, so none are shown yet.
  const [jobList, setJobList] = useState<Job[]>([]);
  // Dashboard figures for the signed-in professional, read from the database. Null until loaded.
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const loadDashboard = async () => {
    try {
      setDashboard(await apiRequest<DashboardSummary>("/api/dashboard"));
    } catch {
      setDashboard(null);
    }
  };
  const [employerJobs, setEmployerJobs] = useState<EmployerJob[]>([]);
  const [employerApplicants, setEmployerApplicants] = useState<EmployerApplicant[]>([]);
  const [savedJobs, setSavedJobs] = useState<number[]>([]);
  const loadSavedJobs = async () => {
    try {
      const { jobIds } = await apiRequest<{ jobIds: number[] }>("/api/saved-jobs");
      setSavedJobs(jobIds);
    } catch {
      setSavedJobs([]);
    }
  };
  // Reloads the active listings that every signed-in or signed-out visitor can browse.
  const loadJobs = async () => {
    try {
      const { jobs } = await apiRequest<{ jobs: ApiJob[] }>("/api/jobs");
      setJobList(jobs.map(toJob));
    } catch {
      setJobList([]);
    }
  };
  // Reloads the employer's own listings, including paused and closed ones.
  const loadEmployerJobs = async () => {
    try {
      const { jobs } = await apiRequest<{ jobs: ApiJob[] }>("/api/employer/jobs");
      setEmployerJobs(jobs.map(toEmployerJob));
    } catch {
      setEmployerJobs([]);
    }
  };
  const loadEmployerApplications = async () => {
    try {
      const { applications } = await apiRequest<{ applications: EmployerApplicant[] }>(
        "/api/employer/applications",
      );
      setEmployerApplicants(applications);
    } catch {
      setEmployerApplicants([]);
    }
  };
  const loadEmployerTalent = async () => {
    setLoadingTalent(true);
    try {
      const { professionals: list } = await apiRequest<{ professionals: TalentProfile[] }>(
        "/api/employer/talent",
      );
      setEmployerTalent(list);
    } catch {
      setEmployerTalent([]);
    } finally {
      setLoadingTalent(false);
    }
  };
  const loadEmployerShortlist = async () => {
    try {
      const { shortlist } = await apiRequest<{ shortlist: ShortlistEntry[] }>(
        "/api/employer/shortlist",
      );
      setShortlistEntries(shortlist);
      setShortlistedIds(shortlist.map((entry) => entry.professionalId));
    } catch {
      setShortlistEntries([]);
      setShortlistedIds([]);
    }
  };
  const handleSignOut = () => {
    setAccount(null);
    setProfession("");
    setDashboard(null);
    setSavedJobs([]);
    setEmployerJobs([]);
    setEmployerApplicants([]);
    setEmployerTalent([]);
    setShortlistEntries([]);
    setShortlistedIds([]);
    setSelectedProfessionalId(null);
    setSelectedConversationId(null);
    signOut(go);
  };
  const reloadAllJobs = async () => {
    await Promise.all([loadJobs(), loadEmployerJobs()]);
  };
  useEffect(() => {
    void loadJobs();
  }, []);
  // Opening the auth screen from elsewhere starts at the sign-up choice; the header's Sign in starts at sign-in.
  const [authStart, setAuthStart] = useState<"role" | "login">("role");
  // A signed-in person never sees the sign-in or sign-up screens; those buttons open their dashboard instead.
  const go = (next: Page) => {
    if (next === "auth" && account && !hasAuthLink()) {
      setPage(pageToRestore(null, account.role));
    } else {
      if (next === "auth") setAuthStart("role");
      setPage(next);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goSignIn = () => {
    if (account && !hasAuthLink()) {
      setPage(pageToRestore(null, account.role));
    } else {
      setAuthStart("login");
      setPage("auth");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const openJob = (id: number) => {
    setSelectedJobId(id);
    go("job");
  };
  const toggleSave = (id: number) => {
    const removing = savedJobs.includes(id);
    setSavedJobs((current) =>
      removing ? current.filter((jobId) => jobId !== id) : [id, ...current],
    );
    if (account?.role === "professional") {
      const req = removing
        ? apiRequest(`/api/saved-jobs/${id}`, undefined, "DELETE")
        : apiRequest("/api/saved-jobs", { jobId: id });
      void req.catch(() => {
        void loadSavedJobs();
      });
    }
  };
  const openProfessional = (id: string) => {
    setSelectedProfessionalId(id);
    go("talent-profile");
  };
  const openCv = (id: number) => {
    setTailorJobId(null);
    setSelectedCvId(id);
    go("editor");
  };
  const tailorCvForJob = async (job: Job) => {
    try {
      const { cvs } = await apiRequest<{ cvs: CvItem[] }>("/api/cvs");
      let targetCvId = cvs[0]?.id;
      if (!targetCvId) {
        const { cv } = await apiRequest<{ cv: CvDetailItem }>("/api/cvs", {
          name: `${job.title} CV`.slice(0, 120),
          target: job.title.slice(0, 120),
        });
        targetCvId = cv.id;
      }
      setTailorJobId(job.id);
      setSelectedCvId(targetCvId);
      go("editor");
    } catch {
      go("cvs");
    }
  };
  const toggleShortlist = (id: string) => {
    const removing = shortlistedIds.includes(id);
    if (removing) {
      setShortlistedIds((current) => current.filter((item) => item !== id));
      setShortlistEntries((current) => current.filter((entry) => entry.professionalId !== id));
      void apiRequest(`/api/employer/shortlist/${id}`, undefined, "DELETE")
        .then(loadEmployerShortlist)
        .catch(loadEmployerShortlist);
    } else {
      setShortlistedIds((current) => (current.includes(id) ? current : [...current, id]));
      void apiRequest("/api/employer/shortlist", { professionalId: id })
        .then(loadEmployerShortlist)
        .catch(loadEmployerShortlist);
    }
  };
  const saveShortlistNote = async (id: string, note: string, listName: string) => {
    await apiRequest(`/api/employer/shortlist/${id}`, { note, listName }, "PATCH");
    await loadEmployerShortlist();
  };
  const startConversation = async (
    professionalId: string,
    options?: { jobId?: number; initialMessage?: string },
  ) => {
    try {
      const { conversationId } = await apiRequest<{ conversationId: number }>(
        "/api/messages/conversations",
        {
          professionalId,
          jobId: options?.jobId,
          initialMessage: options?.initialMessage,
        },
      );
      setSelectedConversationId(conversationId);
    } catch {
      // Navigate to messages anyway so the user can see their inbox.
    }
    go("messages");
  };
  if (checkingSession) return <SessionLoading />;
  if (page === "landing") return <Landing go={go} goSignIn={goSignIn} />;
  if (page === "auth")
    return (
      <Auth
        go={go}
        startView={authStart}
        setAccountRole={(role) => {
          setAccountRole(role);
          void loadAccount();
        }}
      />
    );
  if (page === "onboarding") return <Onboarding go={go} />;
  if (page === "editor")
    return (
      <Editor
        go={go}
        cvId={selectedCvId}
        account={account}
        jobs={jobList}
        initialJobId={tailorJobId}
      />
    );
  if (EMPLOYER_PAGES.includes(page)) {
    return (
      <EmployerShell
        page={page}
        go={go}
        shortlistCount={shortlisted.length}
        applicantsCount={employerApplicants.length}
        account={account}
        onSignOut={handleSignOut}
      >
        {page === "employer-overview" && (
          <EmployerOverview
            go={go}
            openProfessional={openProfessional}
            jobsList={employerJobs}
            applicants={employerApplicants}
            talent={employerTalent}
            shortlistCount={shortlisted.length}
            organisationName={account?.organisation?.name ?? ""}
          />
        )}
        {page === "talent" && (
          <TalentDirectory
            talent={employerTalent}
            loadingTalent={loadingTalent}
            openProfessional={openProfessional}
            shortlisted={shortlisted}
            toggleShortlist={toggleShortlist}
          />
        )}
        {page === "talent-profile" && (
          <EmployerTalentProfile
            go={go}
            personId={selectedProfessionalId}
            talent={employerTalent}
            jobsList={employerJobs}
            organisationName={account?.organisation?.name ?? ""}
            shortlisted={Boolean(selectedProfessionalId && shortlisted.includes(selectedProfessionalId))}
            toggleShortlist={() => {
              if (selectedProfessionalId) toggleShortlist(selectedProfessionalId);
            }}
            startConversation={startConversation}
          />
        )}
        {page === "post-job" && (
          <PostJob
            go={go}
            organisationName={account?.organisation?.name ?? ""}
            publishJob={async (input) => {
              await apiRequest("/api/employer/jobs", input);
              await reloadAllJobs();
            }}
          />
        )}
        {page === "employer-jobs" && (
          <EmployerJobListings
            go={go}
            jobsList={employerJobs}
            updateJob={(id, status) => {
              apiRequest(`/api/employer/jobs/${id}`, { status }, "PATCH")
                .then(reloadAllJobs)
                .catch(() => reloadAllJobs());
            }}
          />
        )}
        {page === "employer-applications" && (
          <EmployerApplications
            go={go}
            jobsList={employerJobs}
            applicants={employerApplicants}
            setApplicants={setEmployerApplicants}
            onRefresh={loadEmployerApplications}
            startConversation={startConversation}
          />
        )}
        {page === "shortlist" && (
          <ShortlistedTalent
            entries={shortlistEntries}
            toggleShortlist={toggleShortlist}
            saveNote={saveShortlistNote}
            openProfessional={openProfessional}
          />
        )}
        {page === "messages" && (
          <MessagesInbox
            role="employer"
            initialConversationId={selectedConversationId}
            openProfessional={openProfessional}
            jobsList={employerJobs}
          />
        )}
        {page === "organisation" && (
          <OrganisationProfile
            activeJobCount={employerJobs.filter((j) => j.status === "Active").length}
            onOrganisationUpdated={loadAccount}
          />
        )}
        {page === "employer-settings" && (
          <EmployerSettings go={go} account={account} onAccountUpdated={loadAccount} />
        )}
      </EmployerShell>
    );
  }

  return (
    <AppShell
      page={page}
      go={go}
      savedCount={savedJobs.length}
      account={account}
      profession={profession}
      dashboard={dashboard}
      onSignOut={handleSignOut}
    >
      {page === "overview" && (
        <Overview
          go={go}
          openJob={openJob}
          savedCount={savedJobs.length}
          firstName={account?.fullName.split(" ")[0] ?? ""}
          jobs={jobList}
          dashboard={dashboard}
        />
      )}
      {page === "jobs" && (
        <JobsPage openJob={openJob} saved={savedJobs} toggleSave={toggleSave} jobs={jobList} />
      )}
      {page === "saved" && (
        <SavedJobs go={go} openJob={openJob} saved={savedJobs} toggleSave={toggleSave} jobs={jobList} />
      )}
      {page === "job" && (
        <JobDetail
          go={go}
          jobId={selectedJobId}
          saved={savedJobs.includes(selectedJobId)}
          toggleSave={() => toggleSave(selectedJobId)}
          jobs={jobList}
          onTailorCv={tailorCvForJob}
        />
      )}
      {page === "cvs" && <Cvs openCv={openCv} />}
      {page === "applications" && <Applications />}
      {page === "pro-messages" && <MessagesInbox role="professional" />}
      {page === "profile" && <Profile go={go} />}
      {page === "settings" && (
        <SettingsPage go={go} account={account} onAccountUpdated={loadAccount} />
      )}
    </AppShell>
  );
}
