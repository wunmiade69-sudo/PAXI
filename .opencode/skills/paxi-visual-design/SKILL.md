---
name: "PAXI Visual Design"
description: "Improve PAXI mobile-first UX, Telegram WebView layouts, admin dashboards, charts, accessible components, and visual consistency."
---

# PAXI visual design skill

## Existing PAXI visual language

Primary source of active design tokens: `client/src/styles/index.css`. PAXI uses a graphite/dark canvas, gold highlights for value and primary actions, violet secondary emphasis, IBM Plex Sans body copy, and Space Grotesk display text. Keep this established identity.

## Rules

- Design mobile-first for Telegram Android/iOS WebViews. Verify 320–390px widths, Android safe areas, viewport resizing, and bottom navigation overlap.
- Maintain clear hierarchy: page title, summary/status, primary action, supporting details. Avoid crowded dense tables on phones; provide stacked card alternatives.
- Use existing shared UI components and Tailwind tokens. Avoid introducing another design system or changing fonts/palette without a demonstrated reason.
- Use consistent loading skeletons, empty states, actionable errors, retry states, disabled states, confirmations, and success feedback.
- Use semantic headings, labels, keyboard focus states, descriptive icon labels, sufficient contrast, and touch targets suitable for mobile.
- Respect `prefers-reduced-motion`, `prefers-color-scheme` only where appropriate, and Telegram's content safe-area/viewport changes. Motion should clarify status, not imply a fake outcome.
- For charts, check whether the existing `recharts` dependency meets the requirement before adding another package. No Recharts chart components were found in the reviewed source. Build small responsive visualizations with accessible text summaries, clear legends/tooltips and loading/empty/error states.
- Admin charts should use bounded aggregate server endpoints; never download full user tables to the browser just to draw a chart. Do not invent missing metrics or imply a number is live if its refresh time is unknown.
- Keep sensitive wallet and user details masked in analytics and screenshots.
