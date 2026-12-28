# Frontend redesign: what was built

Date: 26 December 2026. Branch: `phase1-trust-and-redesign`. Documents 01 to 05 in `docs/branding` and
`docs/frontend-redesign` are the brief; this file records what was implemented and how it was checked.

## Visual direction

The owner changed the direction three times during the work, and the last one stands:

1. Branding documents: green palette.
2. "HRMARKETPK — Corporate Blue" palette image.
3. A reference mockup of the home page and the three dashboards, with the instruction to redesign every
   page to that level. The mockup uses a clearer blue than the Corporate Blue image, so the tokens follow
   the mockup.

| Token | Value | Use |
| --- | --- | --- |
| `brand` | `#1D5FB4` | Primary buttons, links, active navigation |
| `brand-strong` | `#174E96` | Hover and pressed |
| `brand-deep` / `brand-ink` | `#12294A` | Headings, footer, navy banners |
| `brand-soft` | `#EAF2FC` | Selected navigation, icon circles, information cards |
| `brand-soft-strong` | `#D5E5F8` | Soft borders, progress tracks |
| `brand-subtle` | `#F4F8FD` | Highlighted sections |
| `accent` | `#9CC2EE` | Decorative only |
| `background` | `#F3F6FB` | Page |
| `surface` | `#FFFFFF` | Cards, forms, panels |
| `line` | `#E3E9F2` | Borders and dividers |
| text | `#1F2A3A` | Body text |

Radius: badges 6px, inputs and buttons 8px, cards 14px, large panels 18px. Cards carry a faint border and a
soft, wide shadow. Everything is defined once in `app/globals.css`; no page sets its own colours.

To change the blue, edit the `--color-brand*` lines in `app/globals.css` and the same hex values in
`app/icon.svg`, `app/apple-icon.tsx`, `app/opengraph-image.tsx` and `public/brand/*.svg`.

## Shared components

All in `components/ui.tsx` unless noted. No UI library or icon package was added.

| Component | Status | Notes |
| --- | --- | --- |
| `buttonClass`, `buttonSize`, `linkClass`, `inputClass` | Restyled | One definition of buttons, links and fields |
| `Icon` | Extended | 16px unless a size class is given; ten icons added |
| `Badge`, `Card`, `Notice`, `EmptyState`, `Avatar`, `Field` | Restyled | |
| `PageHeader` | Restyled | Eyebrow, bold title, description, actions |
| `StatTile` | New | Icon, label, number and what the number counts |
| `Panel` | New | Titled block of a signed-in page |
| `FormSection` | New | Numbered part of a long form |
| `Breadcrumb` | New | |
| `filterBarClass`, `tableClass`, `tableWrapClass` | New | List filters and tables |
| `Skeleton`, `PageSkeleton` | New | See limitations |
| `Logo`, `LogoMark` (`components/logo.tsx`) | New | Follows the tokens |
| `Pagination` | Restyled | Previous and next with icons, disabled ends |
| `ActionForm`, `SubmitButton`, `ConfirmSubmitButton` | Restyled | Behaviour unchanged |
| `WorkspaceSidebar` | Rebuilt | Active pill, employer plan card |
| `SiteHeader`, `SiteNavigation`, `SiteFooter` | Rebuilt | Top bar with bell and account chip |
| `AuthShell`, `AuthCard` | Rebuilt | Navy pitch panel, form card |
| `components/marketing.tsx` | Rebuilt | Gradient hero with slanted photograph, cards, navy banner |
| `components/dashboard.tsx` | Extended | `ActivityFeed`, `StatusRow`; chart helpers reused by admin |
| `UnlockPanel`, `CvUpload`, `ImageFileInput`, `TwoStepSettings`, worker profile sections | Restyled | |

## Routes

Every active route was reworked. "Rebuilt" means the layout changed; "restyled" means the layout was kept
and its parts were brought onto the shared components.

