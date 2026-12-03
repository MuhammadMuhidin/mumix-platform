-- DEMO only. Keep existing cover, shared video, labels and LIVE media unchanged.
UPDATE "ThemePresentation"
SET "demoMedia" = "demoMedia" || jsonb_build_object(
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/demo-id-2026-minangkala-bride.webp?v=minangkala-photo-1',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/demo-id-2026-minangkala-groom.webp?v=minangkala-photo-1',
  'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/demo-id-2026-minangkala-gallery.webp?v=minangkala-photo-1',
  '7d3f01a0-9c47-4c20-8e25-000000000002', '/storefront/demo-id-2026-minangkala-gallery-02.webp?v=minangkala-photo-1',
  '7d3f01a0-9c47-4c20-8e25-000000000003', '/storefront/demo-id-2026-minangkala-gallery-03.webp?v=minangkala-photo-1',
  '7d3f01a0-9c47-4c20-8e25-000000000004', '/storefront/demo-id-2026-minangkala-gallery-04.webp?v=minangkala-photo-1',
  '7d3f01a0-9c47-4c20-8e25-000000000005', '/storefront/demo-id-2026-minangkala-gallery-05.webp?v=minangkala-photo-1',
  '7d3f01a0-9c47-4c20-8e25-000000000006', '/storefront/demo-id-2026-minangkala-gallery-06.webp?v=minangkala-photo-1'
)
WHERE "themeId" = 'minangkala';
