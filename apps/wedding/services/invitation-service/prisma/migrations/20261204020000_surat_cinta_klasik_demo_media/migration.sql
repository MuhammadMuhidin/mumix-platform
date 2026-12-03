-- DEMO only. Preserve the existing cover, original gallery, and other theme metadata.
-- Add the two portrait roles, five editorial crops and the shared demo video.
UPDATE "ThemePresentation" AS presentation
SET "demoContent" = jsonb_set(
  presentation."demoContent" || jsonb_build_object(
    'bridePhoto', 'd67b3368-f63c-42ce-8e26-9fd491d99984',
    'groomPhoto', '13b1fdaf-e864-4e06-9995-fed1afaac326'
  ),
  '{media}',
  COALESCE((
    SELECT jsonb_agg(item ORDER BY ordinal)
    FROM jsonb_array_elements(presentation."demoContent"->'media') WITH ORDINALITY AS m(item, ordinal)
    WHERE item->>'id' NOT IN ('d67b3368-f63c-42ce-8e26-9fd491d99984', '13b1fdaf-e864-4e06-9995-fed1afaac326', '7d3f01a0-9c47-4c20-8e25-000000000002', '7d3f01a0-9c47-4c20-8e25-000000000003', '7d3f01a0-9c47-4c20-8e25-000000000004', '7d3f01a0-9c47-4c20-8e25-000000000005', '7d3f01a0-9c47-4c20-8e25-000000000006', '7d3f01a0-9c47-4c20-8e25-000000000007')
      AND item->>'kind' <> 'VIDEO'
  ), '[]'::jsonb) || jsonb_build_array(
    jsonb_build_object('id', 'd67b3368-f63c-42ce-8e26-9fd491d99984', 'kind', 'PHOTO'),
    jsonb_build_object('id', '13b1fdaf-e864-4e06-9995-fed1afaac326', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000002', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000003', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000004', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000005', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000006', 'kind', 'PHOTO'),
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000007', 'kind', 'VIDEO')
  ), true
),
"demoMedia" = (
  COALESCE(presentation."demoMedia", '{}'::jsonb) -
  ARRAY(SELECT item->>'id' FROM jsonb_array_elements(presentation."demoContent"->'media') AS m(item)
        WHERE item->>'kind' = 'VIDEO')
) || jsonb_build_object(
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/surat-cinta-klasik-bride.svg?v=1',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/surat-cinta-klasik-groom.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000002', '/storefront/surat-cinta-klasik-gallery-02.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000003', '/storefront/surat-cinta-klasik-gallery-03.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000004', '/storefront/surat-cinta-klasik-gallery-04.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000005', '/storefront/surat-cinta-klasik-gallery-05.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000006', '/storefront/surat-cinta-klasik-gallery-06.svg?v=1',
  '7d3f01a0-9c47-4c20-8e25-000000000007', '/storefront/demo-wedding.mp4?v=1'
)
WHERE presentation."themeId" = 'surat-cinta-klasik';
