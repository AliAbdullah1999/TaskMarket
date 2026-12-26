# 05 — Frontend Redesign Implementation & QA Plan

## 1. Non-negotiable implementation rule

**Inspect first. Reuse existing functionality. Extend where necessary. Do not rebuild existing features from scratch.**

The redesign is primarily a frontend and user-experience project. Do not rewrite business logic, database models, authentication, payment services or entitlements to achieve visual changes.

## 2. Repository audit

Before editing, inspect:
- README and project instructions.
- Full application route structure.
- `app/layout.tsx`.
- `app/globals.css`.
- Tailwind configuration and current tokens.
- Shared components.
- `components/marketing.tsx`.
- `components/site-header.tsx`.
- Worker dashboard/profile components.
- Employer dashboard/search/unlock/billing components.
- Admin dashboard and management components.
- Navigation and role guards.
- Email templates.
- Logo, favicon and other assets.
- Tests and build scripts.

Inspect actual route files; do not assume the screen inventory in this document matches route names exactly.

Create an inventory with:
- Route/screen.
- Current components.
- Existing functionality.
- Existing responsive behaviour.
- Reuse/extend/restyle/replace decision.
- Risks and test coverage.

## 3. Existing architecture to preserve

The current stack includes:
- Next.js 16 App Router.
- React 19.
- TypeScript.
- Prisma 6.
- PostgreSQL.
- Tailwind CSS 4.
- Server Actions.
- Existing auth, email and Safepay integrations.

Keep the stack unless a specific blocker is found and approved. Do not introduce a new UI framework or component library without a clear need.

## 4. Business logic and security preservation

Preserve:
- Worker and employer registration.
- Email verification.
- Password reset and recovery.
- TOTP and recovery codes.
- Session lifetime and invalidation.
- Linked accounts and account switching.
- Role-based authorization.
- Worker visibility controls.
- Private contact information.
- Protected CV storage and download.
- Search filtering and sorting.
- Membership entitlements.
- Contact unlock pricing.
- Duplicate-charge prevention.
- Safepay card checkout and reconciliation.
- Manual bank transfer and mobile wallet flows.
- Membership approvals and expiry.
- Contact unlock approvals.
- Retention of unlocked contacts.
- Free salaried-worker replacement rules.
- Billing records and receipts.
- Data export and account deletion.
- Administrative suspension and audit logs.
- Daily maintenance and renewal reminders.

Do not weaken server-side authorization because a control is hidden in the UI. Never reveal private contact details before a valid unlock. Never expose private CV files through public URLs.

Do not add identity, skill or employment verification claims. The current platform does not verify these.

## 5. Suggested implementation sequence

### Stage 1 — Audit and plan
Deliver route/component inventory, reuse map, design risks and staged plan. Do not begin broad redesign before the audit is reviewed.

### Stage 2 — Brand foundations
Create/refine logo assets, metadata and centralized design tokens. Keep the existing app name configuration.

### Stage 3 — Shared component system
Standardize buttons, fields, badges, cards, tables, dialogs, navigation, page headers, alerts, skeletons and empty states.

### Stage 4 — Public website
Redesign marketing pages, pricing, informational pages and authentication surfaces. Verify every claim and plan price.

### Stage 5 — Worker experience
Redesign worker shell, dashboard, profile editor, CV management and settings.

### Stage 6 — Employer experience
Redesign employer shell, dashboard, worker search, worker profile, unlock flow, unlocked contacts, billing and membership. Prioritize search-to-unlock usability.

### Stage 7 — Admin experience
Redesign admin overview, membership review, unlock payment review, account management and audit history.

### Stage 8 — Communications and final surfaces
Update transactional email branding, metadata, favicon, icons, error pages and remaining shared surfaces.

### Stage 9 — QA and remediation
Run all checks, inspect responsive layouts and verify key workflows.

## 6. Design and implementation rules

- Use centralized design tokens.
- Reuse existing components when appropriate.
- Avoid duplicate design systems.
- Avoid unnecessary dependencies.
- Avoid excessive animation, gradients and shadows.
- Avoid making every section a card.
- Use real backend data.
- Preserve current route semantics.
- Do not reactivate legacy job-board routes.
- Use accessible labels and focus states.
- Build mobile layouts intentionally.
- Keep UI copy honest and concise.

## 7. Required testing

Run the repository's actual scripts for:
- TypeScript.
- Lint.
- Integration tests.
- Relevant UI tests.
- Production build.

Add or update tests for important changed UI journeys. At minimum manually or automatically validate:

### Worker
- Registration/login entry points.
- Profile completion.
- Visibility change.
- CV upload/replace/remove.
- Account settings and security navigation.
- Data export/deletion entry points.

### Employer
- Membership status display.
- Worker search and filters.
- Locked contact presentation.
- Unlock fee and eligibility.
- Card payment flow.
- Manual payment submission and status.
- Unlocked contact access.
- Billing history.

### Administrator
- Membership review.
- Unlock payment review.
- Account search and status actions.
- Audit history.
- Role restrictions.

### Responsive and accessibility
- Mobile, tablet and desktop.
- Keyboard navigation.
- Visible focus.
- Labels and errors.
- Contrast.
- Reduced motion.
- No horizontal overflow.

## 8. Visual QA checklist

For every active route, check:
- Alignment and spacing.
- Typography hierarchy.
- Consistent colour use.
- Button hierarchy.
- Form usability.
- Table readability.
- Navigation consistency.
- Empty/loading/error/success states.
- Mobile layout.
- Content overflow.
- Accessible contrast and focus.

If browser-based visual testing is available, capture and inspect screenshots at representative desktop and mobile widths. Fix inconsistencies before declaring completion.

## 9. Definition of done

The redesign is complete only when:
1. All active screens follow the approved visual system.
2. Logo family and brand assets are delivered.
3. Tokens are centralized.
4. Shared components are reused consistently.
5. Public, worker, employer and admin experiences are redesigned.
6. Dashboards have role-specific information architecture.
7. Employer search and contact unlocking are clear and efficient.
8. Responsive behaviour is checked.
9. Existing functionality and business rules remain intact.
10. Worker privacy and file access remain secure.
11. Tests pass or any pre-existing failures are clearly documented.
12. TypeScript, lint and production build are successful.
13. Email and metadata branding are consistent.
14. No unnecessary duplicate components or business logic were introduced.

## 10. Final implementation report

Provide:
- Route-by-route completion status.
- Components reused, extended, restyled or replaced.
- Design tokens and assets created.
- Files changed.
- Functional areas preserved.
- Tests and commands executed.
- Build result.
- Responsive and accessibility checks.
- Known limitations and remaining work.

Do not report a screen as complete merely because its CSS changed. Verify its actual functionality.
