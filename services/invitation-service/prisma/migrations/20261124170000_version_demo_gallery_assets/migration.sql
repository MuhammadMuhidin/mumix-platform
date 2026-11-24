-- Refresh only the built-in DEMO gallery assets, retaining all other media mappings.
UPDATE "ThemePresentation" AS presentation
SET "demoMedia" = (
  SELECT jsonb_object_agg(media.key,
    CASE WHEN split_part(media.value, '?', 1) ~ (
      '^/storefront/demo-id-2026-' || presentation."themeId" || '-gallery(-0[2-6])?[.]webp$'
    ) THEN split_part(media.value, '?', 1) || '?v=hd-gallery-clarity-1'
    ELSE media.value END)
  FROM jsonb_each_text(presentation."demoMedia") AS media(key, value)
)
WHERE presentation."themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura')
  AND EXISTS (
    SELECT 1 FROM jsonb_each_text(presentation."demoMedia") AS media(key, value)
    WHERE split_part(media.value, '?', 1) ~ ('^/storefront/demo-id-2026-' || presentation."themeId" || '-gallery(-0[2-6])?[.]webp$')
  );
