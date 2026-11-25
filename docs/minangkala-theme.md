# Minangkala — draft visual review

Original Minangkabau-inspired vector architecture, songket-like geometric detail, champagne, burgundy and antique gold. No Foreverr assets or source. Reference motion was not observed interactively.

- One isolated renderer; ten groups of individual scroll-reveal targets; one shared reveal observer for the theme, one scene observer, bounded stagger and dynamic element registration.
- Cover and every rendered chapter include distinct landscape layers and 16 chapter motifs (24 on cover), CSS infinite motion, paused offscreen, reduced-motion support; CSS scroll-linked ridges where supported.
- Shared opening, chapter dock, data-driven optional content, gallery lightbox, video, RSVP/guestbook and cover rules retained.
- Original local SVG concept illustrations in storefront; **not actual HD photographs**. Replace all nine illustrations with dedicated HD Indonesian couple photos with hijab before activation. Shared existing MP4 retained. No competitor or other theme photographs reused. Price copied as provisional (149000/75000); owner must review.
- Initial inactive status in order-db; new presentation in invitation-db. Do not activate in production before assets, price and visual QA are complete.
- Verification required: lint, typecheck, unit tests, migration checks, build and disposable DB Playwright (enable theme there, run minangkala-motion.spec.ts in normal/reduced motion, collect screenshots, review motion and frame rate on actual mobile/desktop). No executed tests or browser verification claimed by this draft.

## V2 corrective review

- Replace low-opacity outline-only artwork with saturated, individually animated botanical branches, architectural detail, medallions, bird silhouettes and layered landscapes. Chapter-specific art combinations, dark/light palette and spacing. Artwork is still original vector illustration, not commissioned photography.
- Independently reveal each large object and particle via one shared artwork observer. Nested animated element preserves the continuous movement independently of entrance. Stagger content by actual DOM order within chapter; include individual countdown labels/values and form inputs. No animated cover photo transform.
- Existing migrations are untouched. No modification of theme availability or customer data. Exclusive HD demo photography remains outstanding; do not use the concept placeholder as the final product.
- Visual QA: set E2E_MINANGKALA_VISUAL=1 and E2E_RESPONSIVE_SCREENSHOTS=1 after enabling only in a disposable database. The test must then fail if theme is unavailable; inspect the screenshots and actual moving frames. No browser render of the integrated app or CI verification was available to the author; compare before merging.
