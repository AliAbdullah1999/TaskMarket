# 02 — Connect HR Design Tokens & Component System

This document defines the shared frontend visual system. Centralize tokens and reuse components. Do not create a parallel design system if equivalent foundations already exist.

> **Palette changed on 26 December 2026.** The owner replaced the green palette below with **Connect HR — Corporate Blue**. The token names and their uses are unchanged; only the values differ. The values in force are in `app/globals.css`:
>
> | Use | Hex |
> |---|---|
> | Primary (actions, links, active states) | `#1D5FB4` |
> | Hover | `#174E96` |
> | Deep navy (headings, footer) | `#12294A` |
> | Light blue (soft brand backgrounds) | `#EAF2FC` |
> | Soft accent | `#D5E5F8` |
> | Page | `#F3F6FB` |
> | Surface | `#FFFFFF` |
> | Text | `#1F2A3A` |
>
> Success, warning and error colours are as listed below. Where this document or document 01 says "green" or "sage", read "blue" and "soft blue".

## 1. Colour tokens

| Token | Hex | Intended use |
|---|---|---|
| `--color-brand-primary` | `#246B50` | Primary actions, active states, links |
| `--color-brand-hover` | `#1D5842` | Hover and pressed states |
| `--color-brand-deep` | `#153E31` | Footer and strong emphasis |
| `--color-brand-light` | `#E8F2EC` | Soft brand backgrounds |
| `--color-brand-subtle` | `#F2F7F3` | Highlighted sections |
| `--color-sage-accent` | `#B9D2C0` | Restrained decorative accents |
| `--color-page` | `#F7F9F7` | Application page background |
| `--color-surface` | `#FFFFFF` | Cards, forms and panels |
| `--color-surface-secondary` | `#EFF3EF` | Secondary sections |
| `--color-text-primary` | `#202923` | Main text and headings |
| `--color-text-secondary` | `#66736A` | Supporting text |
| `--color-text-muted` | `#87928A` | Helper information |
| `--color-border` | `#E3EAE4` | Dividers and component borders |
| `--color-border-strong` | `#CDD8CF` | Input emphasis |

### Semantic colours

| State | Background | Foreground |
|---|---|---|
| Success | `#EAF5EE` | `#246B50` |
| Warning | `#FFF5E5` | `#94621B` |
| Error | `#FCEEEE` | `#B53B3B` |
| Information | `#EDF4FA` | `#315F8A` |
| Neutral | `#F0F3F1` | `#59645D` |

Status must never be communicated by colour alone. Include text and, where useful, an icon. Verify contrast for actual foreground/background pairings; do not assume every palette pairing passes accessibility requirements.

Suggested visual balance: predominantly white/near-white, then light neutrals and sage, with green reserved for emphasis. Treat proportions as guidance, not a rigid quota.

## 2. Typography

Retain Inter unless the repository reveals a compelling reason to change it. Avoid adding font dependencies unnecessarily.

| Role | Desktop | Mobile | Weight |
|---|---:|---:|---|
| Hero | 48–56px | 34–40px | 700 |
| Page title | 32–36px | 27–30px | 650–700 |
| Section title | 24–28px | 21–24px | 600–650 |
| Card title | 18–20px | 17–19px | 600 |
| Body | 15–16px | 15–16px | 400 |
| Secondary | 14px | 14px | 400 |
| Label | 13–14px | 13–14px | 500–600 |
| Metadata | 12–13px | 12–13px | 500 |

Use sentence case. Avoid excessive uppercase eyebrow labels and widely tracked micro-headings. Maintain comfortable line height. Use tabular numerals for money and metrics. Do not make essential information depend on small text.

## 3. Spacing

Use a 4px-based scale:

| Token | Value |
|---|---:|
| `space-1` | 4px |
| `space-2` | 8px |
| `space-3` | 12px |
| `space-4` | 16px |
| `space-6` | 24px |
| `space-8` | 32px |
| `space-12` | 48px |
| `space-16` | 64px |
| `space-20` | 80px |

Marketing pages can be more spacious. Operational dashboards should be more compact without becoming cramped.

## 4. Radius and elevation

| Component | Radius |
|---|---:|
| Small badges | 6px |
| Inputs | 9px |
| Buttons | 9px |
| Dropdowns | 10px |
| Standard cards | 14px |
| Large panels | 18px |
| Dialogs | 16px |

Use subtle or no shadow on standard cards. Dropdowns may use light elevation; dialogs may use medium elevation. Prefer borders, hierarchy and whitespace over floating-card overload.

## 5. Shared component standards

Standardize and reuse:
- Buttons: primary, secondary, tertiary and destructive.
- Inputs, textareas, selects and searchable selects.
- Form labels, helper text and field errors.
- Badges and status indicators.
- Cards and metric cards.
- Tables, pagination and filter bars.
- Dialogs and confirmation flows.
- Dropdowns and menus.
- Page headers and breadcrumbs.
- Sidebars, top bars and mobile navigation.
- Alerts, toasts and inline feedback.
- Empty states, loading skeletons and error states.
- Avatars and profile summaries.

Button height guidance:
- Small: 34–36px.
- Standard: 42–44px.
- Large: 48–50px.

Use consistent icon sizing and spacing. Use the existing Lucide icon package if installed; do not mix unrelated icon families.

## 6. Forms

- Use visible labels above controls.
- Do not rely on placeholders as labels.
- Use clear required/optional indicators.
- Provide helper text where needed.
- Associate errors with the correct field.
- Show a visible keyboard focus state.
- Use touch-friendly controls on mobile.
- Preserve existing validation and server-side enforcement.

## 7. Tables and data

- Clear headings and alignment.
- Consistent row height.
- Subtle separators.
- Responsive handling on small screens.
- Accessible sorting controls.
- Real pagination and filtering where supported.
- Clear empty, loading and error states.
- Never fabricate records or metrics for visual completeness.

## 8. Icons, avatars and status

Use one consistent Lucide icon family and stroke weight. Pair unfamiliar icons with text labels. Use initials-based avatars where there is no profile photograph. Do not style avatars to imply identity verification.

Badges must reflect actual backend states. Examples include Active, Pending, Expired, Rejected, Approved, Suspended, Visible, Hidden and Unlocked, but only use statuses that exist in the application.

## 9. Responsive design

Design for desktop, tablet and mobile rather than simply shrinking desktop.

- Desktop: structured sidebar or navigation, comfortable content width and multi-column layouts where useful.
- Tablet: reduced columns, collapsible filters and adaptable navigation.
- Mobile: single-column content, compact header, touch-friendly actions, stacked profile details and accessible filter drawers.

Prevent horizontal overflow. Tables must have a deliberate mobile treatment. Search and payment workflows must remain usable on small screens.

## 10. Accessibility

Target WCAG 2.2 AA.

Include keyboard navigation, visible focus, semantic headings, accessible labels, screen-reader-friendly controls, descriptive action names, accessible error messages, sufficient contrast, non-colour status cues, touch-friendly targets and reduced-motion support.
