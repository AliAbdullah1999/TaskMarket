# Connect HR: Phase 1, trust and discovery

Added 26 December 2026. This document describes what Phase 1 added to the employer-only hiring tool, where each rule lives, and what still needs a decision or an outside service. It does not add a job board: there are still no job posts, applications or worker-to-employer contact.

## What was added

| Module | Where the rules live | Pages |
| --- | --- | --- |
| Worker verification (identity, mobile, skill, experience) | `lib/services/verification.ts`, `lib/verification-crypto.ts` | `/verification`, `/admin/verifications`, `/admin/verifications/[id]` |
| Employer verification | same service; sets the existing `EmployerProfile.verified` | `/verification`, `/profile` |
| Advanced worker search | `lib/services/candidates.ts` (extended in place), `lib/candidate-search-params.ts` | `/candidates` |
| Saved workers and folders | `lib/services/saved-workers.ts` | `/saved`, `/candidates/[id]` |
| Saved searches and notifications | `lib/services/saved-searches.ts`, `lib/services/inbox.ts`, `lib/notifications.ts` | `/saved-searches`, `/saved-searches/unsubscribe`, `/notifications` |
| Availability | `lib/services/availability.ts` | `/profile#availability` |
| Profile freshness and completeness | `lib/services/freshness.ts` | `/profile`, `/dashboard`, `/profile/confirm` |
| Private notes and comparison | `lib/services/saved-workers.ts`, `getSearchableCandidates` | `/candidates/[id]`, `/saved`, `/candidates/compare` |
| Portfolio and certificates | `lib/services/documents.ts` (extended), `lib/services/files.ts` | `/portfolio`, `/candidates/[id]` |
| Reports about accounts | `lib/services/moderation.ts` (extended) | `/reports`, `/admin/account-reports` |

Server actions are thin wrappers in `app/actions/{verification,worker,saved,portfolio,reports}.ts`. The daily job (`lib/services/maintenance.ts`) now also clears lapsed availability, marks expired verifications, deletes identity documents past retention, sends reconfirmation reminders and saved-search digests, and removes old read notifications. Each step is isolated, so one failing step does not stop the others.

## Rules worth knowing

**Verification is a person's decision.** Uploading a document creates a `PENDING` request and nothing else. A badge appears only after an administrator approves it, and approval is refused unless the reviewer ticks the statement that they did the check themselves. No automated identity provider is connected and the app never says one is. Skill and experience checks lapse after two years; a mobile check lapses when the account's number changes; an employer check lapses when the business is renamed or its kind changes. Approving an employer sets the profile's company name to the name that was checked.

**Identity documents.** Files are stored in the database (`VerificationDocument`), never at a public URL, and are served only by `/verification/file/[id]` (the owner) and `/admin/verifications/file/[id]` (administrators, each view written to the audit log). The CNIC number is stored encrypted (AES-256-GCM) with a keyed hash kept beside it so the same CNIC on two accounts can be pointed out to the reviewer. Files and the encrypted number are deleted `VERIFICATION_RETENTION_DAYS` (default 30) after the decision; the decision and the hash stay. Employers never receive the CNIC, the documents or anything derived from them except the badge.

**Search.** Every filter runs in PostgreSQL and is combined with the visibility rule and the plan's worker categories, which come from the server and cannot be widened from the address bar. Results still select only `user.city`; badges and "last active" come from a separate lookup that never returns account ids or exact times. Daily wage and monthly salary are separate fields: a profile keeps only the pay fields of its own category, and each pay filter applies to its own category.

**Freshness.** A profile not confirmed for `PROFILE_RECONFIRM_DAYS` (30 to 90, default 60) ranks after confirmed profiles in every sort order and the worker is reminded once. Nothing is hidden or deleted. Saving the profile or one click on "my profile is still correct" (in the app, or from the emailed link, which can do only that) restarts the clock.

