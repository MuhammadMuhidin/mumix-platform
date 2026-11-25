# Minangkala — draft visual review

Original Minangkabau-inspired vector architecture, songket-like geometric detail, champagne, burgundy and antique gold. No Foreverr assets or source. Reference motion was not observed interactively.

- One isolated renderer; ten groups of individual scroll-reveal targets; one shared reveal observer for the theme, one scene observer, bounded stagger and dynamic element registration.
- Cover and every rendered chapter include distinct landscape layers and 16 chapter motifs (24 on cover), CSS infinite motion, paused offscreen, reduced-motion support; CSS scroll-linked ridges where supported.
- Shared opening, chapter dock, data-driven optional content, gallery lightbox, video, RSVP/guestbook and cover rules retained.
- Original local SVG concept illustrations in storefront; **not actual HD photographs**. Replace all nine illustrations with dedicated HD Indonesian couple photos with hijab before activation. Shared existing MP4 retained. No competitor or other theme photographs reused. Price copied as provisional (149000/75000); owner must review.
- Initial inactive status in order-db; new presentation in invitation-db. Do not activate in production before assets, price and visual QA are complete.
- Verification required: lint, typecheck, unit tests, migration checks, build and disposable DB Playwright (enable theme there, run minangkala-motion.spec.ts in normal/reduced motion, collect screenshots, review motion and frame rate on actual mobile/desktop). No executed tests or browser verification claimed by this draft.
