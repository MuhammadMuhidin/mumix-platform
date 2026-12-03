INSERT INTO "ThemeAvailability" ("themeId", "active") VALUES ('surat-cinta-klasik', false)
ON CONFLICT ("themeId") DO NOTHING;
