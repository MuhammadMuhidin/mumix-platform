-- Inactive until exclusive Minangkabau photographs and visual review are complete.
INSERT INTO "ThemePresentation" ("themeId","displayOrder","name","code","category","description","originalPrice","price","labels","demoContent","demoMedia","demoWishes")
SELECT 'singgasana-minang', 9, 'Singgasana Minang', 'MX-009', 'Adat Minangkabau',
  'Kemegahan Rumah Gadang, ukiran emas, songket dan gerakan sinematik di setiap bagian.',
  199000, 99000, "labels",
  "demoContent",
  jsonb_build_object(
    '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/demo-id-2026-puspa-jawa-cover.webp?v=hd-hijab-101',
    'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-puspa-jawa-bride.webp?v=hd-hijab-101',
    '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-puspa-jawa-groom.webp?v=hd-hijab-101',
    'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-puspa-jawa-gallery.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000002', '/storefront/demo-id-2026-puspa-jawa-gallery-02.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000003', '/storefront/demo-id-2026-puspa-jawa-gallery-03.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000004', '/storefront/demo-id-2026-puspa-jawa-gallery-04.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000005', '/storefront/demo-id-2026-puspa-jawa-gallery-05.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000006', '/storefront/demo-id-2026-puspa-jawa-gallery-06.webp?v=hd-hijab-101',
    '7d3f01a0-9c47-4c20-8e25-000000000007', '/storefront/demo-wedding.mp4?v=1'
  ), "demoWishes"
FROM "ThemePresentation" WHERE "themeId" = 'ivory-studio'
ON CONFLICT ("themeId") DO NOTHING;
