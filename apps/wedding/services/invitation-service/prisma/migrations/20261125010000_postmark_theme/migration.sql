-- Initial inactive Postmark presentation. Existing local HD demo photos are
-- temporarily reused from a single consistent couple pending dedicated assets.
-- Read the already migrated label set (including map/lightbox labels), not old defaults.
INSERT INTO "ThemePresentation" ("themeId","displayOrder","name","code","category","description","originalPrice","price","labels","demoContent","demoMedia","demoWishes")
SELECT 'postmark', 7, 'Postmark', 'MX-007', 'Vintage',
  'Surat klasik, kartu pos, dan album kenangan dengan kertas ivory dan aksen burgundy.',
  149000, 75000,
  "labels" || '{"heroTagline":"","heroDetail":"","openingButton":"Buka Undangan","galleryHeading":"Galeri"}'::jsonb,
  "demoContent", "demoMedia", "demoWishes"
FROM "ThemePresentation" WHERE "themeId" = 'ivory-studio'
ON CONFLICT ("themeId") DO NOTHING;
