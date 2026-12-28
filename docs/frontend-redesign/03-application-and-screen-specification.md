# 03 — HRMARKETPK Application & Screen Redesign Specification

## 1. Product definition

HRMARKETPK is a Pakistan-oriented worker directory and paid contact marketplace.

Primary workflow:

**Worker registers → completes professional profile → employer searches → employer reviews profile → employer unlocks contact and CV → both parties arrange hiring directly.**

It is not an active public job board. Legacy job-board modules may remain for compatibility, but must not be reactivated or used to redefine the current product.

## 2. Roles and access

| Role | Experience |
|---|---|
| Guest | Public pages and account creation |
| Worker | Profile, CV, visibility and account settings |
| Employer | Worker search, contact unlocks, billing and membership |
| Administrator | Memberships, payments, accounts and audit |
| Legacy account | Existing migration/role-selection flow, as implemented |

Role access must remain enforced server-side. Hiding a link or button is not authorization.

## 3. Public website

Active public pages to inspect and redesign:
- Home.
- How it works.
- For employers.
- For workers.
- About.
- Pricing.
- FAQ.
- Contact.
- Terms.
- Privacy.
- Login and signup.
- Password recovery.
- Email verification.
- Security.txt and relevant error pages.

### Header

Use a clean white header, restrained divider, clear navigation and obvious account actions. Mobile navigation must be accessible and compact.

### Homepage

Hero heading:

**Find skilled people. Connect directly.**

Supporting copy:

Discover workers and professionals across Pakistan. Review their skills and experience before unlocking their contact details.

Primary CTA: **Find skilled workers**  
Secondary CTA: **Create a free worker profile**

Recommended sections:
1. Hero and primary actions.
2. How HRMARKETPK works.
3. Employer benefits.
4. Worker benefits.
5. Professional categories.
6. Privacy and contact unlocking.
7. Pricing overview.
8. FAQs.
9. Final CTA.
10. Footer.

Use actual product UI previews or illustrative visuals. Do not present HRMARKETPK as a job-listing board.

### How it works

Employer journey:
1. Create an account.
2. Choose a membership.
3. Search worker profiles.
4. Review skills and experience.
5. Unlock contact details.
6. Contact the worker directly.

Worker journey:
1. Create a free account.
2. Complete a professional profile.
3. Add skills and experience.
4. Upload an optional CV.
5. Control profile visibility.
6. Be discoverable by employers.

Do not promise employment or guaranteed contact.

### Pricing

Show membership price, duration, eligible worker categories, separate contact-unlock fees, renewal rules, payment methods and administrator approval requirements where applicable. Keep all prices and entitlements driven by existing centralized business rules. Do not hardcode a second pricing system in the UI.

Existing plan rules:
- Basic: PKR 1,500/year; daily-wage category; daily-wage unlock PKR 100.
- Pro: PKR 5,000/year; daily-wage and salaried; daily-wage unlock PKR 100; salaried unlock PKR 15,000.
- Business: PKR 10,000/year; both categories; daily-wage unlock PKR 100; salaried unlock PKR 10,000.
- Membership duration: 365 days.
- No automatic renewal.
- Renewals available in the final seven days, subject to current implementation.
- Membership and contact unlock charges must be visually distinct.

Confirm actual current values from `lib/constants.ts` and `lib/entitlements.ts` before changing UI copy.

## 4. Worker experience

Navigation should remain simple:
- Overview.
- My profile.
- CV.
- Account settings.

### Worker dashboard

The dashboard should answer:
1. Is my profile complete?
2. Can employers find me?
3. What setup steps remain?
4. How do I improve my profile?

Use profile completion, visibility status, missing setup steps, public profile preview, CV status and a clear privacy explanation. Do not invent profile impressions, views, leads or contact requests unless they exist and are supported by real data.

### Worker profile editor

Organize:
- Professional headline/trade.
- Work category.
- City.
- Experience.
- Skills.
- Work summary.
- CV.

Keep the form mobile-friendly and preserve existing validation. Retain the current PDF CV size limit of 2 MB unless separately approved.

### Visibility control

Explain the real consequence of hiding a profile. Example:

"When your profile is hidden, employers cannot find it in worker search. Your account and previously unlocked contacts are not deleted."

### Account settings

Organize personal information, email verification, password, two-factor authentication, connected accounts, sessions, data export and account deletion. Sensitive actions require clear explanations and confirmations.

## 5. Employer experience

Navigation:
- Overview.
- Find workers.
- Unlocked contacts.
- Billing.
- Membership.
- Account settings.

### Worker search

This is a critical product screen.

Search controls:
- Keyword.
- Trade/category.
- City.
- Work category.
- Experience.
- Sort order.

Existing sort options include recently updated, matching skills and experience. Confirm exact implemented filters before adding UI controls.

Worker result cards may display:
- Professional headline.
- Skills.
- Experience.
- City.
- Work category.
- Public work summary.
- Updated information only if available and accurate.

Never expose name, phone, email or CV before a valid unlock.

### Worker profile

Show the public technical profile with a clear hierarchy:
1. Headline.
2. Work category.
3. City.
4. Experience.
5. Skills.
6. Work summary.
7. CV availability indicator, if supported.
8. Contact-unlock panel.

The unlock panel must explain the applicable fee, plan eligibility, payment process and information revealed after successful unlock.

### Unlocked contacts

Show only contact information available under the employer's valid unlock record. Include relevant unlock date, payment status and protected CV access. Preserve existing contact retention rules after membership expiry.

### Billing and membership

Separate membership payments, contact unlocks, manual payment requests, receipts, pending approvals, rejected requests and membership expiry. Use consistent PKR formatting. Do not imply refunds, invoicing, automatic gateway renewals or other unsupported features.

## 6. Administrator experience

Navigation:
- Overview.
- Memberships.
- Contact unlock payments.
- Accounts.
- Audit history.
- Account settings.

### Overview

Show actual database-backed totals:
- Workers.
- Employers.
- Active memberships.
- Pending memberships.
- Pending unlock payments.
- Unlocked contacts.
- Recent administrative actions.
- Operational alerts.

### Membership management

Show account, requested plan, payment reference, request date and current status. Approval/rejection actions require confirmation and clear feedback.

### Contact unlock payments

Show employer, worker reference, category, applicable fee, external payment reference, submission date and payment status.

### Account management

Provide searchable/filterable account records with role, status and relevant membership information. Preserve administrator protections.

### Audit history

Show action, administrator, affected account, timestamp, reference and outcome. Avoid unnecessary sensitive data in summaries.

## 7. Email and branded surfaces

Review and align:
- Verification emails.
- Password reset emails.
- Membership request/approval/rejection emails.
- Contact unlock payment updates.
- Receipts and renewal reminders.
- Account security notifications.
- Metadata, Open Graph images, favicon, application icons and error pages.

Keep email content accurate to actual events and backend states.

## 8. Screen-level quality requirements

Every active screen must have:
- Clear page title and purpose.
- Consistent navigation.
- Appropriate primary action.
- Clear hierarchy.
- Loading state.
- Empty state with a useful next step.
- Error state with understandable recovery guidance.
- Success feedback where actions occur.
- Responsive layout.
- Keyboard and screen-reader support.

Avoid redesigning each route as an isolated page. All screens must use the shared design system.
