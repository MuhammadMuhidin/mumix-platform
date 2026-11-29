-- One shared, local video for built-in DEMO content; never change LIVE.
-- Preserve every photo and its order. Replace any previous demo video.
UPDATE "ThemePresentation" AS presentation
SET "demoContent" = jsonb_set(
  presentation."demoContent", '{media}',
  COALESCE((
    SELECT jsonb_agg(item ORDER BY ordinal)
    FROM jsonb_array_elements(presentation."demoContent"->'media') WITH ORDINALITY AS m(item, ordinal)
    WHERE item->>'kind' <> 'VIDEO'
  ), '[]'::jsonb) || jsonb_build_array(
    jsonb_build_object('id', '7d3f01a0-9c47-4c20-8e25-000000000007', 'kind', 'VIDEO')
  ), true
),
"demoMedia" = (
  COALESCE(presentation."demoMedia", '{}'::jsonb) -
  ARRAY(SELECT item->>'id' FROM jsonb_array_elements(presentation."demoContent"->'media') AS m(item)
        WHERE item->>'kind' = 'VIDEO')
) || jsonb_build_object('7d3f01a0-9c47-4c20-8e25-000000000007', '/storefront/demo-wedding.mp4?v=1')
WHERE presentation."themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura');
