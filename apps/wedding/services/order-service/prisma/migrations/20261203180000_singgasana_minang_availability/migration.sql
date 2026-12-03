-- Explicit activation only after exclusive Minangkabau demo asset and visual review.
INSERT INTO "ThemeAvailability" ("themeId","active") VALUES ('singgasana-minang',false)
ON CONFLICT ("themeId") DO NOTHING;
