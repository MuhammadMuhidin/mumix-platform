# Postmark — review checklist

Design: [Figma](https://www.figma.com/design/uV0Jwcm2QpqpGgN7zU3TgU?node-id=1-2), [Canva](https://canva.link/vyx5t6sygi7ti3t).

Vintage correspondence: ivory paper, burgundy ink, envelope opening, postcards, framed gallery, letter timeline and reply form. Shared guestbook, opening, navigation, media and business contracts are retained. No invented copy or extra section numbering.

New theme is inactive after migration. The initial demonstration deliberately uses the same complete existing Ivory Studio dataset as a temporary placeholder, not a new photo collection. Before activation: replace with dedicated consistent Indonesian hijab couple HD cover, portraits, six or more distinct gallery photos, versioned local URLs and matching storefront cover; verify price with owner. RSVP success uses existing guestbook feedback; no new success animation is claimed.

Verification: run frontend lint/typecheck/unit tests, both database migration checks, and responsive Playwright (including Postmark after enabling it in a disposable test environment) with E2E_RESPONSIVE_SCREENSHOTS=1. Check normal/reduced motion, opening focus, fixed desktop photo, optional section absence, gallery popup/scroll, and no overflow at every documented viewport. Do not activate in production before reviewing screenshots and replacing placeholder photos.
