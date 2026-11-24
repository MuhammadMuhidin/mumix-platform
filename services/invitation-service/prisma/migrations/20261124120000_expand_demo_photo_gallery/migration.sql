-- Expand only DEMO galleries to six distinct photos per theme.
-- Preserve the existing cover/profile/first gallery IDs and URLs.
-- LIVE Invitation rows, customer media and historical migrations are untouched.
UPDATE "ThemePresentation"
SET
  "demoContent" = jsonb_set(
    "demoContent",
    '{media}',
    COALESCE("demoContent"->'media', '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000002', 'kind', 'PHOTO'),
      jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000003', 'kind', 'PHOTO'),
      jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000004', 'kind', 'PHOTO'),
      jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000005', 'kind', 'PHOTO'),
      jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000006', 'kind', 'PHOTO')
    ),
    true
  ),
  "demoMedia" = "demoMedia" || jsonb_build_object(
    '7d3f01a0-9c47-4c20-8e25-000000000002', '/storefront/demo-id-2026-' || "themeId" || '-gallery-02.webp',
    '7d3f01a0-9c47-4c20-8e25-000000000003', '/storefront/demo-id-2026-' || "themeId" || '-gallery-03.webp',
    '7d3f01a0-9c47-4c20-8e25-000000000004', '/storefront/demo-id-2026-' || "themeId" || '-gallery-04.webp',
    '7d3f01a0-9c47-4c20-8e25-000000000005', '/storefront/demo-id-2026-' || "themeId" || '-gallery-05.webp',
    '7d3f01a0-9c47-4c20-8e25-000000000006', '/storefront/demo-id-2026-' || "themeId" || '-gallery-06.webp'
  )
WHERE "themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura');
