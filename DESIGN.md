---
version: alpha
name: MUMIX
description: Light, compact interfaces for the MUMIX catalogue and six independent products.
colors:
  canvas: "#f5f7fa"
  surface: "#ffffff"
  ink: "#253746"
  muted: "#52616e"
  primary: "#253746"
  resto: "#14654c"
  reservasi: "#7856b8"
  kas: "#245bc2"
  kos: "#a14a08"
  laundry: "#0e7490"
  absen: "#be185d"
typography:
  body:
    fontFamily: system-ui
    fontSize: 15px
    lineHeight: 1.55
  form-input:
    fontFamily: system-ui
    fontSize: 16px
    lineHeight: 1.5
rounded:
  control: 8px
  panel: 12px
spacing:
  unit: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
motion:
  feedback:
    duration: 160ms
    timingFunction: ease
  transition:
    duration: 200ms
    timingFunction: ease
  reveal:
    duration: 240ms
    timingFunction: ease-out
components:
  page:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "{spacing.xs} {spacing.md}"
    height: 44px
  primary-button-resto:
    backgroundColor: "{colors.resto}"
    textColor: "{colors.surface}"
  primary-button-reservasi:
    backgroundColor: "{colors.reservasi}"
    textColor: "{colors.surface}"
  primary-button-kas:
    backgroundColor: "{colors.kas}"
    textColor: "{colors.surface}"
  primary-button-kos:
    backgroundColor: "{colors.kos}"
    textColor: "{colors.surface}"
  primary-button-laundry:
    backgroundColor: "{colors.laundry}"
    textColor: "{colors.surface}"
  primary-button-absen:
    backgroundColor: "{colors.absen}"
    textColor: "{colors.surface}"
  empty-state:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    rounded: "{rounded.panel}"
    padding: "{spacing.md}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "{spacing.md}"
---

# MUMIX design contract

## Overview

Use the light canvas, white surfaces and quiet borders for the catalogue, sign-in, public customer flows, customer workspaces and administration. Apply the same markup and states to equivalent components. Resto, Reservasi and Kas establish the behavior of product navigation, plan selection, account flows and workspaces.

## Colors

- Use each product accent, darker interaction color and tint from [brand.css](design-system/brand.css). Keep existing font stacks, including Georgia in the marketing views that already use it and the existing report and receipt fonts.
- Place primary actions in the product accent with white text. Use the darker accent for hover and pressed states and retain visible focus in every state. Use color and text to convey semantic statuses.
- Use `#dce3e9` for hairlines and `#788795` for input boundaries that need 3:1 contrast.

## Layout

- Use 4px spacing increments for fixed spacing. Keep responsive values fluid where the layout requires them. Use a hairline border and 8–12px radii for cards, forms, controls and dialogs. Reserve elevation for floating layers. Use translucency and blur only for navigation.
- Wrap grids and navigation at supported breakpoints. Keep forms, focus rings and content within the viewport at 320 CSS pixels and with text enlarged. Compress wide data tables using the product's existing responsive table pattern.

## Motion & Micro-interaction

Use 160ms for control feedback, 200ms for interactive transitions and 240ms for viewport reveal. Keep revealed content available without scripting and suppress animation and smooth scrolling for reduced motion.

## Components

- The catalogue links directly to the six product origins. Every card offers one product link and uses the same preview timing. The product header provides Beranda, Paket and the session-appropriate account link on storefronts. On mobile these links form the bottom dock. The product home itself needs no repeated hero actions.
- Use the same public plan grid, plan card, details dialog and empty state in each product. Empty copy is **Belum ada paket yang tersedia.** Descriptions, prices, comparisons and WhatsApp links come from each product's existing data.
- Use the shared login shell, password controls, dashboard navigation, pagination and loading patterns. Preserve labels, error and status announcements, dialog focus return, dismissal and validation. Use native elements for their expected keyboard behavior.
- Meet WCAG 2.2 AA, including 4.5:1 for normal text, 3:1 for large text and meaningful control boundaries, focus visibility and focus that remains clear of sticky navigation. Use a 44px minimum for shared action and navigation targets.

## Do's and Don'ts

Edit the source in [design-system](design-system/README.md), run `python3 -B design-system/sync-brand.py` and verify with `--check`. Keep generated copies in each independent build context. Product adapters keep their query, authorization, routing, data and domain-specific presentation contracts.

Check desktop and mobile in the browser, including hover, press, navigation, keyboard focus, reduced motion, empty and populated plans. Use the platform gates defined in [Platform CI on WSL](infra/runner/README.md).

Design references [Linear design analysis](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/linear.app/DESIGN.md) and [DESIGN.md format](https://github.com/google-labs-code/design.md).
