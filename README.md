# Connect HR

Connect HR is a Pakistan-focused hiring tool for employers. It is not a public job board: workers register a technical profile (skills, experience, city) and do nothing else; employers with a plan search those profiles and pay a service fee to unlock the contact details of the worker they choose. Workers register as daily-wage or salaried. Employer plans are yearly: Basic PKR 1,500 (daily-wage workers only), Pro PKR 5,000 (both categories; stored as `EMPLOYER_GROWTH`), Business PKR 10,000 (both, with a lower salaried fee). The service fee is PKR 100 per daily-wage worker and PKR 15,000 per salaried hiring (PKR 10,000 on Business); a salaried hiring includes two free replacements, each with a stated reason. Prices and plan access live in `lib/constants.ts` (`PLAN_PRICES`, `EMPLOYER_PLAN_ACCESS`). Wages and terms are agreed outside the platform. The job-board features built earlier (job posts, applications, alerts, messages, interviews) have no pages any more; their services, tables and tests remain in the code, unused.

## Product overview

| Role | What they can do |
| --- | --- |
| Guest | Read how the service works, view pricing, register, reset a forgotten password by email. |
| Worker (`CANDIDATE`) | Register with a mobile number, confirm their email with a 6-digit code, maintain a profile and optional CV, hide or show the profile. Free. Receives no notifications; cannot search or contact employers. |
| Employer | Buy the Employer Growth plan, search worker profiles (no names or contact details), unlock a worker's name, phone, email and CV by paying the service fee (card, or transfer confirmed by an administrator), see unlocked contacts and billing. |
| Administrator | View platform statistics, approve or reject plan requests and contact unlocks paid by transfer, suspend or reactivate accounts. Actions are audit-logged. |

### Plans

| Plan | Price | Limits |
| --- | --- | --- |
| Candidate Free | — | 3 applications per calendar month (Pakistan time) |
| Candidate Pro | PKR 1,499 / year | Unlimited applications while active |
| Employer Basic | PKR 1,500 / year | Search and unlock daily-wage workers |
| Employer Pro (`EMPLOYER_GROWTH`) | PKR 5,000 / year | Search and unlock daily-wage and salaried workers |
| Employer Business | PKR 10,000 / year | Same as Pro, with a lower salaried service fee |

There is no payment gateway. A member requests a plan (optionally with an external payment reference). An administrator confirms the payment outside the app and approves the request, which activates the plan for one year (365 days). Benefits stop automatically at the end of the period. Members can request a renewal in the last 7 days, and are emailed a reminder when that window opens.

### Email

Email is sent by `lib/email.ts` in one of two ways, plus `APP_URL` for the links:

