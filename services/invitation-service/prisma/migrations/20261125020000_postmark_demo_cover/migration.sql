-- Update Postmark's demo cover only. Keep customer media and theme activation unchanged.
UPDATE "ThemePresentation"
SET "demoMedia" = jsonb_set(
  "demoMedia",
  '{606f8c13-26ae-4c23-8f08-48b4878b97cc}',
  to_jsonb('/storefront/demo-id-2026-postmark-cover.png?v=1'::text),
  true
)
WHERE "themeId" = 'postmark';
