-- New themes require explicit admin activation after visual verification.
INSERT INTO "ThemeAvailability" ("themeId","active") VALUES ('postmark',false)
ON CONFLICT ("themeId") DO NOTHING;