- **SMTP mailbox, including Gmail** (simplest, good for demos): set `SMTP_USER` to the Gmail address and `SMTP_PASS` to a Google [app password](https://myaccount.google.com/apppasswords) (needs 2-Step Verification; the normal account password does not work). Gmail allows roughly 500 emails a day and messages come from that Gmail address. For another mailbox also set `SMTP_HOST` and `SMTP_PORT`.
- **Resend** (for a real launch on your own domain): set `RESEND_API_KEY` and `EMAIL_FROM`.

Without either, development prints each email (including confirmation and reset links) to the server console, and production sends nothing.

| Email | Sent to | When |
| --- | --- | --- |
| Confirm your email | New member | At sign-up, and on "Resend email" |
| Reset your password | Member | On request from `/forgot-password` (link valid 1 hour, single use) |
| New application | Employer | A candidate applies |
| Application update | Candidate | The employer changes the application status |
| Invitation to apply | Candidate | A Growth employer invites them to a job |
| Membership approved / not approved | Member | An administrator reviews the request |
| Membership ends soon | Member | 7 days before the period ends (daily job) |
| Listing removed | Employer | An administrator removes a job |

## Technology

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Prisma 6 · PostgreSQL · Tailwind CSS 4. Tests use Node's built-in test runner with `tsx` against a real PostgreSQL test database.

### Code layout

| Path | Purpose |
| --- | --- |
| `app/` | Routes. Mutations live in `app/actions/*` as thin server-action wrappers. |
| `lib/services/` | Business rules (jobs, applications, memberships, accounts, recovery, profiles, candidate search, invitations, moderation, maintenance). Every rule is enforced here on the server. |
| `lib/email.ts`, `lib/notifications.ts` | Email transport and the notification emails. |
| `lib/entitlements.ts` | The single source of truth for plan limits and membership validity. |
| `lib/auth.ts` | Signed session cookie and `requireUser` route guard. |
| `prisma/` | Schema, migrations, and seed. |
| `tests/` | Integration tests for the services. |
| `scripts/e2e-smoke.mjs` | End-to-end HTTP test against a running server. |

## Prerequisites

- Node.js 20+ (developed on Node 24)
- PostgreSQL 14+

## Installation

```bash
npm install
cp .env.example .env      # then set DATABASE_URL (and SESSION_SECRET for production)
```

The Prisma CLI reads `.env`. Next.js reads both `.env` and `.env.local`.

## Database setup

The schema is managed with **Prisma migrations** (`prisma/migrations`).

**New, empty database:**

```bash
npm run prisma:migrate      # prisma migrate deploy
npm run prisma:seed         # optional demo data
```

**Existing database previously set up with `prisma db push`.** Mark the baseline as applied once, then deploy:

```bash
npx prisma migrate resolve --applied 0_init
npm run prisma:migrate
```

The `20261117000000_connect_hr_mvp` migration is additive only: a new enum value, nullable columns, a new table, indexes, and a backfill of `skillsNormalized`. No data is removed.

> `npm run prisma:push` is still available for throwaway local databases, but don't use it on shared or production databases. `npm run prisma:seed -- --reset` **deletes all data** and is for local demo databases only.

## Local development

```bash
npm run dev     # http://localhost:3000
```

Demo accounts from the seed (password `password123`):

| Role | Email |
| --- | --- |
| Admin | `admin@careermarket.pk` |
| Candidate | `amina@example.com` |
| Employer | `hiring@northstar.example`, `careers@orbital.example` |

## Testing

```bash
npm test            # integration tests (305) against an isolated *_test database
npm run typecheck
npm run lint
```

`npm test` creates `connecthr_test` (or uses `TEST_DATABASE_URL`), applies the migrations to it, and runs `tests/*.test.ts`. It refuses to run against a database whose name does not contain `test`.

End-to-end check (126 HTTP-level checks, including real server-action calls). Setting `NEXT_DIST_DIR` builds into a separate folder so a running dev server is not disturbed; set it for all four commands:

```bash
export NEXT_DIST_DIR=.next-verify
npm run build
DATABASE_URL=<test db url> npx tsx prisma/seed.ts --reset
DATABASE_URL=<test db url> npx next start -p 3100 &
DATABASE_URL=<test db url> node scripts/e2e-smoke.mjs
```

## Production build

```bash
npm run build
npm start
```

See [docs/CONNECT_HR_DEPLOYMENT.md](docs/CONNECT_HR_DEPLOYMENT.md) for deployment steps and post-deploy verification.

Operational endpoints: `GET /api/health` (database check for uptime monitors), `GET /api/cron/daily` (daily maintenance, needs `Authorization: Bearer $CRON_SECRET`; scheduled in `vercel.json`), and `/sitemap.xml`. CI (`.github/workflows/ci.yml`) runs lint, type check, tests and a build on every push and pull request.

## Documentation

- [Implementation audit](docs/CONNECT_HR_IMPLEMENTATION_AUDIT.md): the initial assessment
- [Development checklist](docs/CONNECT_HR_DEVELOPMENT_CHECKLIST.md)
- [Implementation report](docs/CONNECT_HR_IMPLEMENTATION_REPORT.md): what changed, test results, and known limitations
- [Deployment guide](docs/CONNECT_HR_DEPLOYMENT.md)
- [Security overview](docs/CONNECT_HR_SECURITY.md): standards comparison, what is implemented, and what is still needed
- [Trust and discovery (Phase 1)](docs/CONNECT_HR_PHASE1_TRUST_AND_DISCOVERY.md): verification, advanced search, saved workers and searches, availability, freshness, portfolio and reports (Phase 1), with rules, configuration and known limitations.

## Earlier TaskMarket version

The app began as a services marketplace (TaskMarket). That code and its tables (tasks, quotes, escrow, payouts, messages, ratings, FBR records, tasker profiles) were removed on 23 November 2026 by the `20261123010000_remove_taskmarket` migration, which **deletes that data**. Old `/tasks` and `/taskers` addresses redirect to the jobs area. Accounts created back then still exist; their owners choose a candidate or employer role the next time they sign in.
