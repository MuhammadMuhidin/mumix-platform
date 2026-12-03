-- DEMO only: retain role IDs, content, gallery, cover and customer invitations.
UPDATE "ThemePresentation"
SET "demoMedia" = "demoMedia" || jsonb_build_object(
  'd67b3368-f63c-42ce-8e26-9fd491d99984', '/storefront/surat-cinta-klasik-bride.webp?v=hd-portrait-1',
  '13b1fdaf-e864-4e06-9995-fed1afaac326', '/storefront/surat-cinta-klasik-groom.webp?v=hd-portrait-1'
)
WHERE "themeId" = 'surat-cinta-klasik';
