-- Refresh built-in HD DEMO portraits without modifying LIVE or other media.
UPDATE "ThemePresentation" AS presentation
SET "demoMedia" = (
  SELECT jsonb_object_agg(media.key,
    CASE WHEN split_part(media.value, '?', 1) ~ (
      '^/storefront/demo-id-2026-' || presentation."themeId" || '-(bride|groom)[.]webp$'
    ) THEN split_part(media.value, '?', 1) || '?v=hd-portrait-clarity-1'
    ELSE media.value END)
  FROM jsonb_each_text(presentation."demoMedia") AS media(key, value)
)
WHERE presentation."themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura')
  AND EXISTS (
    SELECT 1 FROM jsonb_each_text(presentation."demoMedia") AS media(key, value)
    WHERE split_part(media.value, '?', 1) ~ ('^/storefront/demo-id-2026-' || presentation."themeId" || '-(bride|groom)[.]webp$')
  );
