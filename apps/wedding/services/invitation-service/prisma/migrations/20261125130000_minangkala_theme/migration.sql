-- Inactive concept preview: original vector illustrations are provisional, not HD photographs.
-- Replace the entire demo photo set with an exclusive consistent Indonesian couple before activation.
INSERT INTO "ThemePresentation" ("themeId","displayOrder","name","code","category","description","originalPrice","price","labels","demoContent","demoMedia","demoWishes")
SELECT 'minangkala', 8, 'Minangkala', 'MX-008', 'Adat Minangkabau',
  'Ilustrasi Rumah Gadang berlapis dengan motif songket dan transisi sinematik setiap elemen.',
  149000, 75000, "labels",
  "demoContent",
  jsonb_build_object(
    '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-minangkala-cover.svg?v=1',
    'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-minangkala-bride.svg?v=1',
    '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-minangkala-groom.svg?v=1',
    'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-minangkala-gallery.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000002', '/storefront/demo-id-2026-minangkala-gallery-02.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000003', '/storefront/demo-id-2026-minangkala-gallery-03.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000004', '/storefront/demo-id-2026-minangkala-gallery-04.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000005', '/storefront/demo-id-2026-minangkala-gallery-05.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000006', '/storefront/demo-id-2026-minangkala-gallery-06.svg?v=1',
    '7d3f01a0-9c47-4c20-8e25-000000000007', '/storefront/demo-wedding.mp4?v=1'
  ), "demoWishes"
FROM "ThemePresentation" WHERE "themeId" = 'ivory-studio'
ON CONFLICT ("themeId") DO NOTHING;
