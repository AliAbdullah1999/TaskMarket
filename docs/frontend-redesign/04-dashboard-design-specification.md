# 04 — Connect HR Dashboard Design Specification

The current dashboards are considered visually basic. The redesign must be a substantial information-architecture and layout improvement, not merely a colour and border refresh.

All dashboards share one design system and application shell but must be purpose-built for their role.

## 1. Dashboard-wide principles

- Strong page-level hierarchy.
- Useful, contextual metric cards.
- Clear primary action for each role.
- Well-designed tables and activity feeds.
- Real data only.
- Meaningful charts only where the data supports them.
- Purposeful whitespace and balanced density.
- Consistent navigation.
- Excellent mobile layouts.
- Loading, empty, error and success states.
- No generic dashboard-template repetition.

Do not create fake metrics, sample production records, unsupported performance percentages, fictional activity or placeholder charts in production.

## 2. Shared application shell

Desktop:
- Role-specific sidebar.
- Brand logo.
- Clear active navigation.
- Page title and optional breadcrumbs.
- Contextual page actions.
- Account menu.
- Notification entry only if notification functionality exists.

Mobile:
- Compact header.
- Accessible drawer or deliberate bottom navigation.
- Clear account access.
- Touch-friendly navigation and controls.

Keep the shell visually light. Use white and neutral surfaces with green for selected states and important actions. Sidebar must not overpower page content.

## 3. Worker dashboard — personal professional workspace

### Main user questions

1. Is my profile complete?
2. Is my profile visible to employers?
3. What information is missing?
4. How can I improve my profile?

### Recommended layout

**Top section**
- Friendly, concise welcome.
- Page title.
- Profile visibility status.
- Primary action to edit or preview profile.

**Profile health panel**
- Completion percentage, calculated from existing profile-completeness logic.
- Progress indicator.
- Missing setup items.
- Direct links to complete each item.

**Profile status**
- Visible/hidden state.
- CV uploaded/not uploaded.
- Email verification state if relevant.
- Clear explanation of privacy.

**Profile preview**
- A compact preview of the public profile.
- Only information that is actually public.

**Account and security shortcuts**
- Account settings.
- Password and two-factor settings.
- Session management.

### Do not invent

Do not show profile views, employer interest, contact requests, application activity, job recommendations or hiring probability unless these capabilities exist and are supported by real data.

### Worker dashboard acceptance

A worker should understand profile completeness and visibility within seconds and be able to reach the next setup action without searching through the interface.

## 4. Employer dashboard — hiring workspace

This is the most commercially important dashboard and receives the highest design priority.

### Main user questions

1. How do I find workers?
2. How many workers are available?
3. What contacts have I unlocked?
4. Are any payments awaiting approval?
5. What membership benefits do I currently have?

### Recommended layout

**A. Hiring search hero**
- Prominent search input.
- Search by trade, skill or profession.
- Clear Find workers action.
- Optional category shortcuts only when backed by actual platform categories.
- Avoid an oversized marketing banner that pushes useful information below the fold.

**B. Key metrics**
Use existing data for:
- Available worker count.
- Unlocked contact count.
- Pending unlock requests.
- Service fees paid.

Only show metrics that can be calculated correctly. Provide clear definitions. Do not add arbitrary percentage changes.

**C. Membership overview**
- Current plan.
- Membership status.
- Expiry date.
- Eligible worker categories.
- Renewal availability/status.
- Link to billing or membership management.

**D. Recent activity**
Use actual events, such as:
- Contact unlocked.
- Payment submitted.
- Payment approved or rejected.
- Membership activated.
- Renewal reminder sent, if tracked.

**E. Recent unlocked contacts**
- Public/professional label where appropriate.
- City and relevant unlocked identity information according to access rules.
- Unlock date.
- Link to the existing unlocked contact record.

**F. Pending actions**
- Payment requests requiring attention.
- Membership renewal when eligible.
- Other real account actions.

### Employer dashboard priority

The worker-search action must be visually dominant. The dashboard should help an employer resume hiring activity, not merely inspect account statistics.

### Employer dashboard acceptance

An employer should be able to reach worker search immediately, understand membership eligibility and identify pending payment actions without navigating multiple pages.

## 5. Admin dashboard — operational command centre

### Main user questions

1. What needs administrator attention?
2. Are memberships waiting for review?
3. Are unlock payments waiting for confirmation?
4. What is happening across worker and employer accounts?
5. What recent administrative actions occurred?

### Recommended layout

**A. Platform overview**
- Total workers.
- Total employers.
- Active memberships.
- Unlocked contacts.

**B. Attention queue**
A prominent, actionable panel for:
- Pending membership requests.
- Pending unlock payment requests.
- Operational alerts supported by current health/maintenance data.

Each item links directly to the relevant review screen.

**C. Marketplace overview**
Only if data supports it:
- Workers by city.
- Workers by category.
- Registration trends.
- Membership activity.
- Unlock transaction trends.

Use appropriate charts, labels, time ranges and empty states. Avoid decorative charts.

**D. Payment activity**
Separate membership payments from contact-unlock payments. Do not label service fees as company revenue unless accounting and refund data support that calculation.

**E. Recent administrative activity**
Concise audit preview with action, actor, affected account and timestamp. Link to full audit history.

**F. Quick actions**
- Review memberships.
- Review contact payments.
- Find accounts.
- Open audit history.

### Admin dashboard acceptance

An administrator should see pending operational work immediately and reach the correct review workflow with minimal navigation. Preserve role restrictions and audit behaviour.

## 6. Metric and chart rules

- Every metric must have a traceable data source.
- Define what each metric counts.
- Respect date ranges and time zones.
- Avoid misleading totals that combine membership payments and unlock payments.
- Do not invent comparison periods or growth rates.
- Use charts only when they help explain a real pattern.
- Provide a useful empty state when data is insufficient.
- Do not expose private worker information in aggregate views.

## 7. Dashboard responsive rules

Desktop:
- Balanced multi-column layout.
- Consistent content width.
- Search and attention panels near the top.
- Tables and activity feeds with readable density.

Tablet:
- Reduce column count.
- Stack panels in priority order.
- Make sidebar collapsible.
- Ensure filters remain accessible.

Mobile:
- Single-column flow.
- Search remains prominent.
- Metrics use compact cards or a readable list.
- Tables become cards or use deliberate horizontal handling.
- Payment actions and statuses remain understandable.
- Avoid dense chart labels and horizontal overflow.

## 8. Visual acceptance criteria

A dashboard is not complete merely because the old layout has new colours.

It must demonstrate:
- Improved hierarchy.
- Role-specific information architecture.
- Clear primary actions.
- Consistent spacing and alignment.
- Purposeful use of cards.
- High-quality tables and activity views.
- Realistic data density without clutter.
- Responsive behaviour.
- Complete states for loading, empty, error and success.
- Preserved functionality and privacy.