**Availability** is the worker's own statement with an end date (default 14 days, at most 60). Once it passes, searches and pages treat it as not stated, whether or not the daily job has run.

**Saved workers, folders, notes and saved searches** belong to one employer account. No query that serves a worker selects them, and the worker's data export does not contain them. A saved worker who hides their profile stays in the list as "no longer available" with no profile data.

**Saved-search notifications.** A search announces only what happened after it was saved: a new matching worker, or, for a worker already announced, new skills, becoming available, or a reconfirmed stale profile. Each worker is claimed in `SavedSearchMatch` before anything is sent, so overlapping runs cannot announce twice. Notices carry the public worker reference, never a name. Email uses the existing provider and can be turned off per search, including from a no-login link that can do nothing else. Employers without an active plan or a confirmed email receive nothing, and a plan never hears about workers outside its categories.

**Portfolio.** Photographs (JPEG, PNG, WebP) and PDFs are checked by content, not by name, capped at 2 MB, and limited to 10 photographs and 5 documents. Each item is private by default; the worker may share it with employers who unlocked them, or, for photographs of work only, show it on the profile. Certificates and PDFs can never be public. The CV keeps its existing rules untouched. Photographs are re-encoded in the browser before upload, which shrinks them and drops camera metadata; the server does not strip metadata itself (see limitations).

**Reports.** A worker can report only an employer who holds their contact details; an employer can report a worker they can see (wrong contact details only after an unlock). The reported account is always looked up on the server. A report never changes an account: administrators assign, note, uphold or dismiss it with a recorded reason, and suspension is a separate tick-box that goes through the existing audited `setAccountStatus`. Signals shown to the reviewer (repeat reports, the same mobile or CNIC on several accounts, many unlocks in a day, many dismissed reports from the reporter) are information only.

## Database

One additive migration, `20261226000000_phase1_trust_and_discovery`: new columns on `User`, `CandidateProfile`, `CandidateDocument` and `EmployerProfile`, a new `IN_REVIEW` value on `ReportStatus`, and ten new tables (`VerificationRequest`, `VerificationDocument`, `CandidateFolder`, `SavedCandidate`, `EmployerNote`, `SavedSearch`, `SavedSearchMatch`, `Notification`, `AbuseReport`, `AbuseReportNote`), all with row level security enabled. Nothing is dropped or rewritten. Existing profiles are backfilled with `lastConfirmedAt = updatedAt` and a starting completeness figure.

## Configuration

`PROFILE_RECONFIRM_DAYS`, `VERIFICATION_RETENTION_DAYS`, `VERIFICATION_SECRET` and `WORKER_REMINDER_EMAILS` are described in `.env.example`. All are optional.

## Known limitations and open decisions

- **No SMS or OTP provider.** Mobile verification is a call made by an administrator. An OTP flow needs a provider account and sender registration.
- **No automated identity check.** Identity is a manual comparison by an administrator. Connecting NADRA Verisys or a licensed provider needs a contract and legal review; `reviewVerification` is the place such a result would be recorded.
- **Worker reminder emails.** The earlier product rule was that workers receive no email except the address confirmation code. The reconfirmation reminder is one email per stale period; set `WORKER_REMINDER_EMAILS=off` to keep it in the app only. This needs the owner's decision.
- **Employer names shown to workers.** To report an employer, a worker sees the name and city of employers who unlocked their contact details. The earlier rule was that no employer profile is shown to anyone; nothing beyond name, city and unlock date is shown. This also needs the owner's decision.
- **Image metadata** is removed in the browser when scripts are on. A photograph uploaded with scripts off is stored as sent.
- **One skill and one experience verification** can be held at a time per worker.
- **Immediate saved-search notifications** are checked after a worker saves their profile, sets availability or confirms. A newly verified worker is picked up by the daily digest instead.
- **Distance.** "How far you will travel" is stored and shown; there is no map or distance search.
- **Legal.** The privacy policy and terms should be updated to describe identity documents, their retention and deletion before identity verification is offered to the public.