| Area | Routes | Status |
| --- | --- | --- |
| Public | `/` | Rebuilt: photo hero, four-step strip, benefits row, categories, privacy banner, questions |
| Public | `/how-it-works`, `/employers`, `/workers`, `/about`, `/faq`, `/contact`, `/pricing` | Rebuilt through the shared marketing components; pricing cards rebuilt |
| Public | `/terms`, `/privacy` | Restyled (text unchanged) |
| Sign-in | `/login`, `/login/verify`, `/signup`, `/signup/worker`, `/signup/employer`, `/forgot-password`, `/reset-password`, `/verify-email` | Rebuilt through `AuthShell` |
| Worker | `/dashboard` | Rebuilt: completion ring, missing steps, status, employer view, security shortcuts |
| Worker | `/profile` | Rebuilt: five numbered sections, availability, CV, live employer view |
| Worker | `/portfolio`, `/verification`, `/reports` | Rebuilt |
| Employer | `/dashboard` | Rebuilt: search, four totals, attention list, contacts, activity, membership |
| Employer | `/candidates`, `/candidates/[id]`, `/candidates/compare` | Rebuilt |
| Employer | `/contacts`, `/billing`, `/billing/receipts/[id]`, `/notifications` | Rebuilt |
| Employer | `/saved`, `/saved-searches` | Restyled |
| Employer | `/profile` (company) | Rebuilt |
| Shared | `/account`, `/account/add` | Rebuilt: section navigation, six panels |
| Admin | `/admin` | Rebuilt: totals, attention queue, quick actions, charts from real counts, requests, audit log |
| Admin | `/admin/memberships`, `/admin/unlocks`, `/admin/accounts`, `/admin/verifications`, `/admin/verifications/[id]`, `/admin/account-reports` | Rebuilt |
| System | `not-found`, `error`, `/profile/confirm`, `/saved-searches/unsubscribe`, email-confirmation banner | Restyled |

## What did not change

No database schema, migration, service, server action, permission or price was changed for the redesign.
Two small pieces of non-visual code were added:

- `lib/nav-badges.ts` `getSidebarPlan`: reads the employer's active plan for the sidebar card, with the
  existing `getActiveMembership`. A failure is logged and the card is left out.
- `lib/email.ts` `emailHtml`: every email now also carries a branded HTML version made from the same plain
  text (escaped; a link-only paragraph becomes a button). The plain text is still sent. Covered by
  `tests/email-html.test.ts`.

Wording left over from the retired job board was corrected on `/account`, `/account/add`, the CV card and
the admin accounts list (which no longer shows application and job counts).

## Checks run on the final code

| Check | Result |
| --- | --- |
| `next typegen` and `tsc --noEmit` | No errors |
| `eslint .` | No errors, no warnings |
| `npm test` | 353 of 353 passed (351 existing, 2 new) |
| `next build` (`NEXT_DIST_DIR=.next-verify`) | Succeeded |
| `scripts/e2e-smoke.mjs` against the build, test database | 141 of 141 passed |
| Screenshots, 1440px: home, employers, login, three dashboards, search, profile editor, pricing, contacts, saved, account, admin accounts | Reviewed, no horizontal overflow |
| Screenshots, 390px: employer dashboard, worker search | Reviewed; one overflow found and fixed |

## Known limitations

- No route-level loading skeletons. A `loading.tsx` on a protected route makes sign-in redirects and 404s
  answer with HTTP 200, which the end-to-end checks forbid. `PageSkeleton` exists for use inside pages.
- The logo is the linked-rings mark in SVG; the wordmark is live text. There are no PNG exports.
- Screens were checked by screenshot at two widths, not on physical devices and not with a screen reader.
  Colour contrast was chosen from the token pairs (white on `brand` is about 6:1) but not measured page by page.
- `/terms` and `/privacy` still say the platform does not verify identity. Phase 1 added optional checks by
  the team, so the legal text needs a review by the owner.
- The application name shown is whatever `NEXT_PUBLIC_APP_NAME` is set to.
- The employer plan card adds one small query to each employer page.
