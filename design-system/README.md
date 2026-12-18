# Mumix design system

Follow the [MUMIX design contract](../DESIGN.md) and edit canonical files here. Run `python3 -B design-system/sync-brand.py` from the root, commit the generated product copies, then run the same command with `--check`. Keep each Docker build independent. Preserve technical CSS identifiers and [public names](../README.md).

- **Navigation.** Use the shared header, product accents and accessible mobile dock. Show the dashboard link only after session validation. Keep Landing’s catalogue navigation separate. Dashboard tabs wrap on desktop. Mobile drawers must handle keyboard focus, dismissal and focus return.
- **Plans.** Use the subscription grid, card and empty-state components. Keep prices, descriptions, optional comparisons and featured state tied to real plan data. Test four cards, tablet rows and narrow screens. Align actions within a row.
- **Accounts.** Use the login shell, password fields, email status and password change controls. Preserve server role routing and product validation. Mask issued credentials, allow explicit copying and closing, and never persist them in browser storage.
- **Interaction.** Keep modal headings, pagination, disabled states and loading feedback consistent. Product adapters own data, actions and authorization. Derive onboarding from authenticated tenant data. Use skeletons only while data loads. Serve complete static Landing content immediately.
- **Motion.** Opt in with `data-reveal` or `data-reveal-group`. Content starts visible without observation. Honor reduced motion and reveal focused controls. Keep subscription cards and expandable details stationary during pointer focus. Check contrast after transitions, keyboard navigation, error feedback and horizontal overflow on mobile and desktop.
