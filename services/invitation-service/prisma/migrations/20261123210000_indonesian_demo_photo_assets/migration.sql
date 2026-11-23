-- Replace only demo media with four unique Indonesian wedding photos per theme.
-- Keep live invitations, customer uploads, and historical migrations unchanged.

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-botanical-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-botanical-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-botanical-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-botanical-gallery.webp'
)
WHERE "themeId" = 'botanical';

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-nocturne-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-nocturne-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-nocturne-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-nocturne-gallery.webp'
)
WHERE "themeId" = 'nocturne';

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-velvet-rose-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-velvet-rose-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-velvet-rose-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-velvet-rose-gallery.webp'
)
WHERE "themeId" = 'velvet-rose';

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-puspa-jawa-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-puspa-jawa-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-puspa-jawa-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-puspa-jawa-gallery.webp'
)
WHERE "themeId" = 'puspa-jawa';

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-ivory-studio-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-ivory-studio-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-ivory-studio-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-ivory-studio-gallery.webp'
)
WHERE "themeId" = 'ivory-studio';

UPDATE "ThemePresentation"
SET "demoMedia" = COALESCE("demoMedia", '{}'::jsonb) || jsonb_build_object(
  '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-azura-cover.webp',
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-azura-bride.webp',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-azura-groom.webp',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-azura-gallery.webp'
)
WHERE "themeId" = 'azura';
